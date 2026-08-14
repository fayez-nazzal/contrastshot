#!/usr/bin/env bun

import { parseArgs } from "node:util";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { crossCheck, run } from "./measurement/run";
import { chromiumProbe } from "./page/chromium-probe";
import { evidencePaths } from "./evidence/paths";
import { tint } from "./evidence/tint";
import { fsArtifactWriter } from "./evidence/write";
import { thresholdForRule } from "./contrast/threshold";

const HELP = `contrastshot 0.1.0 — measure the real rendered contrast of elements

USAGE
  contrastshot <url> --selector "<css>" [--selector "<css>"]... [options]

  Loads the page once, then measures every given selector with an occlusion
  diff on real pixels: one shot with the foreground visible, one with only
  the foreground made transparent. The difference is the exact foreground
  pixel set and the second shot holds the true visual backdrop, whatever
  painted it. The ratio is plain WCAG math. No model, no guessing.

  Repeat --selector for issues that name several elements: the overall
  verdict passes only when EVERY measured element passes.

OPTIONS
  --selector <css>      element to measure (repeatable, at least one).
                        Full Playwright selector syntax is accepted
  --bg <css>            manual backdrop override element. Default: the true
                        backdrop pixels revealed by the occlusion diff
  --target <mode>       auto | text | icon | border (default auto). border
                        also strips outline and box-shadow, so it measures
                        focus rings and active-state chrome
  --state <mode>        hover | focus | active. Puts each element into that
                        state deterministically before measuring; use for
                        hover text, focus indicator and active-state rules
  --rule <axe-rule-id>  maps to the pass threshold: 3:1 for icon and
                        large-text rules, 4.5:1 otherwise
  --threshold <n>       explicit pass line, overrides --rule
  --cookies <path>      Playwright storageState json for an authenticated run
  --script <file|code>  Playwright steps run once before measuring
  --wait <event>        load | domcontentloaded | networkidle (default load)
  --delay <ms>          extra settle after script (default 0)
  --timeout <ms>        navigation timeout (default 30000)
  --scale <n>           deviceScaleFactor (default 2)
  --shot <path>         evidence PNG per element (suffix -2, -3... when
                        several), sampled pixels tinted, plus a .json
                        sidecar with the full measurement and element
                        identity (outerHTML, role, name, box, final URL)
  --json                print the measurement as JSON on stdout
  --headed              visible browser
  -h, --help            this help

EXIT CODES
  0 all elements pass · 1 any element fails · 2 could not measure
  3 auth rejected`;

const expandHome = (path: string) => {
  let result = path;
  if (path.startsWith("~/")) {
    result = `${homedir()}/${path.slice(2)}`;
  }
  return result;
};

const main = async () => {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      selector: { type: "string", multiple: true },
      bg: { type: "string" },
      target: { type: "string", default: "auto" },
      state: { type: "string" },
      rule: { type: "string" },
      threshold: { type: "string" },
      cookies: { type: "string" },
      script: { type: "string" },
      wait: { type: "string", default: "load" },
      delay: { type: "string", default: "0" },
      timeout: { type: "string", default: "30000" },
      scale: { type: "string", default: "2" },
      shot: { type: "string" },
      json: { type: "boolean", default: false },
      headed: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values.help) {
    console.log(HELP);
    process.exitCode = 0;
    return;
  }
  const url = positionals[0];
  const selectors = values.selector as string[] | undefined;
  if (!url || !selectors || selectors.length === 0) {
    console.error("contrastshot: <url> and at least one --selector are required, see --help");
    process.exitCode = 2;
    return;
  }

  let threshold = thresholdForRule(values.rule);
  if (values.threshold) {
    threshold = Number(values.threshold);
  }

  let cookies: string | undefined;
  if (values.cookies) {
    cookies = resolve(expandHome(values.cookies));
  }

  const result = await run(chromiumProbe(), {
    url,
    selectors,
    bgSelector: values.bg,
    target: values.target as string,
    state: values.state,
    cookies,
    script: values.script,
    wait: values.wait as string,
    delay: Number(values.delay),
    timeout: Number(values.timeout),
    scale: Number(values.scale),
    headed: values.headed as boolean,
  });

  if ("auth-rejected" === result.status) {
    console.error(`contrastshot: ${result.detail}`);
    process.exitCode = 3;
    return;
  }
  if ("measured" !== result.status) {
    console.error(`contrastshot: ${result.detail}`);
    process.exitCode = 2;
    return;
  }

  const writer = fsArtifactWriter();
  const elementReports = [];
  let anyFail = false;
  let anyUnmeasured = false;
  let index = 0;
  for (const entry of result.elements) {
    index++;
    if ("measured" !== entry.status) {
      anyUnmeasured = true;
      elementReports.push({
        selector: entry.selector,
        status: entry.status,
        detail: entry.detail,
      });
      continue;
    }
    const pixel = entry.pixel!;
    const dom = entry.dom!;
    const { engineDom, agree } = crossCheck(pixel, dom);
    const dominant = Math.round(pixel.dominantRatio * 100) / 100;
    const worst = Math.round(pixel.worstRatio * 100) / 100;
    const pass = dominant >= threshold;
    if (!pass) {
      anyFail = true;
    }
    let shotPath: string | null = null;
    if (values.shot && entry.visibleShot && entry.mask) {
      const paths = evidencePaths(resolve(expandHome(values.shot)), index);
      shotPath = paths.pngPath;
      await writer.write(paths.pngPath, tint(entry.visibleShot, entry.mask));
    }
    let domRounded: number | null = null;
    if (engineDom !== null) {
      domRounded = Math.round(engineDom * 100) / 100;
    }
    elementReports.push({
      selector: entry.selector,
      status: entry.status,
      target: entry.target,
      element: entry.element,
      fg: pixel.dominantFg,
      bg: pixel.dominantBg,
      ratio: { dominant, worst },
      pass,
      engines: {
        pixel: dominant,
        dom: domRounded,
        agree,
        domDetail: dom,
      },
      samples: pixel.sampleCount,
      needsReview: false === agree,
      shot: shotPath,
    });
  }

  const overallPass = !anyFail && !anyUnmeasured;
  const report = {
    url,
    state: values.state || null,
    threshold,
    pass: overallPass,
    anyFail,
    anyUnmeasured,
    elements: elementReports,
  };

  if (values.shot) {
    const sidecar = evidencePaths(resolve(expandHome(values.shot)), 1).sidecarPath;
    await writer.write(sidecar, Buffer.from(JSON.stringify(report, null, 2)));
  }
  if (values.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    for (const entry of elementReports) {
      if ("measured" !== entry.status) {
        console.log(`UNMEASURED ${entry.selector} — ${entry.detail}`);
      } else {
        let verdict = "FAIL";
        if (entry.pass) {
          verdict = "PASS";
        }
        console.log(`${verdict} ${entry.ratio!.dominant}:1 (needs ${threshold}:1) ${entry.fg} on ${entry.bg}, worst ${entry.ratio!.worst}:1, ${entry.samples}px, target ${entry.target} — ${entry.selector}`);
        if (entry.needsReview) {
          console.log(`  needs-review: dom engine says ${entry.engines!.dom}:1`);
        }
      }
    }
  }

  let exitCode = 0;
  if (anyFail) {
    exitCode = 1;
  } else if (anyUnmeasured) {
    exitCode = 2;
  }
  process.exitCode = exitCode;
};

await main();

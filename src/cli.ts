#!/usr/bin/env bun

import { homedir } from "node:os";
import { resolve } from "node:path";
import { parse } from "./invocation/parse";
import { thresholdForRule } from "./contrast/threshold";
import { run } from "./measurement/run";
import { chromiumProbe } from "./page/chromium-probe";
import { evidencePaths } from "./evidence/paths";
import { tint } from "./evidence/tint";
import { fsArtifactWriter } from "./evidence/write";
import { crossCheck, trust } from "./verdict/trust";
import { verdict, worstStatus } from "./verdict/verdict";
import { statusToExitCode } from "./result/exit-codes";
import type { Status } from "./result/exit-codes";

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
  0 pass · 1 fail · 2 usage · 3 untrusted · 4 unmeasurable · 5 auth · 6 tool`;

const expandHome = (path: string) => {
  let result = path;
  if (path.startsWith("~/")) {
    result = `${homedir()}/${path.slice(2)}`;
  }
  return result;
};

const main = async () => {
  const request = parse(process.argv.slice(2));

  if ("usage-error" === request.kind) {
    console.error(`contrastshot: ${request.message}`);
    process.exitCode = statusToExitCode("usage");
    return;
  }
  if (request.help) {
    console.log(HELP);
    process.exitCode = statusToExitCode("pass");
    return;
  }
  if (!request.url || request.selectors.length === 0) {
    console.error("contrastshot: <url> and at least one --selector are required, see --help");
    process.exitCode = statusToExitCode("usage");
    return;
  }

  let threshold = thresholdForRule(request.rule);
  if (request.threshold !== undefined) {
    threshold = request.threshold;
  }

  let cookies: string | undefined;
  if (request.cookies) {
    cookies = resolve(expandHome(request.cookies));
  }

  const result = await run(chromiumProbe(), {
    url: request.url,
    selectors: request.selectors,
    bgSelector: request.bg,
    target: request.target,
    state: request.state,
    cookies,
    script: request.script,
    wait: request.wait,
    delay: request.delay,
    timeout: request.timeout,
    scale: request.scale,
    headed: request.headed,
  });

  if ("auth-rejected" === result.status) {
    console.error(`contrastshot: ${result.detail}`);
    process.exitCode = statusToExitCode("auth");
    return;
  }
  if ("measured" !== result.status) {
    console.error(`contrastshot: ${result.detail}`);
    process.exitCode = statusToExitCode("unmeasurable");
    return;
  }

  const writer = fsArtifactWriter();
  const elementReports = [];
  const elementStatuses: Status[] = [];
  let index = 0;
  for (const entry of result.elements) {
    index++;
    if ("measured" !== entry.status) {
      elementStatuses.push("unmeasurable");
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
    const elementTrust = trust({
      agree,
      maskSource: entry.maskSource || "eroded",
      stablePixels: true,
      targetAmbiguous: false,
      domUnreliableReason: dom.reason,
    });
    const dominant = Math.round(pixel.dominantRatio * 100) / 100;
    const worst = Math.round(pixel.worstRatio * 100) / 100;
    const elementVerdict = verdict(dominant, threshold, elementTrust);
    elementStatuses.push(elementVerdict.status);
    let shotPath: string | null = null;
    if (request.shot && entry.visibleShot && entry.mask) {
      const paths = evidencePaths(resolve(expandHome(request.shot)), index);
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
      pass: elementVerdict.pass,
      trusted: elementVerdict.trusted,
      trustReason: elementVerdict.reason,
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

  const overallStatus = worstStatus(elementStatuses);
  const report = {
    url: request.url,
    state: request.state || null,
    threshold,
    pass: "pass" === overallStatus,
    status: overallStatus,
    elements: elementReports,
  };

  if (request.shot) {
    const sidecar = evidencePaths(resolve(expandHome(request.shot)), 1).sidecarPath;
    await writer.write(sidecar, Buffer.from(JSON.stringify(report, null, 2)));
  }

  if (request.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    for (const entry of elementReports) {
      if ("measured" !== entry.status) {
        console.log(`UNMEASURED ${entry.selector} — ${entry.detail}`);
      } else {
        let line = "FAIL";
        if (entry.pass) {
          line = "PASS";
        }
        console.log(`${line} ${entry.ratio!.dominant}:1 (needs ${threshold}:1) ${entry.fg} on ${entry.bg}, worst ${entry.ratio!.worst}:1, ${entry.samples}px, target ${entry.target} — ${entry.selector}`);
        if (!entry.trusted) {
          console.log(`  untrusted: ${entry.trustReason}`);
        }
      }
    }
  }

  process.exitCode = statusToExitCode(overallStatus);
};

await main();

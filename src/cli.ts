#!/usr/bin/env bun

import { homedir } from "node:os";
import packageJson from "../package.json";
import { resolve } from "node:path";
import { parse } from "./invocation/parse";
import { thresholdForRule } from "./contrast/threshold";
import { runBatch } from "./measurement/run";
import { chromiumProbe } from "./page/chromium-probe";
import { stripPngExtension } from "./evidence/paths";
import { writeShots } from "./evidence/shots";
import { fsArtifactWriter } from "./evidence/write";
import { buildReport } from "./result/report";
import { buildEnvelope } from "./result/envelope";
import type { Artifact, Provenance, Reason } from "./result/envelope";
import { emit } from "./result/emit";
import { statusToExitCode } from "./result/exit-codes";
import type { Status } from "./result/exit-codes";

const TOOL = "contrastshot";
export const VERSION = packageJson.version;

export const HELP = `contrastshot ${VERSION} — measure the real rendered contrast of elements

USAGE
  contrastshot <url> --selector "<css>" [--selector "<css>"]... [options]
  contrastshot <url> --url <url>... --selector "<css>" [options]

  Loads the page once, then measures every given selector with an occlusion
  diff on real pixels: one shot with the foreground visible, one with only
  the foreground made transparent. The difference is the exact foreground
  pixel set and the second shot holds the true visual backdrop, whatever
  painted it. The ratio is plain WCAG math. No model, no guessing.

  Repeat --selector for issues that name several elements: the overall
  verdict passes only when EVERY measured element is trusted and passes.

OPTIONS
  --selector <css>      element to measure (repeatable, at least one).
                        Full Playwright selector syntax is accepted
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
  --element-timeout <ms>  how long to wait for each selector (default 10000)
  --url <url>           extra page to measure with the same selectors
                        (repeatable). Every page shares one browser launch
                        and gets its own JSON envelope
  --scale <n>           deviceScaleFactor (default 2)
  --shot <path>         evidence PNG per element (suffix -2, -3... when
                        several), sampled pixels tinted, plus a .json
                        sidecar with the full measurement and element
                        identity (outerHTML, role, name, box, final URL)
  --headed              visible browser
  -h, --help            this help

One JSON envelope per page always goes to stdout; with several pages the
exit code is the first non-zero one. The written evidence files are listed
in the envelope "artifacts" array; human-readable prose always goes
to stderr.

EXIT CODES
  0 pass · 1 fail · 2 usage · 3 untrusted · 4 unmeasurable · 5 auth · 6 tool`;

const streams = {
  out: (text: string) => {
    console.log(text);
  },
  err: (text: string) => {
    console.error(text);
  },
};

const expandHome = (path: string) => {
  let result = path;
  if (path.startsWith("~/")) {
    result = `${homedir()}/${path.slice(2)}`;
  }
  return result;
};

const emitEnvelope = (status: Status, reason: Reason | null, provenance: Provenance, result: unknown, artifacts: Artifact[]) => {
  const envelope = buildEnvelope({ tool: TOOL, version: VERSION, status, reason, provenance, artifacts, result });
  emit(envelope, streams);
  if (!process.exitCode) {
    process.exitCode = envelope.exitCode;
  }
};

const shotBase = (shotFlag: string, urlIndex: number) => {
  const base = stripPngExtension(resolve(expandHome(shotFlag)));
  let result = base;
  if (urlIndex > 0) {
    result = `${base}-u${urlIndex + 1}`;
  }
  return result;
};

const main = async () => {
  const startedAt = new Date().toISOString();
  const started = Date.now();
  const request = parse(process.argv.slice(2));
  const baseProvenance: Provenance = {
    argv: process.argv.slice(2),
    startedAt,
    durationMs: 0,
    browser: null,
    viewport: null,
    deviceScaleFactor: null,
    platform: process.platform,
  };

  if ("usage-error" === request.kind) {
    emitEnvelope("usage", { code: "usage-error", message: request.message, subject: request.flag }, baseProvenance, null, []);
    return;
  }
  if (request.help) {
    console.log(HELP);
    process.exitCode = statusToExitCode("pass");
    return;
  }
  if (request.urls.length === 0 || request.selectors.length === 0) {
    emitEnvelope("usage", { code: "usage-error", message: "<url> and at least one --selector are required, see --help", subject: null }, baseProvenance, null, []);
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

  const entries = await runBatch(chromiumProbe(), {
    url: request.urls[0],
    selectors: request.selectors,
    target: request.target,
    state: request.state,
    cookies,
    script: request.script,
    wait: request.wait,
    delay: request.delay,
    timeout: request.timeout,
    elementTimeout: request.elementTimeout,
    scale: request.scale,
    headed: request.headed,
  }, request.urls);

  const provenance: Provenance = { ...baseProvenance, durationMs: Date.now() - started, browser: "chromium", viewport: { width: 1440, height: 900 }, deviceScaleFactor: request.scale };

  for (let index = 0; index < entries.length; index++) {
    const { url, result } = entries[index];
    if ("auth-rejected" === result.status) {
      emitEnvelope("auth", { code: "auth-rejected", message: result.detail, subject: url }, provenance, null, []);
    } else if ("measured" !== result.status) {
      emitEnvelope("unmeasurable", { code: "unmeasurable", message: result.detail, subject: url }, provenance, null, []);
    } else {
      const { elementReports, overallStatus } = buildReport(result.elements, threshold);
      let artifacts: Artifact[] = [];
      if (request.shot) {
        const subjects = result.elements.map((entry) => {
          return { measured: "measured" === entry.status, visibleShot: entry.visibleShot, mask: entry.mask };
        });
        artifacts = await writeShots(fsArtifactWriter(), shotBase(request.shot, index), subjects, elementReports);
      }
      let reason: Reason | null = null;
      if ("pass" !== overallStatus) {
        reason = { code: overallStatus, message: `overall status ${overallStatus}`, subject: url };
      }
      emitEnvelope(overallStatus, reason, provenance, { url, state: request.state || null, threshold, elements: elementReports }, artifacts);
    }
  }
};

if (import.meta.main) {
  await main();
}

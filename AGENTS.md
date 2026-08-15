# AGENTS.md

`contrastshot` tells an agent whether an element really meets a WCAG contrast threshold on a live
page. Every other checker reads colors out of the DOM, so a gradient, a hero image, an overlay or a
parent opacity makes it answer the wrong question. `contrastshot` screenshots the page twice, makes
only the foreground transparent in the second shot, diffs the pixels and reads the true backdrop.
So it measures what a person actually sees. Flags are documented in `README.md`. This file covers
the order to do things in, the recipes and the traps.

## Golden rules

- Install Chromium once with `bunx playwright install chromium`. It is not bundled.
- Parse the JSON envelope on stdout. It is always printed, on every status, including `usage`.
- Read prose from stderr only for a human. Never parse it.
- Pass `--shot <path>` and read the `artifacts` array for paths. Never load the PNG bytes into your
  context. Each artifact carries `path`, `bytes` and `sha256`, which is enough to cite and to prove
  the file did not change.
- Read the `.json` sidecar when you want the full element reports without re-running the browser.
- Trust `pass` and `status`, not your own reading of `ratio.dominant`.
- Batch pages with a repeated `--url`. One run means one Chromium launch.
- Set `--element-timeout` low when a selector may be absent. The default is `10000` ms per selector.
- Never treat `untrusted` as a pass or as a fail. It is a third state. See `## Pitfalls`.
- Never run `--headed` in an agent loop. Headless is the default and nothing ever blocks on a person.

## Recipes

### 1. Check one element and keep evidence

Proves whether one selector meets the default 4.5:1 line, and leaves a tinted PNG plus a sidecar on
disk.

```bash
bun run src/cli.ts "file://$PWD/tests/fixtures/gradient.html" \
  --selector ".cta" \
  --shot /tmp/contrastshot/grad.png
```

Ran it. Exit code `1`, `ratio.dominant` `5.74`, `ratio.worst` `2.99`.

### 2. Check many pages in one browser launch

Proves the same selectors across N pages at the cost of one Chromium start. Each page prints its own
envelope, in order.

```bash
bun run src/cli.ts "file://$PWD/tests/fixtures/flat.html" \
  --url "file://$PWD/tests/fixtures/gradient.html" \
  --selector ".cta"
```

Ran it. Two envelopes on stdout, `pass` then `fail`. Process exit code `1`.

### 3. Check a focus ring against the 3:1 line

Proves a non-text indicator. `--target border` also strips `outline` and `box-shadow`, so the ring
itself is the measured foreground.

```bash
bun run src/cli.ts "https://example.com" \
  --selector "button.primary" \
  --target border \
  --state focus \
  --rule focus-indicator \
  --shot /tmp/contrastshot/focus.png
```

`--rule` maps to 3:1 when the rule id contains `graphical-object`, `non-text`, `icon`,
`ui-component`, `focus-indicator` or `3-1`, and for large-text rules. Everything else is 4.5:1.

### 4. Check a page behind a login

Proves the element on an authenticated page. Save a Playwright `storageState` file first.

```bash
bun run src/cli.ts "https://app.example.com/account" \
  --selector "h1" \
  --cookies ./storage-state.json
```

Exit code `5` means the session was rejected. Refresh the `storageState` file and run again.

## Reading the output

One envelope per page on stdout. Assert on these fields.

- `status` one of `pass`, `fail`, `usage`, `untrusted`, `unmeasurable`, `auth`, `tool`.
- `exitCode` the code that matches `status`.
- `reason` `null` on a pass, otherwise `code`, `message` and `subject`.
- `artifacts[]` `kind` is `shot` or `sidecar`, plus `path`, `bytes` and `sha256`.
- `result.threshold` the pass line that was used.
- `result.elements[].pass`, `.trusted`, `.trustReason`, `.ratio.dominant`, `.ratio.worst`, `.fg`,
  `.bg`, `.samples`, `.shot`.

An element passes only when `ratio.dominant` and `ratio.worst` are both at or above the threshold.
This rule is strict and it changed. A high `ratio.dominant` no longer rescues a low `ratio.worst`,
so text that is readable over most of its backdrop and unreadable over the rest now fails.

Real captured run, from recipe 1, trimmed.

```json
{
  "tool": "contrastshot",
  "version": "0.1.1",
  "schema": 1,
  "status": "fail",
  "exitCode": 1,
  "reason": {
    "code": "fail",
    "message": "overall status fail",
    "subject": "file:///.../tests/fixtures/gradient.html"
  },
  "artifacts": [
    { "kind": "shot", "path": "/tmp/contrastshot/grad.png", "bytes": 40720, "sha256": "857a39f8..." },
    { "kind": "sidecar", "path": "/tmp/contrastshot/grad.json", "bytes": 808, "sha256": "8c85dd18..." }
  ],
  "result": {
    "url": "file:///.../tests/fixtures/gradient.html",
    "state": null,
    "threshold": 4.5,
    "elements": [
      {
        "selector": ".cta",
        "status": "measured",
        "target": "text",
        "fg": "#666666",
        "bg": "#ffffff",
        "ratio": { "dominant": 5.74, "worst": 2.99 },
        "pass": false,
        "trusted": true,
        "trustReason": null,
        "samples": 68593,
        "shot": "/tmp/contrastshot/grad.png"
      }
    ]
  }
}
```

Exit codes that matter.

| Code | Status | What to do |
| --- | --- | --- |
| `0` | `pass` | Every element cleared the threshold and every measurement is trusted. |
| `1` | `fail` | A real contrast failure. Report it with the ratios. |
| `2` | `usage` | Your flags are wrong. `reason.subject` names the flag. Fix and rerun. |
| `3` | `untrusted` | Measured, but not reliable. Do not report a verdict. |
| `4` | `unmeasurable` | No element could be measured. Usually a bad selector. |
| `5` | `auth` | The page rejected the session. Refresh `--cookies`. |
| `6` | `tool` | Environment or browser problem, never the measurement. |

Within one page the worst status wins, ranked `tool` then `auth` then `unmeasurable` then `untrusted` then `fail` then `pass`. Across several pages the
process exit code is the first non-zero one, so always read every envelope instead of trusting the
exit code alone.

## Pitfalls

| Symptom | Cause | Fix |
| --- | --- | --- |
| Exit `4` with `no visible element for selector` | The selector matched nothing visible before `--element-timeout` expired | Fix the selector, or raise `--element-timeout` for a slow page |
| A run stalls about ten seconds per selector | `--element-timeout` defaults to `10000` ms | Pass a smaller `--element-timeout` when a miss is likely |
| Exit `3` with `trustReason` `engine-disagreement` | The pixel engine and the DOM crosscheck disagree beyond tolerance | Look at the PNG yourself, do not report a verdict |
| Exit `3` with `trustReason` `raw-mask-fallback` | The clean mask failed and the unfiltered diff was used | Retry with `--delay` to let the page settle |
| Exit `3` with `trustReason` `raster-foreground` | The foreground is a raster image, so there is no single text color | Measure a different element or judge it by hand |
| `pass` is `false` while `ratio.dominant` looks fine | `ratio.worst` is below the threshold, and both must clear it | Report the failure, quote both ratios |
| Your stdout capture file gets overwritten | `--shot out.png` writes the sidecar to `out.json`, so redirecting stdout to that same path collides | Give the sidecar its own directory, or redirect stdout elsewhere |
| Only the last JSON object parses | Several `--url` values print several envelopes back to back, not one array | Split the stream on top level objects, or run one page at a time |
| Exit `6` on the first run | Chromium is missing | Run `bunx playwright install chromium` once |
| `contrastshot: command not found` | `bin/contrastshot` is build output and is not in git | Run `bun run build` then `bun link`, or call `bun run src/cli.ts` |

An `untrusted` result is not a bug and it is not a verdict. The measurement happened, but a signal
says the number may be wrong. Tell your user the element could not be judged, give the PNG path and
the `trustReason`, and move on. Never round it up to a pass or down to a fail.

## Reporting

- Say the verdict per element in plain words, with `ratio.dominant`, `ratio.worst` and the threshold.
- Give the absolute PNG and sidecar paths from `artifacts`. Never paste image bytes.
- Name the exit code when it is not `0`.
- Call out every `untrusted` element separately, with its `trustReason`.
- Say which pages were checked and which selectors were never found.

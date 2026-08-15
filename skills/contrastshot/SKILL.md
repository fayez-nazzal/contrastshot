---
name: contrastshot
description: Measures the real rendered contrast ratio of an element against its true visual backdrop by screenshotting a live page twice and diffing the pixels, so gradients, hero images, overlays and parent opacity are handled correctly. Use when the user asks to check or verify contrast, WCAG contrast ratio, 4.5:1 or 3:1 compliance, a failing axe color-contrast rule, whether text is readable on a gradient or image background, whether a focus ring or icon has enough contrast, or asks to re-check which contrast issues are actually fixed on a running app. Also use when a DOM based contrast checker gives an answer you do not trust, or when the user wants pixel proof plus a screenshot artifact for a contrast claim.
license: MIT
compatibility: needs `bun` and Chromium installed via `bunx playwright install chromium`; drives a headless browser against a reachable URL
metadata:
  author: Fayez Nazzal
  version: "0.2.1"
---

# contrastshot

Tells you whether an element really meets a WCAG contrast threshold on a live page, measured from pixels instead of the DOM.

## When to use

- An axe or DOM checker reports `color-contrast` and you need the real number.
- Text sits on a gradient, image, overlay or a parent with opacity.
- You need a pass or fail on a focus ring, icon or other non-text indicator at 3:1.
- You need proof for a report, so a PNG path and a hash matter.
- You want to recheck many pages or selectors after a fix.

## Check first

```bash
bun --version && bunx playwright install chromium
```

- `bunx playwright install chromium` is safe to rerun and is required once.
- Exit `6` on the first run almost always means Chromium is missing.
- `contrastshot: command not found` means the binary was never built. Run `bun run build` then `bun link`, or call `bun run src/cli.ts`.

## Core recipe

```bash
bun run src/cli.ts "https://app.example.com/page" \
  --selector ".cta" \
  --shot /tmp/contrastshot/cta.png
```

Then assert on the JSON envelope on stdout.

- `status` is `pass` and `exitCode` is `0`.
- Every `result.elements[].pass` is `true` and `.trusted` is `true`.
- `artifacts[]` holds the PNG path and the `.json` sidecar path.

Other common flags.

- Repeat `--url` to check several pages in one Chromium launch.
- `--target border` plus `--state focus` plus `--rule focus-indicator` for a focus ring at 3:1.
- `--cookies ./storage-state.json` for a page behind a login.
- `--element-timeout` lower than the `10000` ms default when a selector may be absent.

## Reading the result

One JSON envelope per page on stdout, always printed. stderr is prose for humans only, never parse it.

- `status` is one of `pass`, `fail`, `usage`, `untrusted`, `unmeasurable`, `auth`, `tool`.
- `reason` is `null` on a pass, else `code`, `message` and `subject`.
- `result.threshold` is the line used, `4.5` or `3`.
- Per element read `pass`, `trusted`, `trustReason`, `ratio.dominant`, `ratio.worst`, `fg`, `bg`, `samples`, `shot`.
- An element passes only when `ratio.dominant` and `ratio.worst` both clear the threshold.

Exit codes.

- `0` pass. `1` real contrast failure. `2` bad flags, `reason.subject` names the flag.
- `3` untrusted, `4` unmeasurable and usually a bad selector, `5` session rejected so refresh `--cookies`, `6` environment or browser problem.

## Rules

- Trust `pass` and `status`. Never judge from `ratio.dominant` alone.
- Never call `untrusted` a pass or a fail. Report the `trustReason` and the PNG path, and say the element could not be judged.
- Never load PNG bytes into context. Cite the `path`, `bytes` and `sha256` from `artifacts`.
- Several `--url` values print several envelopes back to back, not an array. Read every envelope, because the process exit code is only the first non-zero one.
- Do not redirect stdout to the same path as `--shot` with a `.json` name, since the sidecar writes there.
- Never run `--headed` in an agent loop.

Full recipes, the output example and the pitfall table live in `AGENTS.md` at the repo root.

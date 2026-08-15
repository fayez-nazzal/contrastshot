# contrastshot

[![CI](https://github.com/fayez-nazzal/contrastshot/actions/workflows/ci.yml/badge.svg)](https://github.com/fayez-nazzal/contrastshot/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Measure the real rendered contrast ratio of an element against its true visual backdrop.

Most contrast checkers read colors from the DOM. That breaks when a gradient, an image, an overlay
or a parent opacity paints behind the element. `contrastshot` loads the page in a real browser and
takes two screenshots. The first has the foreground visible. The second has only the foreground made
transparent. The difference is the exact foreground pixel set, and the second shot holds whatever
truly paints behind it. The ratio is plain WCAG math on those pixels.

`contrastshot` is built to be called by an AI coding agent. Every run prints one JSON envelope per
page on stdout, with a fixed exit-code table, an `artifacts` array of PNG and sidecar paths carrying
`bytes` and `sha256`, and a `.json` sidecar holding every element report. See
[`AGENTS.md`](AGENTS.md) for the recipes and the traps.

## Requirements

- `bun` version 1.2 or newer.
- A Chromium build for Playwright.

## Install

```bash
bun install
bunx playwright install chromium
bun run build
bun link
```

The `contrastshot` command points at `bin/contrastshot`, which is build output and is not in git.
A fresh clone must run `bun run build` before `bun link`.

You can skip both steps and run the source directly.

```bash
bun run src/cli.ts <url> --selector "<css>"
```

## Use it with your AI agent

`contrastshot` is built to be driven by an AI coding agent. The bundled skill teaches your agent when to reach for the tool and how to call it.

One command sets it up.

```sh
curl -fsSL https://raw.githubusercontent.com/fayez-nazzal/contrastshot/main/scripts/install-skill.sh | bash
```

It asks which agents to set up. It defaults to Claude Code.

For scripts and CI use the non-interactive form.

```sh
curl -fsSL https://raw.githubusercontent.com/fayez-nazzal/contrastshot/main/scripts/install-skill.sh | bash -s -- --agents claude -y
```

- `--agents` accepts `claude`, `codex`, `cursor`, `opencode`, `grok`, `antigravity` or `all`.
- `--scope user` installs for every project instead of just this one.

### Claude Code plugin

Claude Code users can instead install the whole repo as a plugin.

```sh
/plugin marketplace add fayez-nazzal/contrastshot
/plugin install contrastshot
```

### Where the skill lands

Project scope paths.

| Agent | Skill path |
|---|---|
| Claude Code | `.claude/skills/contrastshot/` |
| OpenAI Codex CLI | `.agents/skills/contrastshot/` |
| Cursor | `.cursor/skills/contrastshot/` |
| opencode | `.opencode/skills/contrastshot/` |
| xAI Grok CLI | `.grok/skills/contrastshot/` |
| Google Antigravity | `.agents/skills/contrastshot/` |

See [`AGENTS.md`](AGENTS.md) for the full recipes.

## Use

Measure one element.

```bash
contrastshot https://example.com --selector "nav a.brand"
```

Measure several elements at once. The page loads once and every selector is measured on it.

```bash
contrastshot https://example.com --selector "h1" --selector "footer p"
```

Measure several pages in one browser launch. Each page prints its own JSON envelope.

```bash
contrastshot https://example.com --url https://example.com/pricing --selector "h1"
```

Measure an icon against the 3:1 line.

```bash
contrastshot https://example.com --selector ".icon svg" --target icon
```

Measure a focus ring.

```bash
contrastshot https://example.com --selector "button.primary" --target border --state focus
```

Save evidence.

```bash
contrastshot https://example.com --selector "h1" --shot out/heading.png
```

`--shot` writes one PNG per measured element with the sampled pixels tinted, plus one `.json`
sidecar holding every element report. Extra elements get the suffix `-2`, `-3` and so on. Extra
pages get the suffix `-u2`, `-u3` and so on. Every written file is listed in the `artifacts` array
of the envelope.

## Pages behind a login

Save a Playwright `storageState` file from an authenticated session, then pass it.

```bash
contrastshot https://example.com/account --selector "h1" --cookies ./storage-state.json
```

Exit code `5` means the page rejected the session.

## Flags

- `--selector <css>` element to measure. Repeatable. At least one is required.
- `--url <url>` extra page to measure with the same selectors. Repeatable.
- `--target <mode>` one of `auto`, `text`, `icon`, `border`. Default `auto`.
- `--state <mode>` one of `hover`, `focus`, `active`.
- `--rule <axe-rule-id>` sets the threshold from a known axe rule.
- `--threshold <n>` explicit pass line. Overrides `--rule`.
- `--cookies <path>` Playwright `storageState` json.
- `--script <file|code>` Playwright steps run once before measuring.
- `--wait <event>` one of `load`, `domcontentloaded`, `networkidle`. Default `load`.
- `--delay <ms>` extra settle time after the script. Default `0`.
- `--timeout <ms>` navigation timeout. Default `30000`.
- `--element-timeout <ms>` how long to wait for each selector. Default `10000`.
- `--scale <n>` device scale factor. Default `2`.
- `--shot <path>` evidence PNG plus a `.json` sidecar.
- `--headed` run a visible browser. Never blocks on a person, so it cannot hang an agent.
- `-h`, `--help` print the help text.

Every number and enum flag is validated before the browser is touched. A bad value comes back as
exit code `2` naming the offending flag and value, never a silent `NaN`.

## Exit codes

- `0` every element passes and every measurement is trusted. An element passes only when both
  `ratio.dominant` and `ratio.worst` are at or above the threshold.
- `1` an element fails. A high `ratio.dominant` does not rescue a `ratio.worst` below the
  threshold, so text that is readable over most of its backdrop and unreadable over the rest
  still fails.
- `2` a flag was missing or invalid.
- `3` an element was measured but not trusted. The pixel and DOM engines disagreed, the mask fell
  back to the unfiltered raw diff, the target was ambiguous, or the foreground was a raster image.
  A crosscheck that could not run at all, for example a background-image in the ancestor chain,
  is not a trust failure by itself.
- `4` no element could be measured.
- `5` authentication was rejected.
- `6` a tool or environment error, never the measurement itself.

Worst status wins across the elements of one page. The order is `6 > 5 > 4 > 3 > 1 > 0`.
Across several pages the exit code is the first non-zero one.

## JSON shape

One envelope goes to stdout per page. Human-readable prose goes to stderr. This is a real run
against a local fixture, trimmed for length.

```json
{
  "tool": "contrastshot",
  "version": "0.1.1",
  "schema": 1,
  "status": "pass",
  "exitCode": 0,
  "reason": null,
  "provenance": {
    "argv": ["file:///.../flat.html", "--selector", ".cta", "--shot", "/tmp/out.png"],
    "startedAt": "2026-08-14T18:18:22.597Z",
    "durationMs": 1039,
    "browser": "chromium",
    "viewport": { "width": 1440, "height": 900 },
    "deviceScaleFactor": 2,
    "platform": "darwin"
  },
  "artifacts": [
    { "kind": "shot", "path": "/tmp/out.png", "bytes": 19590, "sha256": "5d359d92..." },
    { "kind": "sidecar", "path": "/tmp/out.json", "bytes": 770, "sha256": "f39b2181..." }
  ],
  "result": {
    "url": "file:///.../flat.html",
    "state": null,
    "threshold": 4.5,
    "elements": [
      {
        "selector": ".cta",
        "status": "measured",
        "detail": null,
        "target": "text",
        "element": {
          "outerHtml": "<span class=\"cta\">Solid black on solid white</span>",
          "role": "span",
          "name": "Solid black on solid white",
          "box": { "x": 0, "y": 0, "width": 438, "height": 117 },
          "finalUrl": "file:///.../flat.html"
        },
        "fg": "#000000",
        "bg": "#ffffff",
        "ratio": { "dominant": 21, "worst": 21 },
        "pass": true,
        "trusted": true,
        "trustReason": null,
        "samples": 9203,
        "shot": "/tmp/out.png"
      }
    ]
  }
}
```

Field notes.

- `reason` is `null` on a pass. Otherwise it carries a `code`, a `message` and a `subject`.
- `artifacts` is empty unless `--shot` was given.
- `ratio.dominant` is the ratio of the most common color pair. `ratio.worst` is the 5th
  percentile of every sampled pair, so a few stray edge pixels do not set it.
- `pass` is `true` only when `ratio.dominant` and `ratio.worst` both meet the threshold.
- `trusted` is `false` when the measurement cannot be relied on. `trustReason` says why.

## Design notes

- The pixel engine is the source of truth. The DOM colors are only a crosscheck.
- Animations, transitions and the caret are frozen before any shot, so two shots line up.
- All pages in one run share a single browser launch and a single context.
- The tool never blocks on a person, so it cannot hang an agent.
- Source layout: `src/invocation` parses flags, `src/page` drives Chromium, `src/occlusion` builds
  the pixel mask, `src/contrast` does the WCAG math, `src/verdict` decides pass and trust,
  `src/evidence` writes PNG and sidecar files, `src/result` builds the envelope and the exit code.

## Tests

```bash
bun test              # pure logic, no browser, no network
bun run test:browser  # the same pipeline against real Chromium fixture pages
```

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md).

## License

MIT. See [`LICENSE`](LICENSE).

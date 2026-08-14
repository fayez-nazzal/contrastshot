# contrastshot

Measure the real rendered contrast ratio of an element against its true visual backdrop.

Most contrast checkers read colors from the DOM. That breaks when a gradient, an image, an overlay
or a parent opacity paints behind the element. `contrastshot` loads the page in a real browser and
takes two screenshots. The first has the foreground visible. The second has only the foreground made
transparent. The difference is the exact foreground pixel set, and the second shot holds whatever
truly paints behind it. The ratio is plain WCAG math on those pixels.

## Requirements

- `bun` version 1.2 or newer.
- A Chromium build for Playwright.

## Install

```bash
bun install
bunx playwright install chromium
bun link
```

`bun link` puts a `contrastshot` command on your `PATH`. You can skip it and run
`bun run src/cli.ts` instead.

## Use

Measure one element.

```bash
contrastshot https://example.com --selector "nav a.brand"
```

Measure several elements at once. The run passes only when every element passes.

```bash
contrastshot https://example.com --selector "h1" --selector "footer p"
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

`--shot` writes a PNG with the sampled pixels tinted, plus a `.json` sidecar holding the full
measurement and the element identity. The measurement itself is always printed as one JSON
envelope on stdout; human-readable prose always goes to stderr.

## Pages behind a login

Save a Playwright `storageState` file from an authenticated session, then pass it.

```bash
contrastshot https://example.com/account --selector "h1" --cookies ./storage-state.json
```

Exit code `5` means the page rejected the session.

## Options

- `--selector <css>` element to measure. Repeatable. At least one is required.
- `--target <mode>` one of `auto`, `text`, `icon`, `border`. Default `auto`.
- `--state <mode>` one of `hover`, `focus`, `active`.
- `--rule <axe-rule-id>` sets the threshold from a known axe rule.
- `--threshold <n>` explicit pass line. Overrides `--rule`.
- `--cookies <path>` Playwright `storageState` json.
- `--script <file|code>` Playwright steps run once before measuring.
- `--wait <event>` one of `load`, `domcontentloaded`, `networkidle`. Default `load`.
- `--delay <ms>` extra settle time after the script. Default `0`.
- `--timeout <ms>` navigation timeout. Default `30000`.
- `--scale <n>` device scale factor. Default `2`.
- `--shot <path>` evidence PNG plus a `.json` sidecar.
- `--headed` run a visible browser. Never blocks on a person, so it cannot hang an agent.

Every number and enum flag is validated before the browser is touched. A bad value comes back as
exit code `2` naming the offending flag and value, never a silent `NaN`.

## Exit codes

- `0` every element passes and every measurement is trusted.
- `1` an element fails.
- `2` a flag was missing or invalid.
- `3` an element was measured but not trusted: the pixel and DOM engines disagreed, the mask fell
  back to the unfiltered raw diff, the target was ambiguous, or the foreground was a raster image.
  A crosscheck that could not run at all (for example a background-image in the ancestor chain)
  is not a trust failure by itself.
- `4` no element could be measured.
- `5` authentication was rejected.
- `6` a tool or environment error, never the measurement itself.

Worst status wins when several elements are measured together: `6 > 5 > 4 > 3 > 1 > 0`.

## Tests

```bash
bun test           # pure logic, no browser, no network
bun run test:browser  # the same pipeline against real Chromium fixture pages
```

## License

MIT. See `LICENSE`.

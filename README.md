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

Save evidence and machine readable output.

```bash
contrastshot https://example.com --selector "h1" --shot out/heading.png --json
```

`--shot` writes a PNG with the sampled pixels tinted, plus a `.json` sidecar holding the full
measurement and the element identity.

## Pages behind a login

Save a Playwright `storageState` file from an authenticated session, then pass it.

```bash
contrastshot https://example.com/account --selector "h1" --cookies ./storage-state.json
```

Exit code `3` means the page rejected the session.

## Options

- `--selector <css>` element to measure. Repeatable. At least one is required.
- `--bg <css>` manual backdrop element instead of the measured backdrop pixels.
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
- `--json` print the measurement as JSON.
- `--headed` run a visible browser.

## Exit codes

- `0` every element passes.
- `1` an element fails.
- `2` the measurement could not run.
- `3` authentication was rejected.

## Tests

```bash
bun test
```

## License

MIT. See `LICENSE`.

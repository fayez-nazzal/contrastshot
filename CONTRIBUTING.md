# Contributing

Thanks for helping improve `contrastshot`.

## Setup

```bash
bun install
bunx playwright install chromium
bun run build
```

`bun run build` writes `bin/contrastshot`, which is build output and is not in git.

## Tests

```bash
bun test              # pure logic, no browser, no network
bun run test:browser  # the full pipeline against real Chromium fixture pages
```

`bun test` must pass before you open a pull request.

## Code style

- No code comments. Names carry the intent.
- One return at the end. No early return and no guard clause.
- One line per declaration, argument, type and call.
- `if` statements over ternaries.
- Explicit braces and explicit parentheses always.
- Import through aliases, never relative paths like `../../x`.

## Proposing a change

- Open an issue first for anything larger than a small fix.
- Keep the diff scoped to the change you describe.
- Add or update tests for the behaviour you touch.
- Update `README.md` and `AGENTS.md` when a flag or an output field changes.

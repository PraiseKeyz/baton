# Contributing to Baton

Thank you for helping. Bug reports, fixes and documentation improvements are welcome.

## Before you start

- For anything larger than a small fix, open an issue first so we can agree on the approach.
- Baton never switches account automatically and never moves a conversation without consent. Changes that weaken either won't be accepted.
- Baton is independent of Anthropic. Don't add Anthropic logos or styling, and don't use "Claude Code" in product names.

## Workflow

1. Fork the repository and create a branch from `main`.
2. Set up the project as described in the [development guide](docs/development.md).
3. Make your change with tests:
   - unit tests in `tests/unit/` for logic
   - `tests/chat.cjs` for UI behaviour
   - `tests/loopback.cjs` for anything that changes how the CLI is run
4. Run `npm run check` and `npm run test:chat`. If you have a Claude CLI, also run `npm run test:cli`.
5. Update the documentation:
   - `README.md` for anything a user sees
   - the matching page in `docs/`
   - the `Unreleased` section of `CHANGELOG.md`
6. Open a pull request that describes the change and how you tested it.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/), for example `feat: add account colours` or `fix(windows): find claude.exe in LOCALAPPDATA`.

## Code style

- TypeScript strict mode, with no `any`.
- One job per file.
- Constants go in `src/config.ts`, and differences between systems go in `src/platform.ts`.
- No comments in source files.
- `npm run lint` must pass.

## Reporting bugs

Use the bug report template. Include your operating system, your editor version, `claude --version`, and the steps to reproduce. Never include tokens or private conversation content.

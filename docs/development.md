# Development guide

## Prerequisites

- Node.js 20 or later.
- npm.
- Google Chrome, for the browser UI tests.
- A Claude Code CLI that supports `--allow-account-switch`, for the real-CLI test. It never signs in or calls Anthropic. It talks to a fake API on your own machine.

## Setup

```sh
git clone https://github.com/PraiseKeyz/baton.git
cd baton
npm ci
npm run build
```

Press **F5** in VS Code to start an Extension Development Host with Baton loaded.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run build` | Compiles the extension into `dist/` and bundles the webview into `media/chat.js`. |
| `npm run typecheck` | Type-checks the extension and the webview without writing files. |
| `npm run lint` | Runs Biome's linter. |
| `npm test` | Builds, then runs the unit tests in `tests/unit/`. |
| `npm run test:chat` | Drives the panel in Chrome at desktop and phone widths, in both themes. Set `BATON_SCREENSHOTS` to a folder to save screenshots. |
| `npm run test:vscode` | Runs Baton in a real VS Code window with a temporary home folder and a fake CLI. Set `BATON_TEST_VSCODE` to the VS Code executable if it isn't in the usual macOS place. |
| `npm run test:cli` | Runs a real Claude CLI against a fake API on your machine. Set `BATON_TEST_CLI` to the CLI's full path. |
| `npm run icon` | Renders `media/icon.png` from `media/icon-large.svg`. |
| `npm run screenshots` | Retakes the README screenshots in `docs/images/` with sample data. |
| `npm run check` | Runs lint, typecheck and the unit tests. |
| `npm run package` | Runs `check`, then builds `baton.vsix`. |

## Tests

### Unit tests

`tests/unit/` uses Node's built-in test runner against the compiled code in `dist/`. The tests cover:

- `claude-process.test.cjs`: CLI arguments for each mode, streaming, several messages on one process, permission tokens, denials, stop and unexpected exit.
- `profiles-sessions.test.cjs`: profile links and conflicts, safe deletion, conversation titles and owners, history pages, cross-account detection, message validation and version sorting.
- `platform.test.cjs`: CLI names and search folders for each system, Windows environment keys, the child environment, and shortened long project folders.

### Browser UI test

`tests/chat.cjs` fills in the placeholders in `media/chat.html`, loads the page in Chrome, and stands in for VS Code's messaging. It checks sending, streaming Markdown, tool rows, permission review, the account menu, the cross-account note, the usage-limit notice and the accounts dialog. It does this at 1140 and 380 pixels wide, in the dark and light themes, and fails on any page error.

`tests/composer.cjs` runs in the same command. It checks the model picker, `@` and `/` suggestions, images, questions and plans at 900 and 300 pixels.

`tests/responsive.cjs` runs in the same command. It checks 18 widths from 180 to 900 pixels in five states, and fails if anything overlaps, spills out of its row or gets squashed.

### VS Code test

`tests/vscode.cjs` checks what only a real VS Code can show: the title bar button, group locking, adding files and selections, the shortcuts, several chats, restoring after a restart, and docking in the sidebar. It uses `tests/fixtures/fake-claude.cjs`, so it needs no account. It isn't part of CI, so run it before a release and leave its window alone while it runs.

### Real-CLI test

`tests/loopback.cjs` starts a fake Messages API on `127.0.0.1` and creates two profile folders in a temporary home folder. It then checks that:

1. A new conversation asks for permission and writes a file.
2. A second message goes to the same running process.
3. The transcript lands in the shared `projects` folder.
4. The second profile resumes the same conversation with `--allow-account-switch`.
5. The CLI lists its models and commands without saving a conversation.
6. The model, effort, mentioned files and an image reach the API.
7. A project command runs.
8. Claude asks a question, revises its plan after feedback, and has it approved.

```sh
BATON_TEST_CLI="$HOME/.vscode/extensions/anthropic.claude-code-<version>-<platform>/resources/native-binary/claude" npm run test:cli
```

## Code conventions

- TypeScript `strict`, with no `any`. Data from outside goes through `parseJson<T>` and type checks.
- Each file has one job. See [Architecture](architecture.md).
- Constants live in `src/config.ts`. Differences between systems live in `src/platform.ts`.
- No comments in source files. Names and these documents explain the code.
- The webview imports only types and side-effect-free modules from `src/`, so it doesn't pull in Node APIs.
- Messages in the UI and errors are short, plain sentences that tell the user what to do next.

## Debugging

- Open **Help → Toggle Developer Tools** in the Extension Development Host to see host logs.
- Run **Developer: Open Webview Developer Tools** to inspect the panel.
- Opening `media/chat.html` straight in a browser shows a preview with sample data, because no VS Code API is present.

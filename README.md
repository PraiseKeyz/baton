# Relay for Claude Code · 1.0

Relay is a VS Code chat panel for Claude Code that works with several Claude accounts at once. Each account stays signed in, and a conversation started with one account can be continued with another.

## Why it exists

Claude Code keeps one sign-in in `~/.claude`. Switching accounts means signing out and back in, which also switches the Claude extension and the `claude` command. A conversation started with one account is also refused by another account unless you pass the CLI's own `--allow-account-switch` flag.

Relay works around both with documented Claude Code features. It never copies credentials or edits transcripts.

- **One profile folder per account.** Each account gets its own `CLAUDE_CONFIG_DIR` under `~/.relay-claude/profiles/`, so its sign-in is kept apart from your other accounts. Each profile links back to your normal `~/.claude` for `projects`, `file-history`, `todos`, `settings.json`, `CLAUDE.md`, `skills`, `agents`, `commands`, `plugins` and `output-styles`. Every account therefore sees the same conversations, settings and skills.
- **The Default account** is your normal `~/.claude` sign-in, shared with the Claude extension and the `claude` command.
- **Moving a conversation to another account.** Claude Code records which account owns a conversation. When you continue it with another account, Relay first asks for your consent, because the earlier messages are sent to that account and its organization admins may be able to see them. Relay then resumes with `--allow-account-switch`. It remembers the answer for that conversation and account.
- **Relay never switches accounts by itself.** When an account reaches its usage limit, Relay says so and offers your other signed-in accounts. You choose, then send again.

## Using it

1. Open a trusted local folder and click **Relay** in the status bar, or run **Relay: Open Claude Chat**.
2. Click the account chip in the composer, then **Add account**. Name it, for example Work, and finish the sign-in in the terminal and browser that open. Relay refreshes when the sign-in terminal closes.
3. Pick the account for the next message from the chip. Each panel keeps its own account, so two panels can use two accounts at the same time.
4. Conversations that another account started carry a badge in the sidebar. When you open one, a note above the composer says which account continues it.

Other controls:

- **Enter** sends and **Shift+Enter** adds a line. **Escape** or **Stop** interrupts. Stopping does not undo tool actions.
- **Always ask** offers Read, Glob, Grep, Bash, Edit and Write and asks before each command or edit. **Auto** passes `--permission-mode auto`. **Claude rules** uses your saved permissions. **Read only** limits Claude to Read, Glob and Grep. None of these is a sandbox.
- The paperclip inserts a reference to a project file. The terminal button, or **Relay: Open Claude Terminal as Account…**, opens the normal `claude` command signed in as that account.
- **Manage accounts** lets you use, rename, sign in again or remove an account. Removing signs the account out and deletes its profile folder. Conversations stay.
- The panel follows VS Code's light or dark theme, in Claude's colours.

## How it runs Claude

Relay finds the newest Claude Code binary that supports `--allow-account-switch`, from the VS Code, Cursor and Windsurf extension folders and your `PATH`. To use a specific one, set `relay.cliPath`.

Each panel keeps one `claude -p --input-format stream-json --output-format stream-json` process per conversation, account and permission mode. Follow-up messages go to the running process, so they start without the CLI's startup delay. Relay checks the account's sign-in each time it starts a process. It answers permission prompts over stdio with single-use tokens, and it denies background commands and commands that contain control characters.

## Development

```sh
npm install
npm run typecheck
npm test
npm run test:chat
RELAY_TEST_CLI=/absolute/path/to/claude npm run test:cli
npm run package
```

- `npm test` runs the unit tests for the process runner, profile folders, the session index, message validation and version sorting.
- `npm run test:chat` drives the panel in Google Chrome at desktop and phone widths, in both themes. Set `RELAY_SCREENSHOTS` to a folder to keep screenshots.
- `npm run test:cli` runs the real Claude binary against a local fake API. It writes a file after a permission prompt, sends a second message to the same running process, checks that the transcript lands in the shared folder, and resumes from a second profile with `--allow-account-switch`.
- `npm run package` builds `relay.vsix`. Install it with `code --install-extension relay.vsix`.

Code layout:

- `src/cli/`: finds the CLI and builds its environment.
- `src/profiles/`: account records, profile folders, sign-in status and account actions.
- `src/sessions/`: the conversation index, owner records and history pages.
- `src/runner/`: CLI arguments and the long-running Claude process.
- `src/panel/`: the webview protocol, message validation, consent and the panel controller.
- `webview/`: the panel UI, bundled by esbuild into `media/chat.js`.
- `media/`: the panel markup, styles and icons.

The Markdown renderer is markdown-it 15.1.0, vendored with its licence in `vendor/`.

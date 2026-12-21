# Architecture

Baton is made of two parts:

- **The extension host**, written in TypeScript and compiled to `dist/`. It runs inside VS Code's extension process.
- **The webview**, written in TypeScript and bundled by esbuild into `media/chat.js`. It draws the chat panel.

The two parts talk only through typed messages. Baton has no runtime dependencies other than VS Code and the Claude Code CLI.

```
 ┌──────────────────────────┐        typed messages        ┌──────────────────────────┐
 │ Webview (media/chat.*)   │  ◀──────────────────────────▶ │ ChatPanel (extension)    │
 │ sidebar, feed, composer, │     src/panel/protocol.ts     │ one per open chat        │
 │ account menu, dialogs    │                               └────────────┬─────────────┘
 └──────────────────────────┘                                            │
                         ┌───────────────────────┬───────────────────────┼─────────────────────┐
                         ▼                       ▼                       ▼                     ▼
               AccountService          Session index           ClaudeProcess          ConsentStore
               profiles, sign-in       transcripts, owners     long-running CLI       workspace state
                         │                       │                       │
                         ▼                       ▼                       ▼
            ~/.baton-accounts/profiles   ~/.claude/projects    claude -p --input-format stream-json
```

## Source layout

| Path | Responsibility |
| --- | --- |
| `src/extension.ts` | Activation: the status bar item, commands and the `ChatHub`. |
| `src/config.ts` | Constants: paths, limits, state keys, command IDs and settings names. |
| `src/platform.ts` | What differs between macOS, Windows and Linux: CLI file names, search folders, environment key case. |
| `src/cli/discover.ts` | Finds the newest Claude CLI that supports `--allow-account-switch`, and caches the result. |
| `src/cli/env.ts` | Builds the child process environment and sets `CLAUDE_CONFIG_DIR` for each profile. |
| `src/cli/exec.ts` | Runs short CLI commands (`--version`, `--help`, `auth status`, `auth logout`) with a time limit. |
| `src/profiles/store.ts` | Saves the list of accounts in VS Code's global state. The Default account is always first. |
| `src/profiles/layout.ts` | Creates profile folders, links shared items, and removes folders only inside the profiles root. |
| `src/profiles/identity.ts` | Reads `claude auth status --json` and the account ID from the profile's `.claude.json`. |
| `src/profiles/service.ts` | Account actions: refresh, add, sign in, rename, remove and open a terminal. It notifies panels when an account changes. |
| `src/sessions/project-folder.ts` | Maps a workspace path to Claude Code's project folder, including shortened long names. |
| `src/sessions/index.ts` | Lists conversations with title, time, size and owner, and caches results by file size and modified time. |
| `src/sessions/history.ts` | Reads earlier messages a page at a time, from the end of the transcript. |
| `src/sessions/ownership.ts` | Decides whether a conversation belongs to a different account. |
| `src/runner/modes.ts`, `args.ts` | Permission modes and the CLI arguments for each mode. |
| `src/runner/claude-process.ts` | Wraps one CLI process. It parses stream-json events, answers permission requests, and handles interrupt, exit and errors. |
| `src/runner/capabilities.ts` | Asks the CLI which models, effort levels and slash commands an account has, without saving a conversation or running hooks. |
| `src/runner/plan-file.ts` | Recognises Claude's own plan file, which plan mode may save without asking. |
| `src/panel/file-search.ts`, `rank-files.ts` | Lists project files (Git's list, or VS Code's search) and ranks them for `@` mentions. |
| `src/panel/image.ts`, `model-store.ts` | Image types and limits, and the last model and effort you used. |
| `src/panel/protocol.ts` | The message types between the webview and the extension. |
| `src/panel/parse-message.ts` | Checks every message from the webview before the extension acts on it. |
| `src/panel/consent.ts` | The consent prompt and the remembered answers. |
| `src/panel/chat-hub.ts` | Tracks every open chat. It opens tabs and the sidebar view, locks the editor group, restores chats after a restart, sends references to the right chat, and keeps a conversation from running in two chats. |
| `src/panel/surface.ts` | Gives an editor tab and a sidebar view the same interface. |
| `src/panel/reference.ts` | Turns files and selections into project paths and line numbers. |
| `src/panel/chat-panel.ts` | Coordinates one chat: the account in use, the running process, history, file references and errors. |
| `webview/*.ts` | The panel UI: sidebar, feed, composer, permission review, accounts and the usage-limit notice. |
| `media/chat.html`, `chat.css` | Markup and styles. `{{placeholders}}` are filled in by `src/panel/html.ts`. |

## The life of a message

1. The webview sends `send` with the conversation ID (empty for a new one), the account ID, the text and the permission mode.
2. `parse-message.ts` checks the message shape and the mode.
3. `ChatPanel.send` decides whether the running process can be reused. Each process belongs to one account, one conversation, one permission mode, one model and one effort level.
4. If a new process is needed, the panel does this:
   - Stops any old process.
   - Re-reads the account's sign-in status, and stops if the account behind the profile changed.
   - Checks whether the conversation belongs to another account. If it does and you haven't agreed before, shows the consent prompt.
   - Prepares the profile folder.
   - Starts `claude -p --input-format stream-json --output-format stream-json`. It passes `--session-id` for a new conversation, or `--resume`, with `--allow-account-switch` only after consent.
5. `ClaudeProcess.send` writes one user message to stdin. Stream events go to the webview as text pieces, tool updates and permission requests, until a `result` event ends the turn.
6. A successful result records the consent, remembers the account and refreshes the conversation list. The process stays running for the next message.

## Permissions

Baton starts the CLI with `--permission-prompt-tool=stdio`, so Claude Code asks Baton before using a tool. Baton then does the following:

- Gives each request a single-use random token, so a reply can't be replayed.
- Denies tools outside the chosen mode, background commands, and shell commands that contain control or bidirectional characters, without asking.
- Shows the rest to you and answers with your decision.
- Removes a request from the screen if Claude Code cancels it.

Claude's questions and plans arrive as permission requests too. Baton shows them as a form and a plan to approve, and sends your answers or feedback back with the decision. In **Plan** mode, Claude first saves its plan as a Markdown file in the profile's `plans` folder. Baton allows that one kind of file without asking.

In **Always ask** and **Plan** modes Baton also adds `permissions.ask` for Edit, Write and Bash, so saved rules can't approve those silently.

## Stopping and errors

- **Stop** sends an `interrupt` control request, closes stdin, and ends the process after 1.5 seconds if it is still running. The next message starts a new process with `--resume`.
- If the process exits on its own, the current message fails with the last lines of its error output, and the next message starts a new process.
- A result that matches the usage-limit pattern makes the webview show the limit notice.

## Theme

`media/chat.css` gets its surfaces, text, borders, focus ring, error, warning and success colours, and fonts from VS Code's theme variables (`--vscode-editor-background`, `--vscode-foreground`, `--vscode-focusBorder` and others). Each variable has a fallback taken from VS Code's Dark Modern or Light Modern theme, which the browser UI test and the design preview use.

`body.vscode-high-contrast` and `body.vscode-high-contrast-light` switch borders to `--vscode-contrastBorder` and turn off shadows.

Baton's own colour is Slate: `#8a9bb4` in dark themes and `#4f5f78` in light themes. It is used only for the logo, primary buttons, the selected conversation and account chips. It is not Anthropic's clay colour, so Baton doesn't look like an Anthropic product.

## Webview security

- The panel's Content Security Policy only allows Baton's own styles and its two script files, identified by a fresh nonce.
- Markdown is rendered with HTML, links and images turned off.
- Tool output and conversation history are cut to size before they are sent to the panel.
- Baton only runs in trusted, local workspaces.

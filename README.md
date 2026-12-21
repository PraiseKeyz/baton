# Relay for Claude Code · 0.4

Open a trusted local macOS folder, click **Relay** in the status bar or run **Relay: Open Claude Chat**. Select a project in multi-root workspaces. If an older panel is open after an update, save your drafts and run **Developer: Reload Window**.

## Conversation controls

- **Enter** sends. **Shift+Enter** inserts a line. Cmd+Enter and Ctrl+Enter still work. Escape or Stop requests interruption. Stopping does not undo tool actions.
- Start typing the next prompt while a reply streams. Relay keeps drafts in this panel until it closes. Scroll up to pause following the response. Click Latest to return.
- Use **+** in the composer to insert a relative project file reference. The CLI can read the file when needed. Unsaved editor contents are excluded.
- **Auto** passes --permission-mode auto directly to Claude for the current panel. Claude may run commands and edits without prompting, block some actions, or request review. Check the reported mode above the composer. Auto availability depends on the model, login and policy.
- Select **Always ask** to make Read, Glob, Grep, Bash, Edit and Write available. Review the proposed action and choose Allow once or Deny. Shell commands can modify files and access the network. The CLI's normal settings, hooks and managed policies still apply. Never treat this mode as a sandbox.
- **Claude rules** uses the CLI’s user, project, and local sources without forcing extra ask rules. Previously approved actions may run automatically. Relay forwards remaining prompts to you. Allow once does not save a rule.
- **Read only** limits the tool list to Read, Glob and Grep. Background requests and external MCP integrations are outside this build.
- Expand tool rows to inspect inputs and results. Output previews stop at 20,000 characters. History shows text in file order, up to 24 messages per page, reading at most 4 MiB at a time. Very large records spanning a whole page can be skipped. Previews truncate at 32,000 characters per message. The CLI resumes from the actual session, independently of the preview.
- The project picker uses Claude's default local projects directory and its usual encoded path. Long or unusual paths can differ. Avoid using two clients on the same session at once.

## Accounts

Manage accounts → Add account opens the official login. Complete browser sign-in, then click Refresh. The same default sign-in is shared with other Claude tools. Forget removes only the stored email. No token storage, simultaneous sign-ins or automatic quota rotation. Keep the login unchanged during a turn.

Relay verifies the active email and organization before sending. The first resume of an existing conversation asks to share earlier messages with the destination account and potentially its organization administrators. After success, approval is remembered for this workspace, account, organization and session. Relay adds --allow-account-switch to each approved resume. This does not transfer ownership to the official extension.

## Implementation notes

The installed Anthropic extension 2.1.348 is licensed with all rights reserved. Inspection of its package manifest and bundled host code showed a webview, native CLI, bidirectional stream-json, partial events, tool permission requests and cancellation. Relay implements its own host and interface. Each turn starts a fresh CLI process to recheck the login and apply resume authorization. This adds startup time. No independent model API client or API key is required.

The [Messages API](https://platform.claude.com/docs/en/build-with-claude/streaming) uses server-sent events. The CLI translates model output into [partial SDK messages](https://platform.claude.com/docs/en/agent-sdk/streaming-output). Relay reads one JSON object per line over stdout, responds over stdin and renders text blocks incrementally. It displays tool results separately and suppresses repeated assistant snapshots. Tool permissions use a single-use request token. Raw reasoning deltas are ignored.

## Development

Run npm install and npm run build. Launch the extension development host with F5. Run npm test for protocol tests or npm run test:chat with Google Chrome installed. To exercise the real CLI using a temporary project and loopback SSE fixture, set RELAY_TEST_CLI to an absolute compatible Claude binary path and run npm run test:cli. Browser assets are local. The vendored Markdown renderer is markdown-it 15.1.0 with its license in vendor/.

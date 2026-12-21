# Baton: Multi-Account Chat (Powered by Claude)

Baton is a chat panel for VS Code that runs Claude with more than one Claude account. Every account stays signed in at the same time. You choose which account answers each message, and you can carry a conversation from one account to another.

![Baton chat panel in the dark theme](docs/images/chat-dark.png)

> Baton is an independent project. It is not made, endorsed or supported by Anthropic. "Claude" is a trademark of Anthropic, PBC.

## Why Baton

The Claude Code CLI keeps one sign-in at a time. Changing accounts means signing out and back in, and that switches the account for every tool that uses the CLI. A conversation started with one account is also refused by another account unless you approve the move.

Baton solves both:

- **Separate sign-ins.** Each account gets its own profile folder, so signing in to one never signs you out of another.
- **Shared work.** Conversations, settings, skills, agents and plugins are shared by every account.
- **Consent before moving a conversation.** Baton asks once before another account continues a conversation, then remembers your answer.
- **Looks like the rest of your editor.** The panel uses your VS Code theme's colours and font, including high-contrast themes.
- **Manual choice only.** When an account reaches its usage limit, Baton tells you and offers your other accounts. It never switches account by itself.

## Requirements

- VS Code 1.100 or later, or another editor based on it (Cursor, Windsurf, VSCodium).
- macOS, Windows 10 or 11, or Linux.
- A Claude Code CLI that supports `--allow-account-switch`. Version 2.1.341 and later are known to work. Installing Anthropic's Claude Code extension also installs a compatible CLI. You can also install the CLI on its own by following [Anthropic's Claude Code documentation](https://code.claude.com/docs).
- A Claude subscription (Pro, Max, Team or Enterprise) for each account you add.

## Getting started

1. Install Baton from the Marketplace, or from a `.vsix` file with **Extensions: Install from VSIX…**.
2. Open a project folder and trust it when VS Code asks.
3. Click **Baton** in the status bar, or run **Baton: Open Chat** from the Command Palette.
4. Click the account button next to the permission menu, then **Add account**. Give the account a name, such as Work or Personal.
5. A terminal opens and starts the Claude sign-in. Finish signing in in your browser. Baton refreshes when that terminal closes.
6. Type a message and press **Enter**.

The **Default** account is the sign-in Claude Code already uses on your computer. You can use it as it is, or add separate accounts next to it.

## Using Baton

### Choose an account

The account button in the message box chooses the account for the next message. Each chat panel remembers its own choice, so two panels can use two accounts at the same time.

### Continue a conversation with another account

Open the conversation from the sidebar and choose a different account. A note above the message box tells you which account started the conversation and which one will continue it.

The first time you send a message, Baton asks for your consent. The earlier messages in the conversation are sent to the new account, and that account's organization admins may be able to see them. Baton remembers your answer for that conversation and account.

### When an account reaches its usage limit

Baton shows a notice that names the account and offers a **Continue as …** button for each of your other signed-in accounts. Your message goes back in the message box, so you can send it again after you choose.

![Usage limit notice offering another account](docs/images/limit-dark.png)

### Permissions

The permission menu controls what Claude may do:

| Mode | What Claude can do |
| --- | --- |
| Always ask | Read files freely, and ask before every command or file edit. |
| Auto | Uses Claude Code's auto mode, where Claude decides which commands and edits need your approval. |
| Claude rules | Follow the permission rules saved in your Claude Code settings. |
| Read only | Read and search files only. |

Your Claude Code settings, hooks and managed policies still apply. No mode is a sandbox: approved commands run with your user's rights.

### Manage accounts

Open **Manage accounts** from the account button, the sidebar, or the Command Palette.

![Accounts dialog in the light theme](docs/images/accounts-light.png)

From there you can:

- choose the account for this panel
- open a terminal running Claude as that account
- sign in again
- rename an account
- remove an account

Removing an account signs it out and deletes its profile folder. Conversations stay, because they are shared.

### Keyboard

| Key | Action |
| --- | --- |
| Enter | Send |
| Shift+Enter | New line |
| Escape | Stop the reply |
| Alt+N (Option+N on macOS) | New conversation |

## Commands

| Command | What it does |
| --- | --- |
| Baton: Open Chat | Opens the chat panel for the current folder. |
| Baton: Manage Accounts | Opens the chat panel at the accounts dialog. |
| Baton: Add Account | Adds an account and starts its sign-in. |
| Baton: Open Claude Terminal as Account… | Opens the Claude CLI in a terminal as the account you pick. |

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `baton.cliPath` | empty | Full path to the Claude CLI. When empty, Baton uses the newest installed copy that supports `--allow-account-switch`. |

## Privacy

Baton has no servers and collects no telemetry. Your messages go from the Claude Code CLI to Anthropic, exactly as they do when you use the CLI yourself. Baton never reads, copies or stores your sign-in tokens. Read [the privacy notice](docs/privacy.md) for the details.

## Learn more

- [How accounts and profiles work](docs/accounts-and-profiles.md)
- [Platform notes for macOS, Windows and Linux](docs/platform-support.md)
- [Troubleshooting](docs/troubleshooting.md)
- [Architecture](docs/architecture.md)
- [Development guide](docs/development.md)
- [Release process](docs/releasing.md)
- [Changelog](CHANGELOG.md)
- [Security policy](SECURITY.md)
- [Contributing](CONTRIBUTING.md)

## License

[MIT](LICENSE). The bundled Markdown renderer is [markdown-it](https://github.com/markdown-it/markdown-it), also under the MIT license (see `vendor/LICENSE`).

# Platform support

Relay runs on macOS, Windows and Linux. It runs in the local editor window (extension kind `ui`), and it does not run in Remote SSH, WSL, dev container or browser-based workspaces.

## Where Relay looks for the Claude CLI

Relay uses the first match it finds, in this order:

1. The `relayAccounts.cliPath` setting, if you set one.
2. The CLI bundled with Anthropic's Claude Code extension, in the `extensions` folder of VS Code, VS Code Insiders, VSCodium, Cursor or Windsurf. When several versions are installed, Relay uses the newest.
3. Every folder on your `PATH`.
4. The usual install locations for your system, listed below.

Relay skips any copy that does not support `--allow-account-switch`.

| System | File name | Extra places checked |
| --- | --- | --- |
| macOS | `claude` | `~/.local/bin`, `~/.claude/local`, `/opt/homebrew/bin`, `/usr/local/bin` |
| Linux | `claude` | `~/.local/bin`, `~/.claude/local`, `/usr/local/bin`, `/usr/bin` |
| Windows | `claude.exe` | `%USERPROFILE%\.local\bin`, `%USERPROFILE%\.claude\local`, `%LOCALAPPDATA%\Programs\claude` |

On Windows, Relay runs `claude.exe` directly. It does not run `claude.cmd` wrappers from an npm install, because those need a command shell. If your only copy is an npm install, install the native Claude Code CLI or the Claude Code extension, or set `relayAccounts.cliPath` to a `claude.exe`.

## Environment

Relay starts the CLI with your editor's environment, minus every variable that starts with `ANTHROPIC_`, `CLAUDE_` or `CLAUDECODE`. Those variables could point Claude Code at an API key or a different configuration folder than the account you chose. Relay then sets `CLAUDE_CONFIG_DIR` for added accounts.

It also adds the usual install folders to `PATH`, so the CLI can find tools such as `git`. On Windows it updates the existing `Path` variable whatever its letter case.

## Linking shared folders

| System | Folders | Files (`settings.json`, `CLAUDE.md`) |
| --- | --- | --- |
| macOS and Linux | Symbolic links | Symbolic links |
| Windows | Directory junctions, no special rights needed | Symbolic links, which need Developer Mode or administrator rights |

If Windows refuses to create a file link, Relay keeps going. It tells you once which files that account keeps separately. To share them, turn on Developer Mode (**Settings → System → For developers**), then use the account again. Relay creates the missing links when it next prepares the profile.

## Project folders

Claude Code stores each project's conversations in a folder named after the project path, with every character that is not a letter or digit replaced by `-`. Names longer than 200 characters are cut short and given a suffix. Deep paths, which are common on Windows, hit this limit.

Relay first looks for the full name. If that doesn't exist, it looks for folders that start with the first 200 characters. When more than one matches, it reads the `cwd` recorded in each folder's transcripts to pick the right one. On Windows, names and paths are compared without regard to letter case.

## Keyboard shortcuts

The new-conversation shortcut is **Option+N** on macOS and **Alt+N** on Windows and Linux. The panel shows the correct label for your system.

## Tested setups

| System | What is tested |
| --- | --- |
| macOS (Apple silicon) | Unit tests, browser UI tests, and the real-CLI test against Claude Code 2.1.353. |
| Linux (Ubuntu, in CI) | Unit tests, browser UI tests and the real-CLI test. |
| Windows (in CI) | Unit tests and packaging. |

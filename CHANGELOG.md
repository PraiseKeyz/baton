# Changelog

All notable changes to Relay are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-21

First public release, under the name **Relay: Multi-Account Chat (Powered by Claude)** and the extension ID `praisekeyz.relay-accounts`.

### Added

- Separate profile folder per account under `~/.relay-accounts/profiles`, so several accounts stay signed in together.
- Profiles share conversations, settings, `CLAUDE.md`, skills, agents, commands, plugins and output styles with `~/.claude`.
- Account button in the message box, so each panel can use its own account.
- Moving a conversation to another account, based on Claude Code's session owner records. Relay asks for consent once, then uses `--allow-account-switch`.
- Usage-limit notice that offers your other signed-in accounts. Relay never switches account automatically.
- Accounts dialog to choose, sign in, rename, remove, or open a terminal as an account.
- Commands: **Open Chat**, **Manage Accounts**, **Add Account** and **Open Claude Terminal as Account…**.
- `relayAccounts.cliPath` setting.
- Windows support: finds `claude.exe`, links shared folders with junctions, and handles the `Path` environment variable whatever its letter case.
- Linux support: looks for the CLI in `~/.local/bin`, `/usr/local/bin` and `/usr/bin`.
- Finds conversations for very long project paths, which Claude Code stores under a shortened folder name.
- Relay's own visual design, which follows the VS Code light or dark theme.

### Changed

- One Claude process now serves a whole conversation, instead of a new process for every message.
- Relay finds the CLI in about 80 ms, reading the bundled CLI's version from its folder name.
- The code is split into typed modules for the CLI, profiles, sessions, the process runner, the panel and the webview.

### Notes for earlier private builds

The private builds `local-praise.relay-claude` 0.x and 1.0.0 are replaced by this extension. Uninstall them first, because both use the status bar item. Your conversations are not affected, because they live in Claude Code's own folders.

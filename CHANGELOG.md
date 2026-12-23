# Changelog

All notable changes to Baton are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.1.1] - 2026-12-23

### Fixed

- Continuing a conversation that had left a background command running could show "Done." instead of a reply, then stay on "Starting Claude" for the next message.
- The notice that your next message continues a conversation as another account stayed visible while that account was already replying.

## [1.1.0] - 2026-12-22

### Added

- Baton button in the editor title bar. It opens the chat beside your file.
- Baton locks its editor group when it opens beside your code, so files you open don't replace the chat. Turn this off with `baton.lockEditorGroup`.
- **Add to Baton** in the editor menu, and **Add File to Baton** in the Explorer and tab menus. Selected lines are added with their line numbers, and unsaved text is included.
- Shortcuts: **Alt+Shift+J** switches between code and chat, and **Alt+Shift+K** adds the selected lines.
- Baton can be docked in the sidebar with **Open in Sidebar**. Set `baton.location` to `sidebar` to always open it there.
- Several chats at once, each in its own tab with its own account. Tabs are named after their conversation.
- Chats come back after VS Code restarts, with their conversation, account, permission mode and unsent message.
- Model and effort picker, listing what the chosen account can use.
- **Plan** permission mode. Claude proposes a plan, and you approve it or ask for changes before any work starts.
- Claude can ask you questions, with answers to pick from or your own words.
- Type **@** to mention project files and folders, and **/** to use Claude Code's commands and your own commands and skills.
- Images can be pasted, dropped or attached to a message.
- Code changes are shown as diffs with line numbers, both in the conversation and when Claude asks for permission to edit.
- Each reply ends with a summary: steps, files changed and lines added and removed. Click a file to open it.
- A button in the header hides the steps and shows only the final replies.
- Saved conversations show when they moved to another account, where Claude Code recorded it.

### Changed

- Baton opens beside your code instead of on top of it.
- A conversation can only run in one chat at a time. Sending from a second chat moves the conversation there.
- The panel layout fits narrow sidebars.
- Each reply is one timeline of text, thinking and tool steps, instead of a separate "Claude" message for every remark. Saved conversations now include their steps.

### Fixed

- The **Sign in** button in the accounts dialog is readable in light themes.

## [1.0.0] - 2026-12-21

First public release, under the name **Baton: Multi-Account Chat (Powered by Claude)** and the extension ID `praisekeyz.baton-accounts`.

### Added

- Separate profile folder per account under `~/.baton-accounts/profiles`, so several accounts stay signed in together.
- Profiles share conversations, settings, `CLAUDE.md`, skills, agents, commands, plugins and output styles with `~/.claude`.
- Account button in the message box, so each panel can use its own account.
- Moving a conversation to another account, based on Claude Code's session owner records. Baton asks for consent once, then uses `--allow-account-switch`.
- Usage-limit notice that offers your other signed-in accounts. Baton never switches account automatically.
- Accounts dialog to choose, sign in, rename, remove, or open a terminal as an account.
- Commands: **Open Chat**, **Manage Accounts**, **Add Account** and **Open Claude Terminal as Account…**.
- `baton.cliPath` setting.
- Windows support: finds `claude.exe`, links shared folders with junctions, and handles the `Path` environment variable whatever its letter case.
- Linux support: looks for the CLI in `~/.local/bin`, `/usr/local/bin` and `/usr/bin`.
- Finds conversations for very long project paths, which Claude Code stores under a shortened folder name.
- The panel uses your VS Code theme's colours and font, including high-contrast themes. Baton's own Slate colour is used only for its logo, main buttons and highlights.

### Changed

- One Claude process now serves a whole conversation, instead of a new process for every message.
- Baton finds the CLI in about 80 ms, reading the bundled CLI's version from its folder name.
- The code is split into typed modules for the CLI, profiles, sessions, the process runner, the panel and the webview.

### Notes for earlier private builds

Earlier private builds were called "Relay", with the IDs `local-praise.relay-claude` and `praisekeyz.relay-accounts`. This extension replaces them. Uninstall them first, because they add the same status bar item. Your conversations are not affected, because they live in Claude Code's own folders.

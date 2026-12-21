# Privacy notice

Baton runs entirely on your computer. It has no servers of its own and sends nothing to its author.

## What Baton sends, and where

| Data | Goes to | How |
| --- | --- | --- |
| Your messages, and the files and command output Claude reads | Anthropic | Through the Claude Code CLI on your computer, the same way as when you use the CLI yourself. |
| Earlier messages of a conversation you move to another account | Anthropic, under that account | Only after you agree in the consent prompt. |

Baton makes no other network requests. It has no telemetry, analytics or crash reporting.

## What Baton stores on your computer

| Data | Where |
| --- | --- |
| The names of your accounts and their profile folder paths | VS Code's global extension storage |
| The last account you used | VS Code's global extension storage |
| Your consent answers, saved as one-way hashes of account, organization, project and conversation | VS Code's per-workspace extension storage |
| Each open chat's project folder, conversation ID, account, permission mode and unsent message, so it can come back after a restart | VS Code's per-workspace storage |
| One profile folder per added account, holding Claude Code's own files for that account | `~/.baton-accounts/profiles/` |

Baton never reads, copies or stores sign-in tokens. Claude Code keeps them in the macOS Keychain, or in a credentials file inside each profile folder on Windows and Linux.

Baton reads, but never changes, Claude Code's conversation transcripts in `~/.claude/projects`. It reads them to show titles, owners and earlier messages.

## Removing Baton's data

- To remove one account, use **Remove** in the accounts dialog. That signs the account out and deletes its profile folder.
- To remove everything:
  1. Remove each added account.
  2. Uninstall Baton.
  3. Delete `~/.baton-accounts`.

Your conversations stay in `~/.claude/projects`, which belongs to Claude Code.

## Anthropic's terms

Each account is subject to Anthropic's terms and its organization's policies. Baton does not change how Anthropic handles your data. See Anthropic's privacy policy for that.

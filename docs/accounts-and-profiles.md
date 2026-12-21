# Accounts and profiles

This page explains how Relay keeps several Claude accounts signed in at once, what the accounts share, and what happens when a conversation moves from one account to another.

## The Default account

The Default account is the Claude Code sign-in that already exists on your computer. Its files live in `~/.claude` and `~/.claude.json`, which are `%USERPROFILE%\.claude` and `%USERPROFILE%\.claude.json` on Windows. The Claude Code extension and the `claude` command in a terminal use the same sign-in.

Relay uses the Default account as it is and never changes it on its own. If you choose **Sign in again** on the Default account, Relay first warns you that the change also affects your other Claude tools.

## Added accounts

Each account you add gets its own profile folder:

| System | Profile folder |
| --- | --- |
| macOS and Linux | `~/.relay-accounts/profiles/<id>` |
| Windows | `%USERPROFILE%\.relay-accounts\profiles\<id>` |

Relay runs Claude Code with the `CLAUDE_CONFIG_DIR` environment variable pointing at that folder. Claude Code then keeps that account's sign-in apart from your other accounts:

- On macOS the token goes in the Keychain, in an entry tied to that folder.
- On Windows and Linux the token goes in a credentials file inside the profile folder.

Relay never reads or copies these tokens.

## What every account shares

Each profile folder holds links back to your Default folder:

| Shared item | What it holds |
| --- | --- |
| `projects` | Conversation transcripts |
| `file-history` | File checkpoints used to rewind edits |
| `todos` | Task lists |
| `settings.json` | Your Claude Code settings and permission rules |
| `CLAUDE.md` | Your personal instructions |
| `skills`, `agents`, `commands` | Your skills, subagents and slash commands |
| `plugins` | Installed plugins |
| `output-styles` | Output styles |

Relay creates `projects` and `file-history` if they don't exist yet. It links the other items only if they already exist in your Default folder, and it links new ones the next time the account is used.

Each account keeps its own:

- sign-in
- `.claude.json`, which holds that account's onboarding state, account details and per-project trust
- caches and logs

If a profile already has its own copy of a shared item, Relay leaves it alone and tells you once that it is separate.

On Windows, Relay links folders with directory junctions, which need no special rights. Linking single files such as `settings.json` needs either Developer Mode or administrator rights. Without them, Relay tells you which files are not shared. See [Platform support](platform-support.md).

## Choosing an account

Each chat panel remembers its own account. Relay checks an account's sign-in each time it starts Claude for it. If the account behind a profile has changed since the last check, Relay stops and asks you to look before sending.

## Moving a conversation to another account

When Claude Code starts a conversation with a subscription account, it writes a `session-owner` record into the transcript. The record holds the account ID and organization ID.

When you send a message, Relay compares that owner with the account you chose:

- If they match, or the conversation has no owner record, Relay resumes the conversation normally.
- If they differ, Relay asks for your consent before sending. The earlier messages in the conversation will go to the new account, and that account's organization admins may be able to see them.
- If you agree, Relay resumes with Claude Code's `--allow-account-switch` flag. The conversation keeps the same ID.
- Relay remembers your answer for that conversation, account and project, so it doesn't ask again.
- If you decline, nothing is sent and your message stays in the message box.

The sidebar marks conversations owned by an account other than the one in use.

## Usage limits

When Claude reports that an account has reached a usage limit, Relay shows a notice that names the account. The notice offers **Continue as …** for each of your other signed-in accounts and **Add account**. Your message goes back into the message box.

Relay never retries a message with another account on its own. You decide which account to use.

## Removing an account

**Remove** in the accounts dialog:

1. Asks you to confirm.
2. Runs `claude auth logout` for that profile, which deletes its sign-in.
3. Deletes the profile folder. Links are removed without touching the shared files they point to.
4. Forgets the account in Relay.

Conversations remain in the shared `projects` folder. The Default account cannot be removed.

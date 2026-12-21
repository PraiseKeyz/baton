# Troubleshooting

## "No compatible Claude CLI found"

Baton could not find a Claude Code CLI that supports `--allow-account-switch`.

1. Install or update Anthropic's Claude Code extension, or install the Claude Code CLI.
2. Check the version by running `claude --version` in a terminal. Version 2.1.341 or later is known to work.
3. If the CLI is installed somewhere unusual, set `baton.cliPath` to the full path of `claude`, or of `claude.exe` on Windows.
4. Run **Developer: Reload Window**.

## An account shows "Not signed in"

Open **Manage accounts** and choose **Sign in** for that account. Finish the sign-in in your browser, then close the sign-in terminal. Baton refreshes when that terminal closes. You can also click **Refresh** in the accounts dialog.

## An account shows "Signed in with an API key or Console account"

Baton needs a Claude subscription sign-in. Choose **Sign in again** and sign in with your Claude account, not an Anthropic Console account.

## "The sign-in for … changed"

The account behind that profile changed after Baton last checked it, for example because someone signed in from a terminal. Open **Manage accounts**, check the email shown, then send again.

## "This conversation is not available in this project"

Baton only lists conversations that Claude Code saved for the folder that is open. Open the folder where the conversation was started. If the conversation came from a very deep path, see [Project folders](platform-support.md#project-folders).

## "This conversation is running in another Baton chat"

Another chat is still working on that conversation. Wait for it to finish, or stop it there, then send again.

## Claude refuses to continue a conversation from another account

Baton only adds `--allow-account-switch` after you agree in the consent prompt. If you declined, choose the conversation again and send. Baton asks once more.

If Claude still refuses, the Claude Code CLI may be too old. See the first section.

## A shared file is not shared on Windows

Windows needs Developer Mode or administrator rights to link single files. Turn on Developer Mode (**Settings → System → For developers**), then use the account again. Folders such as `projects` are always shared, through junctions.

## "Auto requested · Claude reports default"

Auto mode depends on your plan, model and organization policy. When it isn't available, Claude Code falls back to a stricter mode and Baton shows which one.

## The panel is blank after an update

Run **Developer: Reload Window**.

## An older build also appears

Earlier private builds were called "Relay", with the IDs `local-praise.relay-claude` and `praisekeyz.relay-accounts`. Uninstall them from the Extensions view, then reload the window.

## Reporting a problem

Open an issue at <https://github.com/PraiseKeyz/baton/issues>. Include:

- your operating system
- your editor and its version
- the output of `claude --version`
- the steps that cause the problem

Do not include sign-in tokens or private conversation content.

# Security policy

## Supported versions

Only the latest release gets security fixes.

## Reporting a vulnerability

Please report security problems privately. Use GitHub's **Report a vulnerability** button on the [Security tab](https://github.com/PraiseKeyz/relay-accounts/security/advisories/new). Do not open a public issue.

Include:

- the Relay version, your editor and your operating system
- the output of `claude --version`
- what an attacker could do, and the steps to reproduce it

Do not send sign-in tokens or private conversations.

You should get a reply within 7 days. Fixes for confirmed problems ship in a patch release, and the reporter is credited unless they ask not to be.

## Scope

In scope:

- Ways for content in a workspace, a transcript or Claude's output to run code in the Relay panel.
- Ways to get a tool approved without the user's decision, or to replay an earlier approval.
- Ways to send a conversation to a different account without the user's consent.
- Ways to make Relay delete files outside its own profile folders.
- Leaks of sign-in tokens or conversation content by Relay.

Out of scope:

- Problems in the Claude Code CLI or in Anthropic's services. Report those to Anthropic.
- Actions you approved in a permission prompt, or allowed through Auto mode or your saved Claude Code rules.
- Attacks that need control of your user account or your editor.

## Design safeguards

See [Architecture](docs/architecture.md#permissions) for how Relay handles permissions, consent and the panel's Content Security Policy.

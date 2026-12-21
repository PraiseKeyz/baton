# Release process

Relay is published to two places:

- the Visual Studio Marketplace, used by VS Code
- Open VSX, used by Cursor, Windsurf and VSCodium

Every release is also attached to a GitHub release as a `.vsix` file.

## One-time setup

1. **Marketplace publisher.**
   1. Sign in at <https://marketplace.visualstudio.com/manage> with a Microsoft account.
   2. Create the publisher `praisekeyz`. If you choose another ID, change `publisher` in `package.json` to match.
   3. In Azure DevOps, create a Personal Access Token with the **Marketplace → Manage** scope and **All accessible organizations**.
   4. Save it as the repository secret `VSCE_PAT`.
2. **Open VSX.**
   1. Sign in at <https://open-vsx.org> with GitHub and sign the publisher agreement.
   2. Create an access token.
   3. Create the namespace with `npx ovsx create-namespace praisekeyz -p <token>`.
   4. Save the token as the repository secret `OVSX_PAT`.

The release workflow skips either store if its secret is missing. The GitHub release is created either way.

## Cutting a release

1. Make sure `main` is green in CI.
2. Update `CHANGELOG.md`: move the changes under a new version heading with today's date.
3. Update the version:
   ```sh
   npm version <major|minor|patch> --no-git-tag-version
   ```
4. Commit with the message `chore: release vX.Y.Z` and push to `main`.
5. Tag and push the tag:
   ```sh
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```
6. The **Release** workflow then:
   - runs the full check
   - builds `relay-accounts-X.Y.Z.vsix`
   - creates a GitHub release with that file attached and the matching changelog section as its notes
   - publishes to the Marketplace and Open VSX when their tokens are set

## Checking a release

- Install the `.vsix` from the GitHub release on a clean editor, then:
  - open Relay
  - add an account
  - send a message
  - continue a conversation with a second account
- Check the Marketplace and Open VSX pages for the new version, the README and the screenshots.

## Versioning

- **Patch:** fixes that change no behaviour.
- **Minor:** new features and new settings.
- **Major:** changes that need users to act, such as renamed settings or commands, or a new minimum VS Code or Claude Code version.

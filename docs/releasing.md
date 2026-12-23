# Release process

Baton is published to two places:

- the Visual Studio Marketplace, used by VS Code
- Open VSX, used by Cursor, Windsurf and VSCodium

Every release is also attached to a GitHub release as a `.vsix` file.

## One-time setup

1. **Marketplace publisher.**
   1. Sign in at <https://marketplace.visualstudio.com/manage> with a Microsoft account.
   2. Create the publisher `praisekeyz`. If you choose another ID, change `publisher` in `package.json` to match.
   3. Open the publisher's **Trusted Publishing** tab and create a policy for GitHub Actions with owner `PraiseKeyz`, repository `baton` and workflow `release.yml`. Leave the environment empty.

   The Marketplace then trusts that workflow, so there is no token to store or renew. If you rename the repository or the workflow file, update the policy.
2. **Open VSX.**
   1. Sign in at <https://open-vsx.org> with GitHub and sign the publisher agreement.
   2. Create the namespace `praisekeyz` in the settings, under **Namespaces**.
   3. Publish the first version by hand, because Open VSX only accepts a trusted publisher for an extension that already exists. Create an access token, download the `.vsix` from the GitHub release, run `npx ovsx publish baton-X.Y.Z.vsix` and paste the token when asked. Delete the token afterwards.
   4. Claim ownership of the namespace by opening an issue at <https://github.com/EclipseFdn/open-vsx.org/issues/new/choose>. Creating a namespace only makes you a contributor, and trusted publishing needs an owner.
   5. Once ownership is granted, open **Trusted Publishers** in the settings and add GitHub Actions with owner `PraiseKeyz`, repository `baton` and workflow `release.yml`. Leave the environment empty.
   6. Turn the step on with `gh variable set OPEN_VSX_TRUSTED --body true`.

The release workflow skips Open VSX until `OPEN_VSX_TRUSTED` is `true`. Until then, publish each release there by hand as in step 3.

If publishing to the Marketplace fails, the workflow stops before it creates the GitHub release. Fix the cause, then re-run the workflow. A re-run skips whatever is already published.

## When to release

Pushing to `main` publishes nothing. Only a `v*` tag does. Collect finished work under **Unreleased** in `CHANGELOG.md`, try it with `npm run package`, and release it together. Release a patch in between only for a serious problem.

## Cutting a release

1. Make sure `main` is green in CI, and that `npm run test:vscode` passes.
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
   - builds `baton-X.Y.Z.vsix`
   - publishes to the Marketplace
   - creates a GitHub release with that file attached and the matching changelog section as its notes
   - publishes to Open VSX when `OPEN_VSX_TRUSTED` is `true`

## Checking a release

- Install the `.vsix` from the GitHub release on a clean editor, then:
  - open Baton
  - add an account
  - send a message
  - continue a conversation with a second account
- Check the Marketplace and Open VSX pages for the new version, the README and the screenshots.

## Versioning

- **Patch:** fixes that change no behaviour.
- **Minor:** new features and new settings.
- **Major:** changes that need users to act, such as renamed settings or commands, or a new minimum VS Code or Claude Code version.

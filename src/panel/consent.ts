import { createHash } from "node:crypto";
import * as v from "vscode";
import { STATE_KEYS } from "../config";
import type { ProfileIdentity } from "../profiles/types";

function consentKey(identity: ProfileIdentity, cwd: string, sessionId: string): string {
  const digest = createHash("sha256")
    .update(JSON.stringify([identity.accountUuid ?? identity.email, identity.orgId, cwd, sessionId]))
    .digest("hex");
  return STATE_KEYS.consentPrefix + digest;
}

export class ConsentStore {
  constructor(private readonly state: v.Memento) {}

  has(identity: ProfileIdentity, cwd: string, sessionId: string): boolean {
    return this.state.get<boolean>(consentKey(identity, cwd, sessionId), false);
  }

  remember(identity: ProfileIdentity, cwd: string, sessionId: string): Thenable<void> {
    return this.state.update(consentKey(identity, cwd, sessionId), true);
  }

  async ask(identity: ProfileIdentity, title: string): Promise<boolean> {
    const org = identity.orgName ? ` (${identity.orgName})` : "";
    const choice = await v.window.showWarningMessage(
      `Continue “${title}” with ${identity.email}${org}?`,
      {
        modal: true,
        detail:
          "Another account started this conversation. Its earlier messages will be sent to this account, and this account's organization admins may be able to see them. Relay remembers your answer for this conversation and account.",
      },
      "Continue with this account",
    );
    return choice === "Continue with this account";
  }
}

import * as fs from "node:fs";
import { join } from "node:path";
import { DEFAULT_GLOBAL_STATE, PROFILE_GLOBAL_STATE } from "../config";
import type { ClaudeCli } from "../cli/discover";
import { profileEnv } from "../cli/env";
import { exec } from "../cli/exec";
import { parseJson } from "../util/json";
import type { ProfileIdentity, ProfileRecord, ProfileStatus } from "./types";

interface AuthStatusJson {
  loggedIn?: boolean;
  authMethod?: string;
  email?: string;
  orgId?: string;
  orgName?: string;
  subscriptionType?: string;
  planTier?: string;
}

interface GlobalStateJson {
  oauthAccount?: {
    accountUuid?: string;
    emailAddress?: string;
    organizationUuid?: string;
  };
}

function accountUuid(record: ProfileRecord, email: string, orgId: string): string | undefined {
  const file = record.configDir ? join(record.configDir, PROFILE_GLOBAL_STATE) : DEFAULT_GLOBAL_STATE;
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
  const account = parseJson<GlobalStateJson>(text)?.oauthAccount;
  if (!account?.accountUuid) return undefined;
  if (account.emailAddress && account.emailAddress.toLowerCase() !== email) return undefined;
  if (account.organizationUuid && orgId && account.organizationUuid !== orgId) return undefined;
  return account.accountUuid;
}

export async function readStatus(cli: ClaudeCli, record: ProfileRecord): Promise<ProfileStatus> {
  let stdout: string;
  try {
    stdout = (await exec(cli.path, ["auth", "status", "--json"], profileEnv(record.configDir))).stdout;
  } catch {
    return { record, state: "error", message: "Could not read the sign-in status." };
  }
  const status = parseJson<AuthStatusJson>(stdout);
  if (!status) return { record, state: "error", message: "Could not read the sign-in status." };
  if (!status.loggedIn) return { record, state: "signedOut" };
  if (status.authMethod !== "claude.ai" || !status.email || !status.orgId)
    return {
      record,
      state: "unsupported",
      message: "Signed in with an API key or Console account. Baton needs a Claude subscription sign-in.",
    };
  const email = status.email.toLowerCase();
  const identity: ProfileIdentity = {
    email,
    orgId: status.orgId,
    orgName: status.orgName ?? "",
    plan: status.subscriptionType ?? status.planTier ?? "",
    accountUuid: accountUuid(record, email, status.orgId),
  };
  return { record, state: "signedIn", identity };
}

export function sameIdentity(a: ProfileIdentity | undefined, b: ProfileIdentity | undefined): boolean {
  return Boolean(a && b && a.email === b.email && a.orgId === b.orgId);
}

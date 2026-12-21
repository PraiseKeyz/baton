import type { ProfileIdentity } from "../profiles/types";
import type { SessionOwner } from "./index";

export function isCrossAccount(owner: SessionOwner | undefined, identity: ProfileIdentity): boolean {
  if (!owner) return false;
  if (!identity.accountUuid) return true;
  return owner.accountUuid !== identity.accountUuid || owner.organizationUuid !== identity.orgId;
}

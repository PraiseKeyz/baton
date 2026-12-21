export interface ProfileRecord {
  id: string;
  label: string;
  configDir?: string;
}

export interface ProfileIdentity {
  email: string;
  orgId: string;
  orgName: string;
  plan: string;
  accountUuid?: string;
}

export type ProfileState = "signedIn" | "signedOut" | "unsupported" | "error";

export interface ProfileStatus {
  record: ProfileRecord;
  state: ProfileState;
  identity?: ProfileIdentity;
  message?: string;
}

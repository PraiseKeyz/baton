import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type { Memento } from "vscode";
import { DEFAULT_PROFILE_ID, DEFAULT_PROFILE_LABEL, PROFILES_DIR, STATE_KEYS } from "../config";
import type { ProfileRecord } from "./types";

const DEFAULT_RECORD: ProfileRecord = { id: DEFAULT_PROFILE_ID, label: DEFAULT_PROFILE_LABEL };

function valid(value: unknown): value is ProfileRecord {
  if (!value || typeof value !== "object") return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.id === "string" &&
    typeof r.label === "string" &&
    (r.configDir === undefined || typeof r.configDir === "string")
  );
}

export class ProfileStore {
  constructor(private readonly state: Memento) {}

  list(): ProfileRecord[] {
    const stored = this.state.get<unknown[]>(STATE_KEYS.profiles, []).filter(valid);
    return [DEFAULT_RECORD, ...stored.filter((r) => r.id !== DEFAULT_PROFILE_ID)];
  }

  get(id: string): ProfileRecord | undefined {
    return this.list().find((r) => r.id === id);
  }

  async add(label: string): Promise<ProfileRecord> {
    const id = randomUUID();
    const record: ProfileRecord = { id, label, configDir: join(PROFILES_DIR, id) };
    await this.save([...this.custom(), record]);
    return record;
  }

  async rename(id: string, label: string): Promise<void> {
    if (id === DEFAULT_PROFILE_ID) return;
    await this.save(this.custom().map((r) => (r.id === id ? { ...r, label } : r)));
  }

  async remove(id: string): Promise<void> {
    await this.save(this.custom().filter((r) => r.id !== id));
  }

  lastUsed(): string | undefined {
    return this.state.get<string>(STATE_KEYS.lastProfile);
  }

  async setLastUsed(id: string): Promise<void> {
    await this.state.update(STATE_KEYS.lastProfile, id);
  }

  private custom(): ProfileRecord[] {
    return this.list().filter((r) => r.id !== DEFAULT_PROFILE_ID);
  }

  private save(records: ProfileRecord[]): Thenable<void> {
    return this.state.update(STATE_KEYS.profiles, records);
  }
}

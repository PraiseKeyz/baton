import * as v from "vscode";
import { DEFAULT_PROFILE_ID, HOME } from "../config";
import type { ClaudeCli } from "../cli/discover";
import { profileEnv } from "../cli/env";
import { exec } from "../cli/exec";
import type { ProfileView } from "../panel/protocol";
import { readStatus } from "./identity";
import { prepareProfileDir, removeProfileDir } from "./layout";
import type { ProfileStore } from "./store";
import type { ProfileRecord, ProfileStatus } from "./types";

const LABEL_LIMIT = 40;

export class AccountService implements v.Disposable {
  private readonly statuses = new Map<string, ProfileStatus>();
  private readonly changed = new v.EventEmitter<void>();
  private readonly loginTerminals = new Set<v.Terminal>();
  private readonly subscriptions: v.Disposable[] = [];
  private readonly warned = new Set<string>();
  private refreshing: Promise<void> | undefined;
  readonly onDidChange = this.changed.event;

  constructor(
    private readonly store: ProfileStore,
    private readonly cli: () => Promise<ClaudeCli>,
  ) {
    this.subscriptions.push(
      v.window.onDidCloseTerminal((terminal) => {
        if (!this.loginTerminals.delete(terminal)) return;
        void this.refresh();
      }),
    );
  }

  dispose(): void {
    this.changed.dispose();
    for (const s of this.subscriptions) s.dispose();
  }

  records(): ProfileRecord[] {
    return this.store.list();
  }

  record(id: string): ProfileRecord | undefined {
    return this.store.get(id);
  }

  status(id: string): ProfileStatus | undefined {
    return this.statuses.get(id);
  }

  lastUsed(): string | undefined {
    return this.store.lastUsed();
  }

  rememberLastUsed(id: string): Thenable<void> {
    return this.store.setLastUsed(id);
  }

  views(): ProfileView[] {
    return this.records().map((record) => {
      const status = this.statuses.get(record.id);
      return {
        id: record.id,
        label: record.label,
        isDefault: record.id === DEFAULT_PROFILE_ID,
        state: status?.state ?? "checking",
        email: status?.identity?.email,
        orgName: status?.identity?.orgName,
        plan: status?.identity?.plan,
        message: status?.message,
      };
    });
  }

  findByAccount(accountUuid: string, orgId: string): ProfileStatus | undefined {
    for (const status of this.statuses.values())
      if (status.identity?.accountUuid === accountUuid && status.identity.orgId === orgId) return status;
    return undefined;
  }

  refresh(): Promise<void> {
    if (!this.refreshing)
      this.refreshing = this.load().finally(() => {
        this.refreshing = undefined;
      });
    return this.refreshing;
  }

  async verify(id: string): Promise<ProfileStatus> {
    const record = this.require(id);
    this.prepare(record);
    const status = await readStatus(await this.cli(), record);
    this.statuses.set(id, status);
    this.changed.fire();
    return status;
  }

  prepare(record: ProfileRecord): void {
    if (!record.configDir) return;
    const report = prepareProfileDir(record.configDir);
    const separate = [...report.conflicts, ...report.unshared];
    const key = `${record.id}:${separate.join(",")}`;
    if (!separate.length || this.warned.has(key)) return;
    this.warned.add(key);
    const reason = report.unshared.length
      ? " Windows needs Developer Mode turned on to link files, so Baton could not share them."
      : "";
    void v.window.showWarningMessage(
      `The “${record.label}” account keeps its own ${separate.join(", ")}, separate from your other accounts.${reason}`,
    );
  }

  async add(): Promise<ProfileRecord | undefined> {
    const label = await this.askLabel("Name this account, for example Work or Personal", "");
    if (!label) return undefined;
    const record = await this.store.add(label);
    this.prepare(record);
    this.changed.fire();
    await this.signIn(record.id);
    return record;
  }

  async signIn(id: string): Promise<void> {
    const record = this.require(id);
    if (record.id === DEFAULT_PROFILE_ID) {
      const choice = await v.window.showWarningMessage(
        "Sign in to the Default account again?",
        {
          modal: true,
          detail:
            "The Default account is the normal ~/.claude sign-in used by the Claude extension and the claude command. Signing in here changes it for them too. Use Add account to keep accounts separate.",
        },
        "Sign in",
      );
      if (choice !== "Sign in") return;
    }
    this.prepare(record);
    const cli = await this.cli();
    const terminal = v.window.createTerminal({
      name: `Sign in · ${record.label}`,
      shellPath: cli.path,
      shellArgs: ["auth", "login", "--claudeai"],
      cwd: HOME,
      env: profileEnv(record.configDir),
      strictEnv: true,
      iconPath: new v.ThemeIcon("account"),
    });
    this.loginTerminals.add(terminal);
    terminal.show();
    this.statuses.delete(record.id);
    this.changed.fire();
  }

  async rename(id: string): Promise<void> {
    const record = this.require(id);
    if (record.id === DEFAULT_PROFILE_ID) return;
    const label = await this.askLabel("Rename this account", record.label);
    if (!label) return;
    await this.store.rename(id, label);
    this.changed.fire();
  }

  async remove(id: string): Promise<boolean> {
    const record = this.require(id);
    if (record.id === DEFAULT_PROFILE_ID || !record.configDir) {
      void v.window.showInformationMessage("The Default account cannot be removed from Baton.");
      return false;
    }
    const email = this.statuses.get(id)?.identity?.email;
    const choice = await v.window.showWarningMessage(
      `Remove ${record.label}${email ? ` (${email})` : ""}?`,
      {
        modal: true,
        detail:
          "Baton signs this account out and deletes its profile folder. Conversations stay, because they are shared with your other accounts.",
      },
      "Remove",
    );
    if (choice !== "Remove") return false;
    try {
      const cli = await this.cli();
      await exec(cli.path, ["auth", "logout"], profileEnv(record.configDir));
    } catch {}
    removeProfileDir(record.configDir);
    await this.store.remove(id);
    this.statuses.delete(id);
    this.changed.fire();
    return true;
  }

  async openTerminal(id: string, cwd: string): Promise<void> {
    const record = this.require(id);
    this.prepare(record);
    const cli = await this.cli();
    const email = this.statuses.get(id)?.identity?.email;
    v.window
      .createTerminal({
        name: `Claude · ${record.label}${email ? ` · ${email}` : ""}`,
        shellPath: cli.path,
        cwd,
        env: profileEnv(record.configDir),
        strictEnv: true,
        iconPath: new v.ThemeIcon("comment-discussion"),
      })
      .show();
  }

  async pick(placeHolder: string): Promise<ProfileRecord | undefined> {
    await this.refresh();
    const items = this.views().map((p) => ({
      label: p.label,
      description: p.email ?? (p.state === "signedOut" ? "Not signed in" : p.message),
      detail: p.orgName || undefined,
      id: p.id,
    }));
    const picked = await v.window.showQuickPick(items, { placeHolder });
    return picked ? this.record(picked.id) : undefined;
  }

  private async load(): Promise<void> {
    const cli = await this.cli();
    const records = this.records();
    for (const record of records) {
      try {
        this.prepare(record);
      } catch {}
    }
    const results = await Promise.all(records.map((record) => readStatus(cli, record)));
    this.statuses.clear();
    for (const status of results) this.statuses.set(status.record.id, status);
    this.changed.fire();
  }

  private require(id: string): ProfileRecord {
    const record = this.record(id);
    if (!record) throw new Error("That account is no longer in Baton.");
    return record;
  }

  private async askLabel(prompt: string, value: string): Promise<string | undefined> {
    const label = await v.window.showInputBox({
      prompt,
      value,
      ignoreFocusOut: true,
      validateInput: (text) =>
        !text.trim()
          ? "Enter a name."
          : text.trim().length > LABEL_LIMIT
            ? `Use ${LABEL_LIMIT} characters or fewer.`
            : undefined,
    });
    return label?.trim() || undefined;
  }
}

import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import * as fs from "node:fs";
import { basename, sep } from "node:path";
import * as v from "vscode";
import { DEFAULT_PROFILE_ID, USAGE_LIMIT_PATTERN } from "../config";
import type { ClaudeCli } from "../cli/discover";
import { profileEnv } from "../cli/env";
import { sameIdentity } from "../profiles/identity";
import type { AccountService } from "../profiles/service";
import type { ProfileIdentity } from "../profiles/types";
import { buildArgs, type PermissionMode } from "../runner/args";
import { ClaudeProcess } from "../runner/claude-process";
import { historyPage } from "../sessions/history";
import { findSession, listSessions } from "../sessions/index";
import { isCrossAccount } from "../sessions/ownership";
import type { ConsentStore } from "./consent";
import { renderHtml } from "./html";
import { parseMessage } from "./parse-message";
import type { SessionView, ToHost, ToWebview } from "./protocol";

export interface PanelDeps {
  accounts: AccountService;
  consent: ConsentStore;
  extensionUri: v.Uri;
  cli: () => Promise<ClaudeCli>;
}

interface LiveProcess {
  process: ClaudeProcess;
  key: string;
  sessionId: string;
}

class Cancelled extends Error {}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class ChatPanel {
  private live: LiveProcess | undefined;
  private profileId: string;
  private busy = false;
  private disposed = false;
  private readonly subscriptions: v.Disposable[] = [];

  constructor(
    readonly panel: v.WebviewPanel,
    private readonly cwd: string,
    private readonly deps: PanelDeps,
  ) {
    this.profileId = deps.accounts.lastUsed() ?? DEFAULT_PROFILE_ID;
    panel.webview.html = renderHtml(panel.webview, deps.extensionUri);
    this.subscriptions.push(
      panel.webview.onDidReceiveMessage((raw: unknown) => {
        const message = parseMessage(raw);
        if (message) void this.handle(message);
      }),
      deps.accounts.onDidChange(() => {
        this.pickUsableProfile();
        this.postProfiles();
        this.postSessions();
      }),
    );
    panel.onDidDispose(() => this.dispose());
  }

  reveal(): void {
    this.panel.reveal();
  }

  showAccounts(): void {
    this.post({ kind: "showAccounts" });
  }

  onDidDispose(listener: () => void): void {
    this.panel.onDidDispose(listener);
  }

  private dispose(): void {
    this.disposed = true;
    this.live?.process.dispose();
    this.live = undefined;
    for (const s of this.subscriptions) s.dispose();
  }

  private post(message: ToWebview): void {
    if (!this.disposed) void this.panel.webview.postMessage(message);
  }

  private postProfiles(): void {
    this.post({ kind: "profiles", profiles: this.deps.accounts.views(), activeId: this.profileId });
  }

  private postSessions(): void {
    const sessions: SessionView[] = listSessions(this.cwd).map((s) => {
      const owner = s.owner && this.deps.accounts.findByAccount(s.owner.accountUuid, s.owner.organizationUuid);
      return {
        id: s.id,
        title: s.title,
        time: s.time,
        size: s.size,
        ownerProfileId: owner ? owner.record.id : undefined,
        ownerLabel: owner ? owner.record.label : s.owner ? "Another account" : undefined,
      };
    });
    this.post({ kind: "sessions", sessions });
  }

  private pickUsableProfile(): void {
    const signedIn = (id: string | undefined) =>
      Boolean(id && this.deps.accounts.status(id)?.state === "signedIn");
    if (signedIn(this.profileId)) return;
    const views = this.deps.accounts.views();
    if (views.some((p) => p.state === "checking")) return;
    const last = this.deps.accounts.lastUsed();
    const next = signedIn(last) ? last : views.find((p) => p.state === "signedIn")?.id;
    if (next) this.profileId = next;
  }

  private setBusy(busy: boolean): void {
    this.busy = busy;
    this.post({ kind: "busy", busy });
  }

  private async handle(message: ToHost): Promise<void> {
    if (message.type === "stop") return this.live?.process.stop();
    if (message.type === "decision") return this.live?.process.decide(message.token, message.allow);
    if (this.busy) return;
    this.setBusy(true);
    try {
      await this.dispatch(message);
    } catch (error) {
      if (!(error instanceof Cancelled)) {
        const text = errorMessage(error);
        this.post({
          kind: "error",
          message: text,
          limitReached: message.type === "send" && USAGE_LIMIT_PATTERN.test(text),
          turnFailed: message.type === "send",
        });
      }
    } finally {
      this.setBusy(false);
    }
  }

  private async dispatch(message: ToHost): Promise<void> {
    const accounts = this.deps.accounts;
    switch (message.type) {
      case "ready":
      case "refresh": {
        let cliVersion: string | undefined;
        try {
          cliVersion = (await this.deps.cli()).version;
        } finally {
          this.post({ kind: "init", folder: basename(this.cwd), cliVersion });
          this.postSessions();
          this.postProfiles();
        }
        await accounts.refresh();
        return;
      }
      case "history": {
        const page = historyPage(this.cwd, message.sessionId, message.before);
        this.post({ kind: "history", sessionId: message.sessionId, earlier: message.before !== undefined, ...page });
        return;
      }
      case "attach":
        return this.attach();
      case "selectProfile":
        if (!accounts.record(message.profileId)) throw new Error("That account is no longer in Relay.");
        this.profileId = message.profileId;
        this.postProfiles();
        return;
      case "addAccount": {
        const record = await accounts.add();
        if (record) {
          this.profileId = record.id;
          this.postProfiles();
        }
        return;
      }
      case "signIn":
        return accounts.signIn(message.profileId);
      case "renameProfile":
        await accounts.rename(message.profileId);
        this.postSessions();
        return;
      case "removeProfile":
        if (await accounts.remove(message.profileId)) {
          if (this.live?.key.startsWith(`${message.profileId}|`)) this.stopLive();
          if (this.profileId === message.profileId) this.profileId = DEFAULT_PROFILE_ID;
          this.pickUsableProfile();
          this.postProfiles();
        }
        return;
      case "openTerminal":
        return accounts.openTerminal(message.profileId, this.cwd);
      case "send":
        return this.send(message.sessionId, message.profileId, message.text, message.mode);
    }
  }

  private async attach(): Promise<void> {
    const picked = await v.window.showOpenDialog({
      defaultUri: v.Uri.file(this.cwd),
      canSelectMany: false,
      canSelectFolders: false,
      openLabel: "Reference file",
    });
    if (!picked?.length) return;
    const root = fs.realpathSync(this.cwd);
    const file = fs.realpathSync(picked[0].fsPath);
    if (!file.startsWith(root + sep)) throw new Error("Choose a file inside this project.");
    this.post({ kind: "file", path: file.slice(root.length + 1) });
  }

  private stopLive(): void {
    this.live?.process.dispose();
    this.live = undefined;
  }

  private async send(requestedId: string, profileId: string, text: string, mode: PermissionMode): Promise<void> {
    const accounts = this.deps.accounts;
    const record = accounts.record(profileId);
    if (!record) throw new Error("That account is no longer in Relay.");
    this.profileId = profileId;
    const known = accounts.status(profileId);
    if (known?.state !== "signedIn" || !known.identity)
      throw new Error(`Sign in to ${record.label} before sending.`);

    const sessionId = requestedId || randomUUID();
    const key = [profileId, sessionId, mode].join("|");
    const reuse = this.live && this.live.key === key && this.live.process.alive;
    let crossAccount = false;

    if (!reuse) {
      this.stopLive();
      const session = requestedId ? findSession(this.cwd, requestedId) : undefined;
      if (requestedId && !session) throw new Error("This conversation is not available in this project.");
      const fresh = await accounts.verify(profileId);
      if (fresh.state !== "signedIn" || !fresh.identity || !sameIdentity(fresh.identity, known.identity))
        throw new Error(`The sign-in for ${record.label} changed. Check the account and send again.`);
      const identity: ProfileIdentity = fresh.identity;
      crossAccount = Boolean(session) && isCrossAccount(session?.owner, identity);
      if (crossAccount && session && !this.deps.consent.has(identity, this.cwd, sessionId)) {
        if (!(await this.deps.consent.ask(identity, session.title))) {
          this.post({ kind: "notice", text: "Not sent. The conversation stays with its original account." });
          throw new Cancelled();
        }
      }
      if (this.disposed) throw new Cancelled();
      accounts.prepare(record);
      const cli = await this.deps.cli();
      const child = spawn(
        cli.path,
        buildArgs({ sessionId, resume: Boolean(session), mode, allowAccountSwitch: crossAccount }),
        { cwd: this.cwd, env: profileEnv(record.configDir) },
      );
      const process = new ClaudeProcess(child, mode, (event) => this.post(event));
      const live: LiveProcess = { process, key, sessionId };
      process.onExit(() => {
        if (this.live === live) this.live = undefined;
      });
      this.live = live;
    }

    const live = this.live;
    if (!live) throw new Error("Claude did not start.");
    this.post({ kind: "turnStart", prompt: text, profileLabel: record.label, switched: crossAccount });
    const result = await live.process.send(text);
    if (result.is_error) throw new Error(result.result || "Claude could not finish this request.");
    if (result.session_id && result.session_id !== sessionId) {
      this.stopLive();
      throw new Error("Claude answered in a different conversation. Refresh before continuing.");
    }
    const identity = accounts.status(profileId)?.identity;
    if (crossAccount && identity) await this.deps.consent.remember(identity, this.cwd, sessionId);
    await accounts.rememberLastUsed(profileId);
    this.post({ kind: "turnEnd", sessionId, reply: result.result ?? "", durationMs: result.duration_ms });
    this.postSessions();
  }
}

import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import * as fs from "node:fs";
import { basename, extname, join } from "node:path";
import * as v from "vscode";
import { DEFAULT_CONFIG_DIR, DEFAULT_PROFILE_ID, LIMITS, PRODUCT, USAGE_LIMIT_PATTERN } from "../config";
import type { ClaudeCli } from "../cli/discover";
import { profileEnv } from "../cli/env";
import { sameIdentity } from "../profiles/identity";
import type { AccountService } from "../profiles/service";
import type { ProfileIdentity, ProfileRecord } from "../profiles/types";
import { buildArgs } from "../runner/args";
import { type Capabilities, loadCapabilities } from "../runner/capabilities";
import { ClaudeProcess } from "../runner/claude-process";
import { historyPage } from "../sessions/history";
import { findSession, listSessions } from "../sessions/index";
import { isCrossAccount } from "../sessions/ownership";
import type { ConsentStore } from "./consent";
import { FileSearch } from "./file-search";
import { renderHtml } from "./html";
import { IMAGE_TYPES } from "./image";
import type { ModelStore } from "./model-store";
import { parseMessage } from "./parse-message";
import type { FeedItem, SendRequest, SessionView, ToHost, ToWebview } from "./protocol";
import { projectPath, type Reference } from "./reference";
import type { ChatSurface } from "./surface";

export interface ChatStart {
  sessionId?: string;
  profileId?: string;
}

export interface ChatPeers {
  claim(chat: ChatPanel, sessionId: string): void;
  sessionsChanged(from: ChatPanel): void;
  activated(chat: ChatPanel): void;
  openTab(from: ChatPanel, start: ChatStart): void;
  openFile(from: ChatPanel, path: string, line?: number): Promise<void>;
}

export interface ChatDeps {
  accounts: AccountService;
  consent: ConsentStore;
  models: ModelStore;
  extensionUri: v.Uri;
  cli: () => Promise<ClaudeCli>;
  peers: ChatPeers;
}

interface LiveProcess {
  process: ClaudeProcess;
  key: string;
  profileId: string;
  sessionId: string;
}

class Cancelled extends Error {}

const capabilities = new Map<string, Promise<Capabilities>>();

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class ChatPanel {
  private live: LiveProcess | undefined;
  private profileId: string;
  private busy = false;
  private disposed = false;
  private ready = false;
  private hasFocus = false;
  private openId: string;
  private running: string | undefined;
  private described = "";
  private readonly files: FileSearch;
  private readonly label: string | undefined;
  private readonly waiting: ToWebview[] = [];
  private readonly subscriptions: v.Disposable[] = [];

  constructor(
    readonly surface: ChatSurface,
    readonly cwd: string,
    private readonly deps: ChatDeps,
    start: ChatStart & { label?: string },
  ) {
    this.profileId = start.profileId ?? deps.accounts.lastUsed() ?? DEFAULT_PROFILE_ID;
    this.openId = start.sessionId ?? "";
    this.label = start.label;
    this.files = new FileSearch(cwd);
    this.subscriptions.push(
      surface.webview.onDidReceiveMessage((raw: unknown) => {
        const message = parseMessage(raw);
        if (message) void this.handle(message);
      }),
      deps.accounts.onDidChange(() => {
        if (this.live && !deps.accounts.record(this.live.profileId)) this.stopLive();
        if (!deps.accounts.record(this.profileId)) this.profileId = DEFAULT_PROFILE_ID;
        this.pickUsableProfile();
        this.postProfiles();
        this.postSessions();
      }),
      surface.onDidDispose(() => this.dispose()),
    );
    surface.webview.html = renderHtml(surface.webview, deps.extensionUri);
    surface.setTitle(this.title(undefined));
  }

  get sessionId(): string {
    return this.openId;
  }

  get focused(): boolean {
    return this.hasFocus && this.surface.active;
  }

  isRunning(sessionId: string): boolean {
    return this.running === sessionId;
  }

  release(sessionId: string): void {
    if (this.live?.sessionId === sessionId) this.stopLive();
    if (this.openId === sessionId)
      this.post({ kind: "notice", text: `Continued in another ${PRODUCT} chat. Open it again here to see the new messages.` });
  }

  reveal(): void {
    this.surface.reveal();
  }

  focus(): void {
    this.reveal();
    this.postWhenReady({ kind: "focus" });
  }

  addReferences(references: Reference[]): void {
    this.postWhenReady({ kind: "references", references });
  }

  showAccounts(): void {
    this.postWhenReady({ kind: "showAccounts" });
  }

  private title(session: { title: string } | undefined): string {
    const title = session?.title ?? PRODUCT;
    const short = title.length > LIMITS.tabTitle ? `${title.slice(0, LIMITS.tabTitle - 1).trimEnd()}…` : title;
    return this.label ? `${short} · ${this.label}` : short;
  }

  private postWhenReady(message: ToWebview): void {
    if (this.ready) this.post(message);
    else this.waiting.push(message);
  }

  private dispose(): void {
    this.disposed = true;
    this.live?.process.dispose();
    this.live = undefined;
    for (const s of this.subscriptions) s.dispose();
  }

  private post(message: ToWebview): void {
    if (!this.disposed) void this.surface.webview.postMessage(message);
  }

  private postProfiles(): void {
    this.post({ kind: "profiles", profiles: this.deps.accounts.views(), activeId: this.profileId });
    void this.describeModels();
  }

  private async describeModels(): Promise<void> {
    const profileId = this.profileId;
    const record = this.deps.accounts.record(profileId);
    if (!this.ready || !record || this.described === profileId) return;
    if (this.deps.accounts.status(profileId)?.state !== "signedIn") return;
    this.described = profileId;
    const key = `${profileId}|${this.cwd}`;
    try {
      let known = capabilities.get(key);
      if (!known) {
        this.deps.accounts.prepare(record);
        known = this.deps.cli().then((cli) => loadCapabilities(cli.path, this.cwd, profileEnv(record.configDir)));
        capabilities.set(key, known);
      }
      const found = await known;
      if (this.profileId === profileId) this.post({ kind: "capabilities", profileId, ...found });
    } catch {
      capabilities.delete(key);
      if (this.described === profileId) this.described = "";
    }
  }

  postSessions(): void {
    if (this.disposed) return;
    const summaries = listSessions(this.cwd);
    this.surface.setTitle(this.title(summaries.find((s) => s.id === this.openId)));
    const sessions: SessionView[] = summaries.map((s) => {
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
    if (message.type === "decision") return this.live?.process.decide(message.token, message.allow, message);
    if (message.type === "searchFiles") {
      const files = await this.files.search(message.query).catch(() => []);
      this.post({ kind: "files", query: message.query, files });
      return;
    }
    if (message.type === "focus") {
      this.hasFocus = message.focused;
      if (message.focused) this.deps.peers.activated(this);
      return;
    }
    if (message.type === "openFile") return this.deps.peers.openFile(this, message.path, message.line);
    if (message.type === "openTab")
      return this.deps.peers.openTab(this, { sessionId: message.sessionId, profileId: this.profileId });
    if (this.busy) return;
    if (message.type === "session") {
      this.openId = message.sessionId;
      this.surface.setTitle(this.title(message.sessionId ? findSession(this.cwd, message.sessionId) : undefined));
      return;
    }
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
        this.start(message.sessionId, message.profileId);
        await this.describeCli();
        await accounts.refresh();
        return;
      case "refresh":
        capabilities.delete(`${this.profileId}|${this.cwd}`);
        this.described = "";
        this.postSessions();
        this.postProfiles();
        await this.describeCli();
        await accounts.refresh();
        return;
      case "history": {
        this.postHistory(message.sessionId, message.before);
        return;
      }
      case "attach":
        return this.attach();
      case "selectProfile":
        if (!accounts.record(message.profileId)) throw new Error("That account is no longer in Baton.");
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
          this.pickUsableProfile();
          this.postProfiles();
        }
        return;
      case "openTerminal":
        return accounts.openTerminal(message.profileId, this.cwd);
      case "send":
        return this.send(message);
    }
  }

  private start(savedSession: string | undefined, savedProfile: string | undefined): void {
    if (savedSession !== undefined) this.openId = savedSession;
    if (savedProfile && this.deps.accounts.record(savedProfile)) this.profileId = savedProfile;
    if (this.openId && !findSession(this.cwd, this.openId)) this.openId = "";
    this.ready = true;
    this.post({ kind: "init", folder: basename(this.cwd), root: this.cwd, sessionId: this.openId, selection: this.deps.models.last() });
    this.postSessions();
    this.postProfiles();
    if (this.openId) this.postHistory(this.openId);
    for (const message of this.waiting.splice(0)) this.post(message);
  }

  private postHistory(sessionId: string, before?: number): void {
    const { items, cursor } = historyPage(this.cwd, sessionId, before);
    const named = items.map((item): FeedItem => {
      if (item.kind !== "owner") return item;
      const owner = this.deps.accounts.findByAccount(item.owner.accountUuid, item.owner.organizationUuid);
      return { kind: "note", text: `Continued as ${owner?.record.label ?? "another account"}` };
    });
    this.post({ kind: "history", sessionId, earlier: before !== undefined, items: named, cursor });
  }

  private async describeCli(): Promise<void> {
    const cliVersion = (await this.deps.cli()).version;
    this.post({ kind: "cli", version: cliVersion });
  }

  private async attach(): Promise<void> {
    const picked = await v.window.showOpenDialog({
      defaultUri: v.Uri.file(this.cwd),
      canSelectMany: true,
      canSelectFolders: false,
      openLabel: "Attach",
    });
    if (!picked?.length) return;
    const imageType = (uri: v.Uri) => IMAGE_TYPES[extname(uri.fsPath).slice(1).toLowerCase()];
    const images = picked.filter(imageType).map((uri) => {
      if (fs.statSync(uri.fsPath).size > LIMITS.imageFileBytes)
        throw new Error(`${basename(uri.fsPath)} is too large to attach.`);
      return { mediaType: imageType(uri), data: fs.readFileSync(uri.fsPath, "base64") };
    });
    if (images.length) this.post({ kind: "images", images });
    const root = fs.realpathSync(this.cwd);
    const references = picked
      .filter((uri) => !imageType(uri))
      .map((uri) => ({ path: projectPath(root, fs.realpathSync(uri.fsPath)) }));
    if (references.length) this.post({ kind: "references", references });
  }

  private stopLive(): void {
    this.live?.process.dispose();
    this.live = undefined;
  }

  private async send(request: SendRequest): Promise<void> {
    const { sessionId: requestedId, profileId } = request;
    const accounts = this.deps.accounts;
    const record = accounts.record(profileId);
    if (!record) throw new Error("That account is no longer in Baton.");
    this.profileId = profileId;
    const known = accounts.status(profileId);
    if (known?.state !== "signedIn" || !known.identity)
      throw new Error(`Sign in to ${record.label} before sending.`);

    const sessionId = requestedId || randomUUID();
    this.deps.peers.claim(this, sessionId);
    this.running = sessionId;
    try {
      await this.runTurn(record, known.identity, sessionId, request);
    } finally {
      this.running = undefined;
    }
  }

  private async runTurn(
    record: ProfileRecord,
    knownIdentity: ProfileIdentity,
    sessionId: string,
    request: SendRequest,
  ): Promise<void> {
    const { text, images, mode, model, effort } = request;
    const saved = Boolean(request.sessionId);
    const accounts = this.deps.accounts;
    const profileId = record.id;
    const key = [profileId, sessionId, mode, model, effort].join("|");
    const reuse = this.live && this.live.key === key && this.live.process.alive && !this.live.process.leftPlanMode;
    let crossAccount = false;

    if (!reuse) {
      this.stopLive();
      const session = saved ? findSession(this.cwd, sessionId) : undefined;
      if (saved && !session) throw new Error("This conversation is not available in this project.");
      const fresh = await accounts.verify(profileId);
      if (fresh.state !== "signedIn" || !fresh.identity || !sameIdentity(fresh.identity, knownIdentity))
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
        buildArgs({ sessionId, resume: Boolean(session), mode, allowAccountSwitch: crossAccount, model, effort }),
        { cwd: this.cwd, env: profileEnv(record.configDir) },
      );
      const plansDir = join(record.configDir ?? DEFAULT_CONFIG_DIR, "plans");
      const process = new ClaudeProcess(child, mode, (event) => this.post(event), plansDir);
      const live: LiveProcess = { process, key, profileId, sessionId };
      process.onExit(() => {
        if (this.live === live) this.live = undefined;
      });
      this.live = live;
    }

    const live = this.live;
    if (!live) throw new Error("Claude did not start.");
    this.post({ kind: "turnStart", prompt: text, profileLabel: record.label, switched: crossAccount });
    const result = await live.process.send(text, images);
    if (result.is_error) throw new Error(result.result || "Claude could not finish this request.");
    if (result.session_id && result.session_id !== sessionId) {
      this.stopLive();
      throw new Error("Claude answered in a different conversation. Refresh before continuing.");
    }
    const identity = accounts.status(profileId)?.identity;
    if (crossAccount && identity) await this.deps.consent.remember(identity, this.cwd, sessionId);
    await accounts.rememberLastUsed(profileId);
    await this.deps.models.remember(request);
    this.post({ kind: "turnEnd", sessionId, reply: result.result ?? "", durationMs: result.duration_ms });
    this.openId = sessionId;
    this.postSessions();
    this.deps.peers.sessionsChanged(this);
  }
}

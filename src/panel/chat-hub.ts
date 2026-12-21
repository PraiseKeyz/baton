import { basename, resolve } from "node:path";
import * as v from "vscode";
import {
  LIMITS,
  LOCATION_SIDEBAR,
  PRODUCT,
  SETTING_LOCATION,
  SETTING_LOCK_GROUP,
  SETTINGS_SECTION,
  VIEWS,
  WEBVIEW_TYPE,
} from "../config";
import { type ChatDeps, ChatPanel, type ChatPeers, type ChatStart } from "./chat-panel";
import { MEDIA_FOLDER, VENDOR_FOLDER } from "./html";
import { projectPath, type Reference, selectedLines } from "./reference";
import { type ChatSurface, sidebarSurface, tabSurface } from "./surface";

function localFolders(): v.WorkspaceFolder[] {
  return (v.workspace.workspaceFolders ?? []).filter((f) => f.uri.scheme === "file");
}

export function requireFolders(): v.WorkspaceFolder[] {
  const folders = localFolders();
  if (!folders.length || !v.workspace.isTrusted)
    throw new Error(`Open a trusted local project folder to use ${PRODUCT}.`);
  return folders;
}

export async function pickFolder(): Promise<string | undefined> {
  const folders = requireFolders();
  if (folders.length === 1) return folders[0].uri.fsPath;
  const picked = await v.window.showWorkspaceFolderPick({ placeHolder: "Choose a project" });
  return picked?.uri.scheme === "file" ? picked.uri.fsPath : undefined;
}

function opensInSidebar(): boolean {
  return v.workspace.getConfiguration(SETTINGS_SECTION).get<string>(SETTING_LOCATION) === LOCATION_SIDEBAR;
}

function locksGroup(): boolean {
  return v.workspace.getConfiguration(SETTINGS_SECTION).get<boolean>(SETTING_LOCK_GROUP, true);
}

function isChatTab(tab: v.Tab): boolean {
  return tab.input instanceof v.TabInputWebview && tab.input.viewType.endsWith(WEBVIEW_TYPE);
}

function savedRoot(state: unknown): string | undefined {
  if (!state || typeof state !== "object") return undefined;
  const root = (state as { root?: unknown }).root;
  return localFolders().find((f) => f.uri.fsPath === root)?.uri.fsPath;
}

export class ChatHub implements ChatPeers, v.WebviewPanelSerializer, v.WebviewViewProvider, v.Disposable {
  private readonly chats = new Set<ChatPanel>();
  private recent: ChatPanel[] = [];
  private lastEditor: v.TextEditor | undefined;
  private readonly viewResolved = new v.EventEmitter<void>();
  private readonly subscriptions: v.Disposable[] = [];

  constructor(
    private readonly deps: Omit<ChatDeps, "peers">,
    private readonly sidebarView: string,
  ) {
    const remember = (editor: v.TextEditor | undefined) => {
      if (editor?.document.uri.scheme === "file" || editor?.document.isUntitled) this.lastEditor = editor;
    };
    remember(v.window.activeTextEditor);
    this.subscriptions.push(
      this.viewResolved,
      v.window.onDidChangeActiveTextEditor(remember),
      v.window.registerWebviewPanelSerializer(WEBVIEW_TYPE, this),
      ...Object.values(VIEWS).map((id) =>
        v.window.registerWebviewViewProvider(id, this, { webviewOptions: { retainContextWhenHidden: true } }),
      ),
    );
  }

  dispose(): void {
    for (const s of this.subscriptions) s.dispose();
  }

  claim(chat: ChatPanel, sessionId: string): void {
    const others = [...this.chats].filter((c) => c !== chat);
    if (others.some((c) => c.isRunning(sessionId)))
      throw new Error(`This conversation is running in another ${PRODUCT} chat. Wait for it to finish, then send again.`);
    for (const other of others) other.release(sessionId);
  }

  sessionsChanged(from: ChatPanel): void {
    for (const chat of this.chats) if (chat !== from && chat.cwd === from.cwd) chat.postSessions();
  }

  activated(chat: ChatPanel): void {
    this.recent = [chat, ...this.recent.filter((c) => c !== chat)];
  }

  openTab(from: ChatPanel, start: ChatStart): void {
    const open = start.sessionId && [...this.chats].find((c) => c !== from && c.sessionId === start.sessionId);
    if (open) open.reveal();
    else this.createTab(from.cwd, start);
  }

  async openFile(from: ChatPanel, path: string, line?: number): Promise<void> {
    const uri = v.Uri.file(resolve(from.cwd, path));
    const group = v.window.tabGroups.all.find((g) => !g.tabs.length || !g.tabs.every(isChatTab));
    const at = new v.Position((line ?? 1) - 1, 0);
    try {
      await v.window.showTextDocument(uri, {
        viewColumn: group?.viewColumn ?? v.ViewColumn.Beside,
        selection: line ? new v.Range(at, at) : undefined,
      });
    } catch {
      void v.window.showWarningMessage(`Could not open ${basename(path)}. It may have been moved or deleted.`);
    }
  }

  async open(): Promise<ChatPanel | undefined> {
    requireFolders();
    if (opensInSidebar()) return this.dock();
    const existing = this.recent.find((c) => c.surface.kind === "tab");
    if (existing) {
      existing.reveal();
      return existing;
    }
    return this.newChat();
  }

  async newChat(): Promise<ChatPanel | undefined> {
    const cwd = await pickFolder();
    return cwd ? this.createTab(cwd) : undefined;
  }

  async dock(): Promise<ChatPanel | undefined> {
    requireFolders();
    await v.commands.executeCommand(`${this.sidebarView}.focus`);
    const chat = this.docked() ?? (await this.nextDocked());
    if (chat) {
      this.activated(chat);
      chat.focus();
    }
    return chat;
  }

  private docked(): ChatPanel | undefined {
    return [...this.chats].find((c) => c.surface.kind === "sidebar");
  }

  private nextDocked(): Promise<ChatPanel | undefined> {
    return new Promise((done) => {
      const finish = () => {
        clearTimeout(timer);
        listener.dispose();
        done(this.docked());
      };
      const listener = this.viewResolved.event(finish);
      const timer = setTimeout(finish, LIMITS.viewWaitMs);
    });
  }

  async toggleFocus(): Promise<void> {
    const focused = [...this.chats].some((c) => c.focused);
    const editor = this.lastEditor;
    if (!focused) {
      (this.recent[0] ?? (await this.open()))?.focus();
    } else if (editor && !editor.document.isClosed) {
      await v.window.showTextDocument(editor.document, { viewColumn: editor.viewColumn, preserveFocus: false });
    } else {
      await v.commands.executeCommand("workbench.action.focusPreviousGroup");
    }
  }

  async addSelection(): Promise<void> {
    const editor = v.window.activeTextEditor;
    if (editor?.document.uri.scheme !== "file") throw new Error("Open a project file first.");
    const { document, selection } = editor;
    const reference: Partial<Reference> = {};
    if (!selection.isEmpty) {
      reference.lines = selectedLines({
        startLine: selection.start.line,
        endLine: selection.end.line,
        endCharacter: selection.end.character,
      });
      if (document.isDirty) reference.snippet = document.getText(selection).slice(0, LIMITS.snippet);
    }
    await this.addReferences([{ uri: document.uri, ...reference }]);
    if (document.isDirty && selection.isEmpty)
      void v.window.showWarningMessage("Save this file so Claude sees your latest changes.");
  }

  async addFiles(uris: v.Uri[]): Promise<void> {
    if (!uris.length) return this.addSelection();
    const references = await Promise.all(
      uris.map(async (uri) => {
        if (uri.scheme !== "file") throw new Error("Choose a file inside this project.");
        return { uri, folder: Boolean((await v.workspace.fs.stat(uri)).type & v.FileType.Directory) };
      }),
    );
    await this.addReferences(references);
  }

  async deserializeWebviewPanel(panel: v.WebviewPanel, state: unknown): Promise<void> {
    const cwd = savedRoot(state) ?? localFolders()[0]?.uri.fsPath;
    if (!cwd) {
      panel.dispose();
      return;
    }
    this.attachTab(panel, cwd);
  }

  resolveWebviewView(view: v.WebviewView, context: v.WebviewViewResolveContext): void {
    const cwd = savedRoot(context.state) ?? localFolders()[0]?.uri.fsPath;
    if (!cwd) {
      view.webview.html = `<p>Open a project folder to use ${PRODUCT}.</p>`;
      return;
    }
    view.webview.options = this.webviewOptions();
    this.register(sidebarSurface(view), cwd);
    this.viewResolved.fire();
  }

  private async addReferences(items: (Omit<Reference, "path"> & { uri: v.Uri })[]): Promise<void> {
    const cwd = v.workspace.getWorkspaceFolder(items[0].uri)?.uri.fsPath;
    if (!cwd) throw new Error("Choose a file inside this project.");
    const references = items.map(({ uri, ...rest }) => ({ ...rest, path: projectPath(cwd, uri.fsPath) }));
    let chat = this.recent.find((c) => c.cwd === cwd);
    if (!chat && opensInSidebar()) {
      const sidebar = await this.dock();
      if (sidebar?.cwd === cwd) chat = sidebar;
    }
    chat ??= this.createTab(cwd);
    chat.reveal();
    chat.addReferences(references);
  }

  private webviewOptions(): v.WebviewOptions {
    const root = this.deps.extensionUri;
    return {
      enableScripts: true,
      localResourceRoots: [v.Uri.joinPath(root, MEDIA_FOLDER), v.Uri.joinPath(root, VENDOR_FOLDER)],
    };
  }

  private createTab(cwd: string, start: ChatStart = {}): ChatPanel {
    const column = this.recent.find((c) => c.surface.kind === "tab")?.surface.column;
    const beside = column === undefined && v.window.tabGroups.activeTabGroup.tabs.length > 0;
    const panel = v.window.createWebviewPanel(
      WEBVIEW_TYPE,
      PRODUCT,
      column ?? (beside ? v.ViewColumn.Beside : v.ViewColumn.Active),
      { ...this.webviewOptions(), retainContextWhenHidden: true },
    );
    const chat = this.attachTab(panel, cwd, start);
    if (beside && locksGroup()) void this.lockGroup(panel);
    return chat;
  }

  private attachTab(panel: v.WebviewPanel, cwd: string, start: ChatStart = {}): ChatPanel {
    panel.webview.options = this.webviewOptions();
    panel.iconPath = v.Uri.joinPath(this.deps.extensionUri, MEDIA_FOLDER, "icon.svg");
    const chat = this.register(tabSurface(panel), cwd, start);
    panel.onDidChangeViewState(() => {
      if (panel.active) this.activated(chat);
    });
    return chat;
  }

  private register(surface: ChatSurface, cwd: string, start: ChatStart = {}): ChatPanel {
    const label = localFolders().length > 1 ? basename(cwd) : undefined;
    const chat = new ChatPanel(surface, cwd, { ...this.deps, peers: this }, { ...start, label });
    this.chats.add(chat);
    this.activated(chat);
    surface.onDidDispose(() => {
      this.chats.delete(chat);
      this.recent = this.recent.filter((c) => c !== chat);
    });
    return chat;
  }

  private async lockGroup(panel: v.WebviewPanel): Promise<void> {
    const alone = () => {
      const { tabs } = v.window.tabGroups.activeTabGroup;
      return panel.active && tabs.length > 0 && tabs.every(isChatTab);
    };
    if (!alone()) {
      const settled = await new Promise<boolean>((done) => {
        const finish = (result: boolean) => {
          clearTimeout(timer);
          for (const s of watchers) s.dispose();
          done(result);
        };
        const check = () => {
          if (alone()) finish(true);
        };
        const timer = setTimeout(() => finish(false), LIMITS.lockWaitMs);
        const watchers = [
          v.window.tabGroups.onDidChangeTabs(check),
          v.window.tabGroups.onDidChangeTabGroups(check),
          panel.onDidChangeViewState(check),
          panel.onDidDispose(() => finish(false)),
        ];
      });
      if (!settled) return;
    }
    await v.commands.executeCommand("workbench.action.lockEditorGroup");
  }
}

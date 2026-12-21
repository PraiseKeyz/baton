import { basename } from "node:path";
import * as v from "vscode";
import { findCli, resetCli } from "./cli/discover";
import { COMMANDS, SETTING_CLI_PATH, SETTINGS_SECTION, WEBVIEW_TYPE } from "./config";
import { ChatPanel } from "./panel/chat-panel";
import { ConsentStore } from "./panel/consent";
import { MEDIA_FOLDER, VENDOR_FOLDER } from "./panel/html";
import { AccountService } from "./profiles/service";
import { ProfileStore } from "./profiles/store";

const PRODUCT = "Relay";

function configuredCli(): string | undefined {
  const value = v.workspace.getConfiguration(SETTINGS_SECTION).get<string>(SETTING_CLI_PATH, "").trim();
  return value || undefined;
}

async function pickFolder(): Promise<string | undefined> {
  const folders = v.workspace.workspaceFolders;
  if (!folders?.length || v.env.remoteName || !v.workspace.isTrusted) {
    void v.window.showErrorMessage(`Open a trusted local project folder to use ${PRODUCT}.`);
    return undefined;
  }
  const folder = folders.length === 1 ? folders[0] : await v.window.showWorkspaceFolderPick();
  return folder?.uri.fsPath;
}

export function activate(ctx: v.ExtensionContext): void {
  const cli = () => findCli(configuredCli());
  const accounts = new AccountService(new ProfileStore(ctx.globalState), cli);
  const consent = new ConsentStore(ctx.workspaceState);
  const panels = new Map<string, ChatPanel>();

  const bar = v.window.createStatusBarItem(v.StatusBarAlignment.Left, 20);
  bar.text = `$(comment-discussion) ${PRODUCT}`;
  bar.tooltip = `Open ${PRODUCT} chat`;
  bar.command = COMMANDS.open;
  bar.show();

  const open = async (): Promise<ChatPanel | undefined> => {
    const cwd = await pickFolder();
    if (!cwd) return undefined;
    const existing = panels.get(cwd);
    if (existing) {
      existing.reveal();
      return existing;
    }
    const webview = v.window.createWebviewPanel(WEBVIEW_TYPE, `${PRODUCT} · ${basename(cwd)}`, v.ViewColumn.Active, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [v.Uri.joinPath(ctx.extensionUri, MEDIA_FOLDER), v.Uri.joinPath(ctx.extensionUri, VENDOR_FOLDER)],
    });
    webview.iconPath = v.Uri.joinPath(ctx.extensionUri, MEDIA_FOLDER, "icon.svg");
    const panel = new ChatPanel(webview, cwd, { accounts, consent, extensionUri: ctx.extensionUri, cli });
    panels.set(cwd, panel);
    panel.onDidDispose(() => panels.delete(cwd));
    return panel;
  };

  const terminal = async () => {
    const cwd = await pickFolder();
    if (!cwd) return;
    const record = await accounts.pick("Open Claude in a terminal as…");
    if (record) await accounts.openTerminal(record.id, cwd);
  };

  const report = (task: () => Promise<unknown>) => async () => {
    try {
      await task();
    } catch (error) {
      void v.window.showErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  ctx.subscriptions.push(
    bar,
    accounts,
    v.commands.registerCommand(COMMANDS.open, report(open)),
    v.commands.registerCommand(COMMANDS.terminal, report(terminal)),
    v.commands.registerCommand(
      COMMANDS.addAccount,
      report(() => accounts.add()),
    ),
    v.commands.registerCommand(
      COMMANDS.manageAccounts,
      report(async () => (await open())?.showAccounts()),
    ),
    v.workspace.onDidChangeConfiguration((event) => {
      if (!event.affectsConfiguration(`${SETTINGS_SECTION}.${SETTING_CLI_PATH}`)) return;
      resetCli();
      void accounts.refresh();
    }),
  );
}

export function deactivate(): void {}

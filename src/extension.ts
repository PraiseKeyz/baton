import * as v from "vscode";
import { findCli, resetCli } from "./cli/discover";
import { compareVersions, parseVersion } from "./cli/version";
import {
  COMMANDS,
  CONTEXT_NO_SECONDARY,
  PRODUCT,
  SECONDARY_SIDEBAR_VERSION,
  SETTING_CLI_PATH,
  SETTINGS_SECTION,
  VIEWS,
} from "./config";
import { ChatHub, pickFolder } from "./panel/chat-hub";
import { ConsentStore } from "./panel/consent";
import { ModelStore } from "./panel/model-store";
import { AccountService } from "./profiles/service";
import { ProfileStore } from "./profiles/store";

function configuredCli(): string | undefined {
  const value = v.workspace.getConfiguration(SETTINGS_SECTION).get<string>(SETTING_CLI_PATH, "").trim();
  return value || undefined;
}

function hasSecondarySidebar(): boolean {
  return compareVersions(parseVersion(v.version) ?? "0", SECONDARY_SIDEBAR_VERSION) >= 0;
}

export function activate(ctx: v.ExtensionContext): void {
  const cli = () => findCli(configuredCli());
  const accounts = new AccountService(new ProfileStore(ctx.globalState), cli);
  const consent = new ConsentStore(ctx.workspaceState);
  const secondary = hasSecondarySidebar();
  void v.commands.executeCommand("setContext", CONTEXT_NO_SECONDARY, !secondary);
  const hub = new ChatHub(
    { accounts, consent, models: new ModelStore(ctx.globalState), extensionUri: ctx.extensionUri, cli },
    secondary ? VIEWS.secondary : VIEWS.primary,
  );

  const bar = v.window.createStatusBarItem(v.StatusBarAlignment.Left, 20);
  bar.text = `$(comment-discussion) ${PRODUCT}`;
  bar.tooltip = `Open ${PRODUCT} chat`;
  bar.command = COMMANDS.open;
  bar.show();

  const terminal = async () => {
    const cwd = await pickFolder();
    if (!cwd) return;
    const record = await accounts.pick("Open Claude in a terminal as…");
    if (record) await accounts.openTerminal(record.id, cwd);
  };

  const report = <A extends unknown[]>(task: (...args: A) => Promise<unknown>) => async (...args: A) => {
    try {
      await task(...args);
    } catch (error) {
      void v.window.showErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  ctx.subscriptions.push(
    bar,
    accounts,
    hub,
    v.commands.registerCommand(COMMANDS.open, report(() => hub.open())),
    v.commands.registerCommand(COMMANDS.newChat, report(() => hub.newChat())),
    v.commands.registerCommand(COMMANDS.dock, report(() => hub.dock())),
    v.commands.registerCommand(COMMANDS.toggleFocus, report(() => hub.toggleFocus())),
    v.commands.registerCommand(COMMANDS.addSelection, report(() => hub.addSelection())),
    v.commands.registerCommand(
      COMMANDS.addFile,
      report((uri?: v.Uri, selected?: v.Uri[]) => hub.addFiles(Array.isArray(selected) && selected.length ? selected : uri ? [uri] : [])),
    ),
    v.commands.registerCommand(COMMANDS.terminal, report(terminal)),
    v.commands.registerCommand(
      COMMANDS.addAccount,
      report(() => accounts.add()),
    ),
    v.commands.registerCommand(
      COMMANDS.manageAccounts,
      report(async () => (await hub.open())?.showAccounts()),
    ),
    v.workspace.onDidChangeConfiguration((event) => {
      if (!event.affectsConfiguration(`${SETTINGS_SECTION}.${SETTING_CLI_PATH}`)) return;
      resetCli();
      void accounts.refresh();
    }),
  );
}

export function deactivate(): void {}

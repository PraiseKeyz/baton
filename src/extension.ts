import { args, stream } from "./stream";
export { args } from "./stream";
import * as v from "vscode";
import * as fs from "node:fs";
import { join, basename } from "node:path";
import { homedir } from "node:os";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID, createHash } from "node:crypto";
const run = promisify(execFile);
const home = homedir();
const env = { ...process.env };
for (const k of Object.keys(env))
  if (/^(ANTHROPIC_|CLAUDE_|CLAUDECODE)/.test(k)) delete env[k];
env.PATH = "/opt/homebrew/bin:/usr/local/bin:" + env.PATH;
export async function engine() {
  const root = join(home, ".vscode/extensions");
  const bins = fs
    .readdirSync(root)
    .filter((n) => /^anthropic\.claude-code-[\d.]+-darwin-(arm64|x64)$/.test(n))
    .sort((a, b) => b.localeCompare(a, "en", { numeric: true }))
    .map((n) => join(root, n, "resources/native-binary/claude"));
  for (const b of [
    ...bins,
    "/opt/homebrew/bin/claude",
    join(home, ".local/bin/claude"),
  ]) {
    try {
      if (
        (await run(b, ["--help"], { cwd: home, env })).stdout.includes(
          "--allow-account-switch",
        )
      )
        return b;
    } catch {}
  }
  throw Error("No compatible Claude CLI found. Update Claude Code.");
}
export async function identity(bin: string) {
  const s = JSON.parse(
    (await run(bin, ["auth", "status", "--json"], { env, cwd: home })).stdout,
  );
  if (!s.loggedIn || !s.orgId || !s.email || s.authMethod !== "claude.ai")
    throw Error("Sign in with a Claude subscription, then refresh.");
  return {
    email: String(s.email).toLowerCase(),
    org: String(s.orgId || s.organizationUuid || ""),
    name: String(s.orgName || ""),
  };
}
const titleCache = new Map<
  string,
  { stamp: string; title: string; source: string }
>();
function conversationName(file: string, stat: fs.Stats) {
  const stamp = stat.size + "-" + stat.mtimeMs;
  const cached = titleCache.get(file);
  if (cached?.stamp === stamp) return cached;
  const names: Record<string, string> = {};
  const fd = fs.openSync(file, "r");
  try {
    const read = (start: number, length: number) => {
      const data = Buffer.alloc(length);
      fs.readSync(fd, data, 0, length, start);
      for (const line of data.toString().split("\n")) {
        if (!/"(customTitle|aiTitle|lastPrompt|type"\s*:\s*"user)"/.test(line))
          continue;
        try {
          const o = JSON.parse(line);
          if (o.type === "custom-title") names.custom = o.customTitle;
          if (o.type === "ai-title") names.generated = o.aiTitle;
          if (o.type === "last-prompt") names.prompt = o.lastPrompt;
          if (
            o.type === "user" &&
            !o.isMeta &&
            !o.isSidechain &&
            !names.first
          ) {
            const c = o.message?.content;
            const t =
              typeof c === "string"
                ? c
                : c?.find((x: any) => x.type === "text")?.text;
            if (t && !t.startsWith("<")) names.first = t;
          }
        } catch {}
      }
    };
    const size = Math.min(stat.size, 131072);
    if (stat.size > size) read(0, size);
    read(stat.size - size, size);
  } finally {
    fs.closeSync(fd);
  }
  const source =
    ["custom", "generated", "first", "prompt"].find(
      (k) => typeof names[k] === "string" && names[k].trim(),
    ) || "fallback";
  const title = (names[source] || "Untitled conversation")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
  const entry = { stamp, title, source };
  titleCache.set(file, entry);
  return entry;
}

export function sessions(cwd: string) {
  const folder = join(
    home,
    ".claude/projects",
    cwd.replace(/[^a-zA-Z0-9]/g, "-"),
  );
  if (!fs.existsSync(folder)) return [];
  return fs
    .readdirSync(folder)
    .filter((n) => /^[a-f\d-]{36}\.jsonl$/i.test(n))
    .map((n) => {
      const f = join(folder, n),
        stat = fs.statSync(f);
      return {
        id: n.slice(0, -6),
        ...conversationName(f, stat),
        time: stat.mtimeMs,
        label:
          stat.mtime.toLocaleString() +
          " · " +
          Math.ceil(stat.size / 1048576) +
          " MB",
      };
    })
    .sort((a, b) => b.time - a.time);
}
const panels = new Map<string, v.WebviewPanel>();
export function activate(ctx: v.ExtensionContext) {
  const bar = v.window.createStatusBarItem(v.StatusBarAlignment.Left, 20);
  bar.text = "$(comment-discussion) Relay";
  bar.command = "relay.open";
  bar.show();
  ctx.subscriptions.push(
    bar,
    v.commands.registerCommand("relay.open", async () => {
      const folders = v.workspace.workspaceFolders;
      if (!folders?.length || v.env.remoteName)
        return v.window.showErrorMessage("Open a trusted local project first.");
      const folder =
        folders.length === 1
          ? folders[0]
          : await v.window.showWorkspaceFolderPick();
      if (!folder) return;
      const cwd = folder.uri.fsPath;
      if (panels.has(cwd)) {
        panels.get(cwd)!.reveal();
        return;
      }
      const p = v.window.createWebviewPanel(
        "relay",
        "Relay · " + basename(cwd),
        v.ViewColumn.Active,
        {
          enableScripts: true,
          retainContextWhenHidden: true,
          localResourceRoots: [v.Uri.joinPath(ctx.extensionUri, "vendor")],
        },
      );
      panels.set(cwd, p);
      let turn: ReturnType<typeof stream> | undefined,
        busy = false,
        closed = false;
      let account: Awaited<ReturnType<typeof identity>> | undefined;
      let profiles = ctx.globalState.get<string[]>("profiles", []);
      const post = (data: object) => p.webview.postMessage(data);
      const save = async () => ctx.globalState.update("profiles", profiles);
      const cancel = () => turn?.stop();
      p.onDidDispose(() => {
        closed = true;
        cancel();
        panels.delete(cwd);
      });
      ctx.subscriptions.push(p);
      p.webview.onDidReceiveMessage(async (m) => {
        if (m.type === "stop") {
          cancel();
          return;
        }
        if (m.type === "decision") {
          turn?.decide(m.token, m.allow === true);
          return;
        }
        if (busy) return;
        busy = true;
        post({ busy: true });
        try {
          if (m.type === "recent") {
            post({
              ...historyPage(cwd, m.id, m.before),
              previewId: m.id,
              earlier: !!m.before,
            });
            return;
          }
          if (m.type === "attach") {
            const picked = await v.window.showOpenDialog({
              defaultUri: v.Uri.file(cwd),
              canSelectMany: false,
              canSelectFolders: false,
              openLabel: "Reference file",
            });
            if (picked?.length) {
              const root = fs.realpathSync(cwd),
                file = fs.realpathSync(picked[0].fsPath);
              if (!file.startsWith(root + "/"))
                throw Error("Choose a file inside this project.");
              post({ file: file.slice(root.length + 1) });
            }
            return;
          }
          const bin = await engine();
          if (m.type === "login") {
            const email = String(
              m.email ||
                (await v.window.showInputBox({
                  prompt: "Claude account email",
                  ignoreFocusOut: true,
                })) ||
                "",
            )
              .trim()
              .toLowerCase();
            if (!email) return;
            if (!/^[^\s@]+@[^\s@]+$/.test(email))
              throw Error("Check the email address.");
            if (
              !(await v.window.showWarningMessage(
                "Switch the shared Claude login to " +
                  email +
                  "? This affects other Claude tools. Complete sign-in in the browser, then click Refresh.",
                { modal: true },
                "Sign in",
              ))
            )
              return;
            if (!profiles.includes(email)) {
              profiles.push(email);
              await save();
            }
            account = undefined;
            const t = v.window.createTerminal({
              name: "Relay login",
              shellPath: bin,
              shellArgs: ["auth", "login", "--claudeai", "--email", email],
              cwd: home,
              env,
              strictEnv: true,
            });
            t.show();
            post({ email: "Refresh after login", profiles });
            return;
          }
          if (m.type === "forget") {
            if (m.email === account?.email)
              throw Error("Only inactive profiles can be forgotten.");
            profiles = profiles.filter((e) => e !== m.email);
            await save();
            post({ profiles });
            return;
          }
          if (m.type === "refresh") {
            account = undefined;
            post({
              sessions: sessions(cwd),
              profiles,
              email: "Checking login…",
              folder: basename(cwd),
            });
            account = await identity(bin);
            if (!profiles.includes(account.email)) {
              profiles.push(account.email);
              await save();
            }
            post({
              email: account.email + " " + account.name,
              profiles,
              active: account.email,
            });
            return;
          }
          if (m.type !== "send" || !m.text?.trim()) return;
          if (!account) throw Error("Refresh the account first.");
          if (m.selected !== account.email)
            throw Error("Sign in to the selected profile and refresh first.");
          const expected = JSON.stringify(account);
          const check = async () => {
            if (JSON.stringify(await identity(bin)) !== expected)
              throw Error("Login changed. Refresh before sending.");
          };
          await check();
          const resume = !!m.id,
            id = resume ? m.id : randomUUID();
          if (resume && !sessions(cwd).some((s) => s.id === id))
            throw Error("Session is unavailable in this workspace.");
          const key =
            "allow." +
            createHash("sha256")
              .update(JSON.stringify([expected, cwd, id]))
              .digest("hex");
          if (resume && !ctx.workspaceState.get(key)) {
            if (
              !(await v.window.showWarningMessage(
                "Continue " +
                  id +
                  " with " +
                  account.email +
                  " " +
                  account.name +
                  "? Earlier messages may be shared with this account and its organization admins. Relay will authorize future turns for this pairing.",
                { modal: true },
                "Allow continuation",
              ))
            )
              return;
          }
          if (!["ask", "rules", "read", "auto"].includes(m.mode))
            throw Error("Choose a permission mode.");
          await check();
          if (closed) return;
          post({ prompt: m.text });
          turn = stream(
            spawn(bin, args(id, resume, m.mode), { cwd, env }),
            m.text,
            m.mode,
            post,
          );
          const result = await turn.done;
          if (result.is_error)
            throw Error(result.result || "Claude request failed");
          if (result.session_id !== id)
            throw Error("Unexpected session ID. Refresh before continuing.");
          await ctx.workspaceState.update(key, true);
          post({
            reply: result.result || "Completed.",
            duration: result.duration_ms,
            sessions: sessions(cwd),
            id,
          });
        } catch (e: any) {
          post({ error: e.message || String(e) });
        } finally {
          turn = undefined;
          busy = false;
          post({ busy: false });
        }
      });
      const nonce = randomUUID().replaceAll("-", "");
      p.webview.html = fs
        .readFileSync(join(ctx.extensionPath, "chat.html"), "utf8")
        .replaceAll("relaylocal", nonce)
        .replace(
          "vendor/markdown.js",
          p.webview
            .asWebviewUri(
              v.Uri.joinPath(ctx.extensionUri, "vendor", "markdown.js"),
            )
            .toString(),
        );
    }),
  );
}
export function recent(cwd: string, id: string) {
  return historyPage(cwd, id).turns;
}
export function historyPage(cwd: string, id: string, before?: number) {
  if (!id || !sessions(cwd).some((s) => s.id === id))
    throw Error("Select a saved conversation first.");
  const f = join(
    home,
    ".claude/projects",
    cwd.replace(/[^a-zA-Z0-9]/g, "-"),
    id + ".jsonl",
  );
  const fd = fs.openSync(f, "r");
  try {
    const size = fs.fstatSync(fd).size;
    const end = before === undefined ? size : before;
    if (!Number.isSafeInteger(end) || end < 0 || end > size)
      throw Error("Session changed. Reopen the conversation.");
    const buf = Buffer.alloc(Math.min(end, 4 * 1024 * 1024)),
      start = end - buf.length;
    fs.readSync(fd, buf, 0, buf.length, start);
    const turns: { role: string; text: string }[] = [];
    let cursor = start,
      right = buf.length;
    while (right > 0) {
      const left = buf.lastIndexOf(10, right - 1) + 1;
      if (left === 0 && start > 0) {
        cursor = right === buf.length ? start : start + right + 1;
        break;
      }
      const l = buf.toString("utf8", left, right);
      right = left - 1;
      cursor = start + left;
      if (!l.includes('"message"')) continue;
      try {
        const o = JSON.parse(l);
        if (
          o.sessionId !== id ||
          o.isSidechain ||
          !["user", "assistant"].includes(o.type)
        )
          continue;
        const c = o.message.content;
        const text =
          typeof c === "string"
            ? c
            : c
                .filter((x: any) => x.type === "text")
                .map((x: any) => x.text)
                .join("\n");
        if (text && !o.isMeta)
          turns.push({
            role: o.type,
            text:
              text.length > 32000
                ? text.slice(0, 32000) + "\n… preview truncated"
                : text,
          });
        if (turns.length >= 24) break;
      } catch {}
    }
    return { turns: turns.reverse(), cursor };
  } finally {
    fs.closeSync(fd);
  }
}

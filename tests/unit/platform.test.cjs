const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { platformPaths, findEnvKey } = require("../../dist/platform");
const { baseEnv } = require("../../dist/cli/env");
const { projectFolder } = require("../../dist/sessions/project-folder");

test("each platform looks for the right CLI file in the usual places", () => {
  const win = platformPaths("win32", "C:\\Users\\me", { LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local" });
  assert.equal(win.cliName, "claude.exe");
  assert(win.staticCandidates.every((p) => p.endsWith("claude.exe")));
  assert(win.staticCandidates.some((p) => p.includes(".local")));
  const mac = platformPaths("darwin", "/Users/me", {});
  assert.equal(mac.cliName, "claude");
  assert(mac.extraPathDirs.includes("/opt/homebrew/bin"));
  const linux = platformPaths("linux", "/home/me", {});
  assert.equal(linux.cliName, "claude");
  assert(linux.staticCandidates.includes("/usr/bin/claude"));
  assert(!linux.extraPathDirs.includes("/opt/homebrew/bin"));
});

test("Windows environment keys are matched without regard to case", () => {
  assert.equal(findEnvKey({ Path: "x" }, "PATH", "win32"), "Path");
  assert.equal(findEnvKey({ Path: "x" }, "PATH", "linux"), "PATH");
  assert.equal(findEnvKey({}, "PATH", "win32"), "PATH");
});

test("the child environment drops Claude and Anthropic variables", () => {
  const env = baseEnv({ PATH: "/bin", ANTHROPIC_API_KEY: "k", CLAUDE_CONFIG_DIR: "/x", claudecode: "1", HOME: "/h" });
  assert.equal(env.ANTHROPIC_API_KEY, undefined);
  assert.equal(env.CLAUDE_CONFIG_DIR, undefined);
  assert.equal(env.claudecode, undefined);
  assert.equal(env.HOME, "/h");
  assert(env.PATH.split(path.delimiter).includes("/bin"));
});

test("long project paths resolve to the folder Claude Code shortened", () => {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), "baton-long-"));
  const cwd = `/work/${"deep/".repeat(50)}app`;
  const encoded = cwd.replace(/[^a-zA-Z0-9]/g, "-");
  assert(encoded.length > 200);
  const shortened = `${encoded.slice(0, 200)}-1a2b3c`;
  const other = `${encoded.slice(0, 200)}-9z8y7x`;
  for (const [name, recorded] of [
    [shortened, cwd],
    [other, `${cwd}-other`],
  ]) {
    const folder = path.join(configDir, "projects", name);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(
      path.join(folder, "11111111-1111-4111-8111-111111111111.jsonl"),
      `${JSON.stringify({ type: "user", cwd: recorded })}\n`,
    );
  }
  assert.equal(projectFolder(cwd, configDir), path.join(configDir, "projects", shortened));
  assert.equal(
    projectFolder("/short/app", configDir),
    path.join(configDir, "projects", "-short-app"),
  );
});

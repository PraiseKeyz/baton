import { isPermissionMode } from "../runner/args";
import type { ToHost } from "./protocol";

type Fields = Record<string, unknown>;

const str = (f: Fields, key: string): string | undefined => (typeof f[key] === "string" ? (f[key] as string) : undefined);

export function parseMessage(raw: unknown): ToHost | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const f = raw as Fields;
  const profileId = str(f, "profileId");
  switch (f.type) {
    case "ready":
      return { type: "ready", sessionId: str(f, "sessionId"), profileId };
    case "focus":
      return { type: "focus", focused: f.focused === true };
    case "session":
    case "openTab": {
      const sessionId = str(f, "sessionId");
      return sessionId === undefined ? undefined : { type: f.type, sessionId };
    }
    case "openFile": {
      const path = str(f, "path");
      const line = typeof f.line === "number" && Number.isSafeInteger(f.line) && f.line > 0 ? f.line : undefined;
      return path && !/^[\\/]{2}/.test(path) ? { type: "openFile", path, line } : undefined;
    }
    case "refresh":
    case "attach":
    case "stop":
    case "addAccount":
      return { type: f.type };
    case "history": {
      const sessionId = str(f, "sessionId");
      const before = typeof f.before === "number" ? f.before : undefined;
      return sessionId ? { type: "history", sessionId, before } : undefined;
    }
    case "send": {
      const text = str(f, "text");
      const sessionId = str(f, "sessionId") ?? "";
      if (!text?.trim() || !profileId || !isPermissionMode(f.mode)) return undefined;
      return { type: "send", sessionId, profileId, text, mode: f.mode };
    }
    case "decision": {
      const token = str(f, "token");
      return token ? { type: "decision", token, allow: f.allow === true } : undefined;
    }
    case "selectProfile":
    case "signIn":
    case "renameProfile":
    case "removeProfile":
    case "openTerminal":
      return profileId ? { type: f.type, profileId } : undefined;
    default:
      return undefined;
  }
}

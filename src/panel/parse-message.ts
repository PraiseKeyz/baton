import { LIMITS } from "../config";
import { isPermissionMode } from "../runner/args";
import { isImage, MAX_IMAGES } from "./image";
import type { ModelSelection, ToHost } from "./protocol";

type Fields = Record<string, unknown>;

const MODEL = /^[a-z\d][\w.:/@[\]-]{0,120}$/i;
const EFFORT = /^[a-z]{1,20}$/;

const str = (f: Fields, key: string): string | undefined => (typeof f[key] === "string" ? (f[key] as string) : undefined);

export function parseSelection(f: Fields): ModelSelection {
  const model = str(f, "model") ?? "";
  const effort = str(f, "effort") ?? "";
  return { model: MODEL.test(model) ? model : "", effort: EFFORT.test(effort) ? effort : "" };
}

function parseAnswers(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== "object") return undefined;
  const entries = Object.entries(value).filter((e): e is [string, string] => typeof e[1] === "string");
  return Object.fromEntries(entries.map(([question, answer]) => [question, answer.slice(0, LIMITS.reply)]));
}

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
      const images = Array.isArray(f.images) ? f.images : [];
      if (images.length > MAX_IMAGES || !images.every(isImage)) return undefined;
      if (text === undefined || (!text.trim() && !images.length) || !profileId || !isPermissionMode(f.mode)) return undefined;
      const { model, effort } = parseSelection(f);
      return { type: "send", sessionId, profileId, text, mode: f.mode, images, model, effort };
    }
    case "searchFiles": {
      const query = str(f, "query");
      return query === undefined ? undefined : { type: "searchFiles", query: query.slice(0, 200) };
    }
    case "decision": {
      const token = str(f, "token");
      const feedback = str(f, "feedback")?.slice(0, LIMITS.reply);
      return token ? { type: "decision", token, allow: f.allow === true, answers: parseAnswers(f.answers), feedback } : undefined;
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

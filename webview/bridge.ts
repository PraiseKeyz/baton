import type { ToHost } from "../src/panel/protocol";

const api = typeof acquireVsCodeApi === "function" ? acquireVsCodeApi() : undefined;

export const preview = !api;

export interface SavedChat {
  root: string;
  sessionId: string;
  profileId: string;
  mode: string;
  draft: string;
  view: string;
  model: string;
  effort: string;
}

export function savedChat(): Partial<SavedChat> {
  const saved = api?.getState();
  if (!saved || typeof saved !== "object") return {};
  return Object.fromEntries(Object.entries(saved).filter(([, value]) => typeof value === "string"));
}

export function saveChat(chat: SavedChat): void {
  api?.setState(chat);
}

let previewHandler: (message: ToHost) => void = () => undefined;

export function onPreviewEmit(handler: (message: ToHost) => void): void {
  previewHandler = handler;
}

export function emit(message: ToHost): void {
  if (api) api.postMessage(message);
  else previewHandler(message);
}

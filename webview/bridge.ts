import type { ToHost } from "../src/panel/protocol";

const api = typeof acquireVsCodeApi === "function" ? acquireVsCodeApi() : undefined;

export const preview = !api;

let previewHandler: (message: ToHost) => void = () => undefined;

export function onPreviewEmit(handler: (message: ToHost) => void): void {
  previewHandler = handler;
}

export function emit(message: ToHost): void {
  if (api) api.postMessage(message);
  else previewHandler(message);
}

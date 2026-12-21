import { saveChat } from "./bridge";
import { $ } from "./dom";
import { state } from "./state";

const SAVE_DELAY = 250;

let timer: ReturnType<typeof setTimeout> | undefined;

export function persist(): void {
  if (!state.root) return;
  clearTimeout(timer);
  timer = undefined;
  saveChat({
    root: state.root,
    sessionId: state.sessionId,
    profileId: state.activeProfile,
    mode: $<HTMLSelectElement>("mode").value,
    draft: $<HTMLTextAreaElement>("draft").value,
    ...state.selection,
    view: document.body.classList.contains("replies-only") ? "replies" : "steps",
  });
}

export function persistSoon(): void {
  timer ??= setTimeout(persist, SAVE_DELAY);
}

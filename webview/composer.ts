import type { Reference } from "../src/panel/reference";
import { isPermissionModeValue, MODE_NOTES } from "./modes";
import { emit, savedChat } from "./bridge";
import { $ } from "./dom";
import { persist, persistSoon } from "./persist";
import { describeReference } from "./references";
import { state } from "./state";

const draft = () => $<HTMLTextAreaElement>("draft");
const drafts = new Map<string, string>();

export function resize(): void {
  const t = draft();
  t.style.height = "auto";
  t.style.height = `${Math.min(t.scrollHeight + 4, 185)}px`;
  $<HTMLButtonElement>("send").disabled = state.busy || !t.value.trim();
  persistSoon();
}

export function modeNote(text?: string): void {
  const mode = $<HTMLSelectElement>("mode").value;
  const info = $("rulesInfo");
  const note = text ?? (isPermissionModeValue(mode) ? MODE_NOTES[mode] : "");
  info.hidden = !note;
  info.textContent = note;
}

export function swapDraft(from: string, to: string): void {
  drafts.set(from, draft().value);
  draft().value = drafts.get(to) ?? "";
  resize();
}

export function forgetDraft(id: string, prompt: string): void {
  drafts.delete(id);
  if (draft().value === prompt) draft().value = "";
  resize();
}

export function restoreDraft(text: string): void {
  if (!draft().value) draft().value = text;
  resize();
}

export function insertReferences(references: Reference[]): void {
  const t = draft();
  const at = t.selectionEnd;
  const lead = at > 0 && t.value[at - 1] !== "\n" ? "\n" : "";
  t.setRangeText(`${lead}${references.map(describeReference).join("\n")}\n`, at, at, "end");
  focusDraft();
  resize();
}

function restoreChat(): void {
  const saved = savedChat();
  if (saved.mode && isPermissionModeValue(saved.mode)) $<HTMLSelectElement>("mode").value = saved.mode;
  if (saved.draft) {
    draft().value = saved.draft;
    draft().setSelectionRange(saved.draft.length, saved.draft.length);
  }
}

export function fill(text: string): void {
  if (!draft().value) draft().value = text;
  resize();
  draft().focus();
}

export function focusDraft(): void {
  if (document.hasFocus()) draft().focus();
}

function send(): void {
  const text = draft().value;
  const mode = $<HTMLSelectElement>("mode").value;
  if (state.busy || state.sending || !text.trim() || !isPermissionModeValue(mode)) return;
  state.sending = true;
  emit({ type: "send", sessionId: state.sessionId, profileId: state.activeProfile, text, mode });
}

export function initComposer(onNew: () => void): void {
  restoreChat();
  draft().addEventListener("input", resize);
  $("mode").addEventListener("change", () => {
    modeNote();
    persist();
  });
  $("send").addEventListener("click", send);
  $("attach").addEventListener("click", () => emit({ type: "attach" }));
  for (const id of ["abort", "stop"]) $(id).addEventListener("click", () => emit({ type: "stop" }));
  draft().addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.shiftKey || e.altKey || e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    if (!e.repeat) send();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && state.submitted) {
      emit({ type: "stop" });
      return;
    }
    if (e.altKey && e.shiftKey && e.code === "KeyJ") e.preventDefault();
    if (e.altKey && !e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === "KeyN") {
      e.preventDefault();
      onNew();
    }
  });
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-fill]"))
    b.addEventListener("click", () => fill(b.dataset.fill ?? ""));
  modeNote();
  resize();
}

import { isPermissionModeValue, MODE_NOTES } from "./modes";
import { emit } from "./bridge";
import { $ } from "./dom";
import { state } from "./state";

const draft = () => $<HTMLTextAreaElement>("draft");
const drafts = new Map<string, string>();

export function resize(): void {
  const t = draft();
  t.style.height = "auto";
  t.style.height = `${Math.min(t.scrollHeight + 4, 185)}px`;
  $<HTMLButtonElement>("send").disabled = state.busy || !t.value.trim();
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

export function insertFile(path: string): void {
  const t = draft();
  t.setRangeText(`\nProject file: ${JSON.stringify(path)}\n`, t.selectionStart, t.selectionEnd, "end");
  t.focus();
  resize();
}

export function fill(text: string): void {
  if (!draft().value) draft().value = text;
  resize();
  draft().focus();
}

export function focusDraft(): void {
  draft().focus();
}

function send(): void {
  const text = draft().value;
  const mode = $<HTMLSelectElement>("mode").value;
  if (state.busy || state.sending || !text.trim() || !isPermissionModeValue(mode)) return;
  state.sending = true;
  emit({ type: "send", sessionId: state.sessionId, profileId: state.activeProfile, text, mode });
}

export function initComposer(onNew: () => void): void {
  draft().addEventListener("input", resize);
  $("mode").addEventListener("change", () => modeNote());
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
    if (e.altKey && e.code === "KeyN") {
      e.preventDefault();
      onNew();
    }
  });
  document.querySelectorAll<HTMLButtonElement>("[data-fill]").forEach((b) =>
    b.addEventListener("click", () => fill(b.dataset.fill ?? "")),
  );
  modeNote();
  resize();
}

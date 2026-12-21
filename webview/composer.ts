import type { ImageAttachment } from "../src/panel/image";
import type { Reference } from "../src/panel/reference";
import { initImages, pendingImages, setImages } from "./images";
import { closeSuggestions, handleSuggestionKey, initSuggestions } from "./suggest";
import { isPermissionModeValue, MODE_NOTES } from "./modes";
import { emit, savedChat } from "./bridge";
import { $ } from "./dom";
import { persist, persistSoon } from "./persist";
import { describeReference } from "./references";
import { state } from "./state";

const draft = () => $<HTMLTextAreaElement>("draft");
const drafts = new Map<string, { text: string; images: ImageAttachment[] }>();
const NEW_CHAT = /^\/(clear|new|reset)$/;

export function resize(): void {
  const t = draft();
  t.style.height = "auto";
  t.style.height = `${Math.min(t.scrollHeight + 4, 185)}px`;
  $<HTMLButtonElement>("send").disabled = state.busy || (!t.value.trim() && !pendingImages().length);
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
  drafts.set(from, { text: draft().value, images: pendingImages() });
  const next = drafts.get(to);
  draft().value = next?.text ?? "";
  setImages(next?.images ?? []);
}

export function takeDraft(id: string, prompt: string): ImageAttachment[] {
  drafts.delete(id);
  const images = pendingImages();
  if (draft().value === prompt) draft().value = "";
  setImages([]);
  return images;
}

export function restoreDraft(text: string, images: ImageAttachment[]): void {
  if (!draft().value) draft().value = text;
  if (!pendingImages().length) setImages(images);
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

function send(onNew: () => void): void {
  const text = draft().value;
  const images = pendingImages();
  const mode = $<HTMLSelectElement>("mode").value;
  if (state.busy || state.sending || (!text.trim() && !images.length) || !isPermissionModeValue(mode)) return;
  closeSuggestions();
  if (NEW_CHAT.test(text.trim())) {
    draft().value = "";
    onNew();
    return;
  }
  state.sending = true;
  emit({
    type: "send",
    sessionId: state.sessionId,
    profileId: state.activeProfile,
    text,
    mode,
    images,
    ...state.selection,
  });
}

export function initComposer(onNew: () => void): void {
  restoreChat();
  draft().addEventListener("input", resize);
  $("mode").addEventListener("change", () => {
    modeNote();
    persist();
  });
  initImages(resize);
  initSuggestions();
  $("send").addEventListener("click", () => send(onNew));
  $("attach").addEventListener("click", () => emit({ type: "attach" }));
  for (const id of ["abort", "stop"]) $(id).addEventListener("click", () => emit({ type: "stop" }));
  draft().addEventListener("keydown", (e) => {
    if (handleSuggestionKey(e)) return;
    if (e.key !== "Enter" || e.shiftKey || e.altKey || e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    if (!e.repeat) send(onNew);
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
    b.addEventListener("click", () => {
      if (b.dataset.mode) $<HTMLSelectElement>("mode").value = b.dataset.mode;
      modeNote();
      fill(b.dataset.fill ?? "");
    });
  modeNote();
  resize();
}

import type { ImageAttachment } from "../src/panel/image";
import type { ToWebview } from "../src/panel/protocol";
import { hideLimit, initAccounts, openDialog, renderAccounts, showLimit } from "./accounts";
import { emit, preview, savedChat } from "./bridge";
import {
  focusDraft,
  initComposer,
  insertReferences,
  modeNote,
  resize,
  restoreDraft,
  swapDraft,
  takeDraft,
} from "./composer";
import { $ } from "./dom";
import {
  clearFeed,
  delta,
  failure,
  finishTurn,
  hasReply,
  initFeed,
  note,
  prompt,
  reply,
  scroll,
  showHistory,
  startTurn,
  thinking,
  tool,
} from "./feed";
import { isMac } from "./format";
import { hydrateIcons } from "./icons";
import { addImages, thumbnails } from "./images";
import { initModels, renderModel, setCapabilities, useSelection } from "./models";
import { addRequest, clearRequests, dismissRequest } from "./permission";
import { persist } from "./persist";
import { startPreview } from "./preview";
import { drawer, initSidebar, isNarrow, renderSidebar } from "./sidebar";
import { state } from "./state";
import { setStatus } from "./status";
import { showFiles } from "./suggest";

const BUSY_CONTROLS =
  "aside button, header button:not(#newTab, #steps), #older, #mode, .cards button, #attach, #who, #model";

let sentImages: ImageAttachment[] = [];

function idleStatus(): string {
  if (preview) return "Design preview";
  return "Powered by Claude";
}

function select(id: string): void {
  if (state.busy || state.sending) return;
  if (isNarrow()) drawer(false);
  swapDraft(state.sessionId, id);
  show(id);
  emit({ type: "session", sessionId: id });
  if (id) emit({ type: "history", sessionId: id });
  else focusDraft();
}

function show(id: string): void {
  state.sessionId = id;
  state.cursor = 0;
  $("older").hidden = true;
  clearFeed();
  hideLimit();
  scroll(true);
  $("empty").hidden = Boolean(id);
  renderSidebar(select);
  renderAccounts();
  persist();
}

function setBusy(busy: boolean): void {
  state.busy = busy;
  if (!busy) {
    state.sending = false;
    if (state.submitted) {
      finishTurn();
      clearRequests();
      focusDraft();
    }
    state.submitted = false;
  }
  document.body.classList.toggle("running", busy);
  for (const b of document.querySelectorAll<HTMLButtonElement | HTMLSelectElement>(BUSY_CONTROLS)) b.disabled = busy;
  $("stop").hidden = !state.submitted;
  $("send").hidden = state.submitted;
  setStatus(busy ? (state.submitted ? "Working…" : "Checking…") : idleStatus());
  renderAccounts();
  resize();
}

function repliesOnly(on: boolean): void {
  document.body.classList.toggle("replies-only", on);
  $("steps").setAttribute("aria-pressed", String(on));
  $("steps").title = on ? "Show every step" : "Show replies only";
  scroll();
}

function update(m: ToWebview): void {
  switch (m.kind) {
    case "init":
      state.folder = m.folder;
      state.root = m.root;
      useSelection(m.selection);
      $("folder").textContent = m.folder;
      show(m.sessionId);
      return;
    case "cli":
      $("folder").title = `Claude CLI ${m.version}`;
      return;
    case "focus":
      window.focus();
      focusDraft();
      return;
    case "busy":
      setBusy(m.busy);
      return;
    case "profiles":
      state.profiles = m.profiles;
      state.activeProfile = m.activeId;
      renderAccounts();
      renderSidebar(select);
      persist();
      return;
    case "sessions":
      state.sessions = m.sessions;
      renderSidebar(select);
      renderAccounts();
      return;
    case "history":
      if (m.sessionId !== state.sessionId) return;
      state.cursor = m.cursor;
      $("older").hidden = !m.cursor;
      showHistory(m.items, m.earlier);
      if (!m.earlier) focusDraft();
      return;
    case "capabilities":
      if (m.profileId === state.activeProfile) setCapabilities(m);
      return;
    case "files":
      showFiles(m.query, m.files);
      return;
    case "images":
      void addImages(m.images);
      return;
    case "compacted":
      note("Claude summarized the conversation to free up space");
      return;
    case "references":
      insertReferences(m.references);
      return;
    case "turnStart":
      modeNote();
      hideLimit();
      startTurn(m.profileLabel);
      state.submitted = true;
      state.started = Date.now();
      state.lastPrompt = m.prompt;
      sentImages = takeDraft(state.sessionId, m.prompt);
      setStatus(`Starting Claude as ${m.profileLabel}…`);
      $("stop").hidden = false;
      $("send").hidden = true;
      if (m.switched) note(`Continuing as ${m.profileLabel}`);
      prompt(m.prompt, thumbnails(sentImages));
      renderAccounts();
      return;
    case "model":
      state.model = m.model;
      renderModel();
      if ($<HTMLSelectElement>("mode").value === "auto")
        modeNote(m.mode === "auto" ? "Auto active · Claude reviews commands and edits." : `Auto requested · Claude reports ${m.mode}.`);
      return;
    case "mode":
      if ($<HTMLSelectElement>("mode").value === "auto" && m.mode !== "auto")
        modeNote(`Auto requested · Claude reports ${m.mode}.`);
      return;
    case "thinking":
      thinking();
      return;
    case "delta":
      delta(m.block, m.text);
      return;
    case "tool":
      tool(m.tool);
      return;
    case "permission":
      addRequest(m.request);
      return;
    case "dismiss":
      dismissRequest(m.token);
      return;
    case "turnEnd":
      if (!hasReply()) reply(m.reply || "Done.");
      finishTurn(m.durationMs ?? Date.now() - state.started);
      state.sessionId = m.sessionId;
      persist();
      renderSidebar(select);
      renderAccounts();
      return;
    case "notice":
      note(m.text);
      return;
    case "showAccounts":
      openDialog();
      return;
    case "error":
      if (m.turnFailed && state.submitted) {
        finishTurn();
        restoreDraft(state.lastPrompt, sentImages);
      }
      failure(m.message);
      if (m.limitReached) {
        showLimit(m.message);
        scroll(true);
      }
      return;
  }
}

hydrateIcons();
$("newShortcut").textContent = isMac ? "⌥ N" : "Alt+N";
initFeed();
repliesOnly(savedChat().view === "replies");
$("steps").addEventListener("click", () => {
  repliesOnly(!document.body.classList.contains("replies-only"));
  persist();
});
initAccounts();
initModels();
initSidebar(select);
initComposer(() => select(""));
$("older").addEventListener("click", () => {
  if (!state.busy && state.cursor) emit({ type: "history", sessionId: state.sessionId, before: state.cursor });
});
for (const id of ["new", "quick"]) $(id).addEventListener("click", () => select(""));
$("newTab").addEventListener("click", () => emit({ type: "openTab", sessionId: "" }));
window.addEventListener("blur", () => emit({ type: "focus", focused: false }));
window.addEventListener("focus", () => {
  emit({ type: "focus", focused: true });
  if (document.activeElement === document.body) focusDraft();
});
$("refresh").addEventListener("click", () => emit({ type: "refresh" }));
window.addEventListener("message", (event: MessageEvent<ToWebview>) => update(event.data));
renderAccounts();
renderSidebar(select);
setStatus(idleStatus());
if (preview) startPreview(update);
else {
  const { sessionId, profileId } = savedChat();
  if (document.hasFocus()) emit({ type: "focus", focused: true });
  emit({ type: "ready", sessionId, profileId });
}
focusDraft();

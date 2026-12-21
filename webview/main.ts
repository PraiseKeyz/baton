import type { ToWebview } from "../src/panel/protocol";
import { hideLimit, initAccounts, openDialog, renderAccounts, showLimit } from "./accounts";
import { emit, preview, savedChat } from "./bridge";
import {
  focusDraft,
  forgetDraft,
  initComposer,
  insertReferences,
  modeNote,
  resize,
  restoreDraft,
  swapDraft,
} from "./composer";
import { $ } from "./dom";
import { clearFeed, delta, finishTurn, hasReply, initFeed, line, note, pauseFollow, scroll, startTurn, tool } from "./feed";
import { isMac, seconds } from "./format";
import { hydrateIcons } from "./icons";
import { addRequest, clearRequests, dismissRequest } from "./permission";
import { persist } from "./persist";
import { startPreview } from "./preview";
import { drawer, initSidebar, isNarrow, renderSidebar } from "./sidebar";
import { state } from "./state";
import { setStatus } from "./status";

const BUSY_CONTROLS = "aside button, header button:not(#newTab), #older, #mode, .cards button, #attach, #who";

let replyBy = "";

function idleStatus(): string {
  if (preview) return "Design preview";
  return state.model || "Powered by Claude";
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
  if (id) note("Recent messages · Claude resumes the saved session");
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

function showHistory(m: Extract<ToWebview, { kind: "history" }>): void {
  if (m.sessionId !== state.sessionId) return;
  const feed = $("feed");
  const box = $("messages");
  const top = feed.scrollTop;
  const height = feed.scrollHeight;
  state.cursor = m.cursor;
  $("older").hidden = !m.cursor;
  const previous = m.earlier ? Array.from(box.childNodes) : [];
  if (m.earlier) pauseFollow();
  box.replaceChildren();
  if (!m.turns.length && !m.earlier) note("No text in this part. Claude still resumes the saved session.");
  for (const turn of m.turns) line(turn.role, turn.text);
  if (m.earlier) {
    box.append(...previous);
    feed.scrollTop = top + feed.scrollHeight - height;
  } else {
    scroll(true);
    focusDraft();
  }
}

function update(m: ToWebview): void {
  switch (m.kind) {
    case "init":
      state.folder = m.folder;
      state.root = m.root;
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
      showHistory(m);
      return;
    case "references":
      insertReferences(m.references);
      return;
    case "turnStart":
      modeNote();
      hideLimit();
      startTurn();
      state.submitted = true;
      state.started = Date.now();
      state.lastPrompt = m.prompt;
      replyBy = m.profileLabel;
      forgetDraft(state.sessionId, m.prompt);
      setStatus(`Starting Claude as ${m.profileLabel}…`);
      $("stop").hidden = false;
      $("send").hidden = true;
      if (m.switched) note(`Continuing as ${m.profileLabel}`);
      line("user", m.prompt);
      return;
    case "model":
      state.model = m.model;
      if ($<HTMLSelectElement>("mode").value === "auto")
        modeNote(m.mode === "auto" ? "Auto active · Claude reviews commands and edits." : `Auto requested · Claude reports ${m.mode}.`);
      return;
    case "mode":
      if ($<HTMLSelectElement>("mode").value === "auto" && m.mode !== "auto")
        modeNote(`Auto requested · Claude reports ${m.mode}.`);
      return;
    case "activity":
      setStatus(m.text);
      return;
    case "delta":
      delta(m.block, m.text, replyBy);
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
      finishTurn();
      state.sessionId = m.sessionId;
      persist();
      if (!hasReply()) line("assistant", m.reply || "Done.", replyBy);
      note(`Completed in ${seconds(m.durationMs ?? Date.now() - state.started)}`);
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
        restoreDraft(state.lastPrompt);
      }
      line("error", m.message);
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
initAccounts();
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

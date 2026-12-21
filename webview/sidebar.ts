import { emit } from "./bridge";
import { $, el } from "./dom";
import { dayGroup, fileSize, isMac, shortTime } from "./format";
import { currentSession, state } from "./state";

const TAB_KEY = isMac ? "⌘" : "Ctrl";
const narrow = matchMedia("(max-width: 760px)");

export function isNarrow(): boolean {
  return narrow.matches;
}

export function drawer(open: boolean): void {
  document.body.classList.toggle("closed", !open);
  $("shade").hidden = !open || !narrow.matches;
}

export function initSidebar(onSelect: (id: string) => void): void {
  drawer(!narrow.matches);
  narrow.addEventListener("change", () => drawer(!narrow.matches));
  const close = () => drawer(false);
  $("collapse").addEventListener("click", close);
  $("shade").addEventListener("click", close);
  $("open").addEventListener("click", () => {
    drawer(true);
    $("query").focus();
  });
  $("query").addEventListener("input", () => renderSidebar(onSelect));
}

export function ownedElsewhere(ownerProfileId: string | undefined, ownerLabel: string | undefined): boolean {
  return Boolean(ownerLabel) && ownerProfileId !== state.activeProfile;
}

export function renderSidebar(onSelect: (id: string) => void): void {
  const current = currentSession();
  $("headline").textContent = current?.title ?? "New conversation";
  $("headline").title = current ? `${current.title} · ${current.id}` : "";
  $("detail").textContent = current ? fileSize(current.size) : "";
  const history = $("history");
  history.replaceChildren();
  const query = $<HTMLInputElement>("query").value.toLowerCase().trim();
  let last = "";
  for (const session of state.sessions) {
    if (query && !`${session.title} ${session.id} ${session.ownerLabel ?? ""}`.toLowerCase().includes(query)) continue;
    const group = query ? "Results" : dayGroup(session.time);
    if (group !== last) {
      history.append(el("div", "group", group));
      last = group;
    }
    const button = el("button", `thread${session.id === state.sessionId ? " active" : ""}`);
    button.title = `${session.title}\n${fileSize(session.size)} · ${session.id}\n${TAB_KEY}+click to open in a new tab`;
    const meta = el("span", "meta");
    meta.append(el("span", "", shortTime(session.time)));
    if (ownedElsewhere(session.ownerProfileId, session.ownerLabel))
      meta.append(el("span", "owner other", session.ownerLabel));
    button.append(el("span", "title", session.title), meta);
    button.disabled = state.busy;
    const openTab = () => emit({ type: "openTab", sessionId: session.id });
    button.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey) openTab();
      else onSelect(session.id);
    });
    button.addEventListener("auxclick", (event) => {
      if (event.button === 1) openTab();
    });
    history.append(button);
  }
  if (!last) history.append(el("div", "note", query ? "No matching conversations" : "No saved conversations here yet"));
}

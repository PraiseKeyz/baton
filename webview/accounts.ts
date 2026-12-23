import type { ProfileView } from "../src/panel/protocol";
import { emit } from "./bridge";
import { $, el, initials } from "./dom";
import { type IconName, icon } from "./icons";
import { ownedElsewhere } from "./sidebar";
import { activeProfile, currentSession, state } from "./state";

function detail(p: ProfileView): string {
  if (p.state === "checking") return "Checking sign-in…";
  if (p.state === "signedOut") return "Not signed in";
  if (p.state !== "signedIn") return p.message ?? "Unavailable";
  return [p.email, p.orgName].filter(Boolean).join(" · ");
}

function avatar(p: ProfileView | undefined, small = false): HTMLElement {
  const node = el("span", `avatar${small ? " small" : ""}${p?.state === "signedIn" ? "" : " off"}`);
  node.textContent = p ? initials(p.label) : "·";
  return node;
}

function select(id: string): void {
  state.activeProfile = id;
  emit({ type: "selectProfile", profileId: id });
  renderAccounts();
}

function action(title: string, name: IconName, run: () => void): HTMLButtonElement {
  const button = el("button");
  button.title = title;
  button.setAttribute("aria-label", title);
  button.append(icon(name));
  button.addEventListener("click", run);
  return button;
}

function textAction(text: string, run: () => void, primary = false): HTMLButtonElement {
  const button = el("button", primary ? "text primary" : "text ghost", text);
  button.addEventListener("click", run);
  return button;
}

function renderDialog(): void {
  const list = $("profiles");
  list.replaceChildren();
  for (const p of state.profiles) {
    const row = el("div", `profile row${p.id === state.activeProfile ? " current" : ""}`);
    const info = el("span", "grow");
    const title = el("span", "row");
    title.append(el("strong", "cut", p.label));
    if (p.id === state.activeProfile) title.append(el("span", "badge", "In use here"));
    else if (p.isDefault) title.append(el("span", "badge off", "Default"));
    info.append(title, el("small", "cut", detail(p)));
    if (p.plan) info.append(el("small", "cut", `Plan · ${p.plan}`));
    const actions = el("div", "actions");
    const close = (run: () => void) => () => {
      ($("accounts") as HTMLDialogElement).close();
      run();
    };
    if (p.state === "signedOut" || p.state === "unsupported")
      actions.append(textAction("Sign in", close(() => emit({ type: "signIn", profileId: p.id })), true));
    else if (p.state === "signedIn" && p.id !== state.activeProfile)
      actions.append(textAction("Use", () => select(p.id)));
    if (p.state === "signedIn") {
      actions.append(action("Open Claude in a terminal as this account", "terminal", close(() => emit({ type: "openTerminal", profileId: p.id }))));
      actions.append(action("Sign in again", "login", close(() => emit({ type: "signIn", profileId: p.id }))));
    }
    if (!p.isDefault) {
      actions.append(action("Rename", "edit", close(() => emit({ type: "renameProfile", profileId: p.id }))));
      actions.append(action("Remove", "trash", close(() => emit({ type: "removeProfile", profileId: p.id }))));
    }
    row.append(avatar(p), info, actions);
    list.append(row);
  }
}

function renderMenu(): void {
  const menu = $("whoMenu");
  menu.replaceChildren();
  for (const p of state.profiles) {
    const item = el("button");
    item.setAttribute("role", "menuitemradio");
    item.setAttribute("aria-checked", String(p.id === state.activeProfile));
    const text = el("span", "grow");
    text.append(el("span", "cut", p.label), el("small", "cut", detail(p)));
    item.append(avatar(p, true), text);
    if (p.id === state.activeProfile) {
      const check = icon("check");
      check.classList.add("check");
      item.append(check);
    }
    item.addEventListener("click", () => {
      closeMenu();
      if (p.state === "signedIn") select(p.id);
      else emit({ type: "signIn", profileId: p.id });
    });
    menu.append(item);
  }
  menu.append(el("hr"));
  const add = el("button");
  add.append(icon("plus"), "Add account");
  add.addEventListener("click", () => {
    closeMenu();
    emit({ type: "addAccount" });
  });
  const manage = el("button");
  manage.append(icon("user"), "Manage accounts");
  manage.addEventListener("click", () => {
    closeMenu();
    openDialog();
  });
  menu.append(add, manage);
}

function closeMenu(): void {
  $("whoMenu").hidden = true;
  $("who").setAttribute("aria-expanded", "false");
}

export function openDialog(): void {
  renderDialog();
  ($("accounts") as HTMLDialogElement).showModal();
}

function renderHandoff(): void {
  const session = currentSession();
  const active = activeProfile();
  const show = Boolean(!state.submitted && session && active && ownedElsewhere(session.ownerProfileId, session.ownerLabel));
  $("handoff").hidden = !show;
  if (show && session && active)
    $("handoffText").textContent = `Started with ${session.ownerLabel}. Your next message continues it as ${active.label}.`;
}

export function renderAccounts(): void {
  const active = activeProfile();
  const signedIn = active?.state === "signedIn";
  $("initial").replaceWith(Object.assign(avatar(active), { id: "initial" }));
  $("accountLabel").textContent = active ? active.label : "No account";
  $("accountDetail").textContent = active ? detail(active) : "Manage accounts";
  $("whoInitial").replaceWith(Object.assign(avatar(active, true), { id: "whoInitial" }));
  $("whoLabel").textContent = active?.label ?? "Account";
  $("who").title = active ? `Next message uses ${active.label}${active.email ? ` (${active.email})` : ""}` : "Choose an account";
  $("identity").textContent = signedIn && active?.email ? active.email : active ? detail(active) : "";
  $<HTMLButtonElement>("terminal").disabled = state.busy || !signedIn;
  if (!$("whoMenu").hidden) renderMenu();
  if (($("accounts") as HTMLDialogElement).open) renderDialog();
  renderHandoff();
}

export function showLimit(message: string): void {
  const active = activeProfile();
  const others = state.profiles.filter((p) => p.id !== state.activeProfile && p.state === "signedIn");
  state.limitedProfile = state.activeProfile;
  $("limit").hidden = false;
  $("limitTitle").textContent = `${active?.label ?? "This account"} reached its usage limit`;
  $("limitText").textContent = others.length
    ? `${message} Your message is back in the composer. Pick another account to continue this conversation, then send again.`
    : `${message} Add another account to continue this conversation now, or wait for the limit to reset.`;
  const options = $("limitOptions");
  options.replaceChildren();
  for (const p of others) {
    const button = el("button", "ghost");
    button.append(avatar(p, true), `Continue as ${p.label}`);
    button.addEventListener("click", () => {
      hideLimit();
      select(p.id);
      $("draft").focus();
    });
    options.append(button);
  }
  const add = el("button", "ghost");
  add.append(icon("plus"), "Add account");
  add.addEventListener("click", () => emit({ type: "addAccount" }));
  options.append(add);
}

export function hideLimit(): void {
  $("limit").hidden = true;
  state.limitedProfile = "";
}

export function initAccounts(): void {
  const dialog = $("accounts") as HTMLDialogElement;
  for (const id of ["people", "account"]) $(id).addEventListener("click", openDialog);
  $("close").addEventListener("click", () => dialog.close());
  $("add").addEventListener("click", () => {
    dialog.close();
    emit({ type: "addAccount" });
  });
  $("verify").addEventListener("click", () => emit({ type: "refresh" }));
  $("terminal").addEventListener("click", () => {
    if (state.activeProfile) emit({ type: "openTerminal", profileId: state.activeProfile });
  });
  $("who").addEventListener("click", (event) => {
    event.stopPropagation();
    const menu = $("whoMenu");
    if (!menu.hidden) return closeMenu();
    renderMenu();
    menu.hidden = false;
    $("who").setAttribute("aria-expanded", "true");
    menu.querySelector<HTMLButtonElement>("button[aria-checked='true'], button")?.focus();
  });
  document.addEventListener("click", (event) => {
    if (!$("whoMenu").hidden && !$("whoMenu").contains(event.target as Node)) closeMenu();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !$("whoMenu").hidden) {
      event.stopImmediatePropagation();
      closeMenu();
      $("who").focus();
    }
  });
}

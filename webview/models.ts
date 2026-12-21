import type { ModelSelection } from "../src/panel/protocol";
import type { Capabilities, ModelChoice } from "../src/runner/capabilities";
import { savedChat } from "./bridge";
import { $, el } from "./dom";
import { note } from "./feed";
import { icon } from "./icons";
import { bindMenu, type Menu } from "./menu";
import { persist } from "./persist";
import { state } from "./state";

const DEFAULT_MODEL = "default";
const EFFORT_NAMES: Record<string, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
  max: "Max",
};

let menu: Menu | undefined;

const effortName = (effort: string) => EFFORT_NAMES[effort] ?? effort;

function chosen(): ModelChoice | undefined {
  return state.models.find((m) => m.value === (state.selection.model || DEFAULT_MODEL));
}

function modelName(): string {
  const { model } = state.selection;
  if (!model || model === DEFAULT_MODEL) return "Default model";
  return chosen()?.name ?? model;
}

export function renderModel(): void {
  const { effort } = state.selection;
  $("modelLabel").textContent = effort ? `${modelName()} · ${effortName(effort)}` : modelName();
  $("model").title = state.model ? `Model and effort for the next message. Last reply used ${state.model}.` : "Model and effort for the next message";
  if (menu?.open) renderMenu($("modelMenu"));
}

function choose(selection: ModelSelection): void {
  state.selection = selection;
  renderModel();
  persist();
}

function radio(checked: boolean, className = ""): HTMLButtonElement {
  const item = el("button", className);
  item.setAttribute("role", "menuitemradio");
  item.setAttribute("aria-checked", String(checked));
  return item;
}

function renderEfforts(root: HTMLElement, efforts: string[]): void {
  root.append(el("hr"), el("small", "menu-title", "Effort"));
  const row = el("div", "efforts");
  for (const effort of ["", ...efforts]) {
    const item = radio(state.selection.effort === effort, "effort");
    item.textContent = effort ? effortName(effort) : "Default";
    item.addEventListener("click", () => choose({ ...state.selection, effort }));
    row.append(item);
  }
  root.append(row);
}

function renderMenu(root: HTMLElement): void {
  root.replaceChildren();
  if (!state.models.length) {
    root.append(el("small", "menu-title", "Models load once this account is signed in."));
    return;
  }
  const current = chosen();
  for (const model of state.models) {
    const item = radio(model === current);
    const text = el("span", "grow");
    text.append(el("span", "cut", model.name), el("small", "", model.description));
    item.append(text);
    if (model === current) {
      const check = icon("check");
      check.classList.add("check");
      item.append(check);
    }
    item.addEventListener("click", () => {
      const { effort } = state.selection;
      choose({ model: model.value, effort: model.efforts.includes(effort) ? effort : "" });
    });
    root.append(item);
  }
  if (current?.efforts.length) renderEfforts(root, current.efforts);
}

export function useSelection(fallback: ModelSelection | undefined): void {
  const saved = savedChat();
  state.selection = {
    model: saved.model ?? fallback?.model ?? "",
    effort: saved.effort ?? fallback?.effort ?? "",
  };
  renderModel();
}

export function setCapabilities({ models, commands }: Capabilities): void {
  state.models = models;
  state.commands = commands;
  const { model, effort } = state.selection;
  if (models.length && !chosen()) {
    note(`${model} isn't available on this account. Using the default model.`);
    choose({ model: "", effort: "" });
  } else if (effort && models.length && !chosen()?.efforts.includes(effort)) choose({ model, effort: "" });
  renderModel();
}

export function initModels(): void {
  menu = bindMenu("model", "modelMenu", renderMenu);
  renderModel();
}

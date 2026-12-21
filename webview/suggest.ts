import type { FileMatch } from "../src/panel/rank-files";
import { emit } from "./bridge";
import { $, el } from "./dom";
import { icon } from "./icons";
import { state } from "./state";

interface Suggestion {
  label: string;
  detail: string;
  insert: string;
  folder?: boolean;
}

interface Token {
  kind: "command" | "file";
  query: string;
  start: number;
}

const COMMAND = /^\/([\w:.-]*)$/;
const MENTION = /(?:^|\s)@([^\s"@]*)$/;

const draft = () => $<HTMLTextAreaElement>("draft");
const list = () => $("suggest");
let items: Suggestion[] = [];
let active = 0;
let token: Token | undefined;
let dismissed = "";

function currentToken(): Token | undefined {
  const t = draft();
  if (t.selectionStart !== t.selectionEnd) return undefined;
  const before = t.value.slice(0, t.selectionStart);
  const command = COMMAND.exec(before);
  if (command) return { kind: "command", query: command[1], start: 0 };
  const mention = MENTION.exec(before);
  if (mention) return { kind: "file", query: mention[1], start: before.length - mention[1].length - 1 };
  return undefined;
}

export function closeSuggestions(): void {
  items = [];
  token = undefined;
  list().hidden = true;
  draft().removeAttribute("aria-activedescendant");
  draft().setAttribute("aria-expanded", "false");
}

function highlight(next: number): void {
  active = (next + items.length) % items.length;
  Array.from(list().children).forEach((row, index) => {
    row.setAttribute("aria-selected", String(index === active));
    if (index === active) row.scrollIntoView({ block: "nearest" });
  });
  draft().setAttribute("aria-activedescendant", `suggest-${active}`);
}

function accept(item: Suggestion): void {
  if (!token) return;
  const t = draft();
  t.setRangeText(`${item.insert} `, token.start, t.selectionStart, "end");
  closeSuggestions();
  t.focus();
  t.dispatchEvent(new Event("input"));
}

function show(next: Suggestion[]): void {
  items = next;
  if (!items.length) {
    list().hidden = true;
    draft().setAttribute("aria-expanded", "false");
    return;
  }
  list().replaceChildren(
    ...items.map((item, index) => {
      const row = el("div", "option");
      row.id = `suggest-${index}`;
      row.setAttribute("role", "option");
      if (token?.kind === "file") row.append(icon(item.folder ? "folder" : "file"));
      row.append(el("span", "cut name", item.label), el("small", "cut", item.detail));
      row.addEventListener("mousedown", (event) => event.preventDefault());
      row.addEventListener("click", () => accept(item));
      return row;
    }),
  );
  list().hidden = false;
  draft().setAttribute("aria-expanded", "true");
  highlight(0);
}

function commandMatches(query: string): Suggestion[] {
  const wanted = query.toLowerCase();
  return state.commands
    .filter((c) => c.name.toLowerCase().includes(wanted))
    .sort((a, b) => Number(!a.name.toLowerCase().startsWith(wanted)) - Number(!b.name.toLowerCase().startsWith(wanted)))
    .map((c) => ({ label: `/${c.name}`, detail: [c.hint, c.description].filter(Boolean).join(" · "), insert: `/${c.name}` }));
}

export function refreshSuggestions(): void {
  const next = currentToken();
  const key = next ? `${next.kind}:${next.start}` : "";
  if (!next || key === dismissed) {
    if (!next) dismissed = "";
    closeSuggestions();
    return;
  }
  dismissed = "";
  token = next;
  if (next.kind === "command") show(commandMatches(next.query));
  else emit({ type: "searchFiles", query: next.query });
}

export function showFiles(query: string, files: FileMatch[]): void {
  if (token?.kind !== "file" || token.query !== query) return;
  show(
    files.map(({ path, folder }) => {
      const parts = path.replace(/\/$/, "").split("/");
      const name = parts.pop() ?? path;
      return {
        label: folder ? `${name}/` : name,
        detail: parts.join("/"),
        insert: /\s/.test(path) ? `@"${path}"` : `@${path}`,
        folder,
      };
    }),
  );
}

export function handleSuggestionKey(event: KeyboardEvent): boolean {
  if (list().hidden || event.isComposing) return false;
  if (event.key === "ArrowDown") highlight(active + 1);
  else if (event.key === "ArrowUp") highlight(active - 1);
  else if ((event.key === "Enter" && !event.shiftKey) || event.key === "Tab") {
    const typed = draft().value.trim();
    if (event.key === "Enter" && items.some((i) => i.insert === typed)) {
      closeSuggestions();
      return false;
    }
    accept(items[active]);
  } else if (event.key === "Escape") {
    if (token) dismissed = `${token.kind}:${token.start}`;
    closeSuggestions();
    event.stopPropagation();
  } else return false;
  event.preventDefault();
  return true;
}

export function initSuggestions(): void {
  draft().addEventListener("input", refreshSuggestions);
  draft().addEventListener("click", refreshSuggestions);
  draft().addEventListener("blur", closeSuggestions);
}

import type { ToolUpdate } from "../src/runner/turn-events";
import { $, el } from "./dom";
import { icon } from "./icons";
import { setStatus } from "./status";

export interface ToolInputView {
  command?: unknown;
  file_path?: unknown;
  pattern?: unknown;
  path?: unknown;
  content?: unknown;
  old_string?: unknown;
  new_string?: unknown;
  replace_all?: unknown;
}

interface Block {
  text: string;
  node: HTMLElement;
  dirty: boolean;
}

interface ToolEntry {
  box: HTMLDetailsElement;
  title: HTMLElement;
  info: HTMLElement;
  badge: HTMLElement;
  body: HTMLElement;
}

const md = window.markdownit?.({ html: false, linkify: false, breaks: true }).disable(["image", "link", "autolink"]);
const blocks = new Map<string, Block>();
const tools = new Map<string, ToolEntry>();
const feed = () => $("feed");
const messages = () => $("messages");
let follow = true;
let frame = 0;

export function scroll(force = false): void {
  if (force) follow = true;
  if (follow) feed().scrollTop = feed().scrollHeight;
}

export function initFeed(): void {
  feed().addEventListener("scroll", () => {
    const f = feed();
    follow = f.scrollHeight - f.scrollTop - f.clientHeight < 68;
    $("latest").hidden = follow;
  });
  $("latest").addEventListener("click", () => scroll(true));
}

export function pauseFollow(): void {
  follow = false;
}

function format(node: HTMLElement, text: string): void {
  if (!md) {
    node.textContent = text;
    return;
  }
  node.innerHTML = md.render(text);
  for (const pre of node.querySelectorAll("pre")) {
    const copy = el("button", "copy", "Copy");
    const source = pre.textContent ?? "";
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(source);
        copy.textContent = "Copied";
      } catch {
        copy.textContent = "Select the text to copy";
      }
    });
    pre.before(copy);
  }
}

export function note(text: string): void {
  messages().append(el("div", "note", text));
  scroll();
}

export function line(role: "user" | "assistant" | "error", text: string, by?: string): HTMLElement {
  $("empty").hidden = true;
  const article = el("article", role);
  let content: HTMLElement = article;
  if (role === "assistant") {
    const speaker = el("div", "speaker row");
    speaker.append(icon("logo"), "Claude");
    if (by) speaker.append(el("small", "", `· ${by}`));
    content = el("div", "markdown");
    article.append(speaker, content);
    if (text) format(content, text);
  } else article.textContent = text;
  messages().append(article);
  scroll();
  return content;
}

function paint(): void {
  frame = 0;
  for (const block of blocks.values())
    if (block.dirty) {
      format(block.node, block.text);
      block.dirty = false;
    }
  scroll();
}

export function delta(key: string, text: string, by?: string): void {
  let block = blocks.get(key);
  if (!block) {
    block = { text: "", node: line("assistant", "", by), dirty: false };
    blocks.set(key, block);
  }
  block.text += text;
  block.dirty = true;
  if (!frame) frame = requestAnimationFrame(paint);
  setStatus("Responding…");
}

export function hasReply(): boolean {
  return blocks.size > 0;
}

function describe(input: ToolInputView | undefined): string {
  if (!input) return "";
  for (const value of [input.command, input.file_path, input.pattern, input.path])
    if (typeof value === "string") return value;
  return "";
}

export function pretty(input: ToolInputView | undefined): string {
  if (!input) return "";
  if (typeof input.command === "string") return input.command;
  if (typeof input.file_path === "string" && typeof input.content === "string")
    return `${input.file_path}\n\n${input.content}`;
  if (typeof input.file_path === "string" && typeof input.old_string === "string" && typeof input.new_string === "string")
    return [
      input.file_path + (input.replace_all ? " · Replace all" : ""),
      "",
      input.old_string
        .split("\n")
        .map((x) => `- ${x}`)
        .join("\n"),
      input.new_string
        .split("\n")
        .map((x) => `+ ${x}`)
        .join("\n"),
    ].join("\n");
  return JSON.stringify(input, null, 2);
}

export function tool(update: ToolUpdate): void {
  let entry = tools.get(update.id);
  if (!entry) {
    const box = el("details", "tool");
    const summary = el("summary", "row");
    entry = { box, title: el("b"), info: el("span", "cut grow"), badge: el("small"), body: el("pre") };
    summary.append(icon("code"), entry.title, entry.info, entry.badge);
    box.append(summary, entry.body);
    messages().append(box);
    tools.set(update.id, entry);
  }
  if (update.name) entry.title.textContent = update.name;
  if (update.input) {
    const input = update.input as ToolInputView;
    entry.info.textContent = describe(input);
    entry.body.textContent = pretty(input);
  }
  if (update.output) entry.body.textContent += `\n\n${update.output}`;
  entry.badge.textContent = update.state;
  entry.box.dataset.state = update.state;
  setStatus(`${update.state} · ${entry.title.textContent ?? ""}`);
  scroll();
}

export function finishTurn(): void {
  if (frame) {
    cancelAnimationFrame(frame);
    paint();
  }
  for (const t of tools.values())
    if (!["Completed", "Failed"].includes(t.badge.textContent ?? "")) {
      t.badge.textContent = "Ended";
      t.box.dataset.state = "Ended";
    }
}

export function startTurn(): void {
  blocks.clear();
  tools.clear();
  follow = true;
}

export function clearFeed(): void {
  blocks.clear();
  tools.clear();
  messages().replaceChildren();
}

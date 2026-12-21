import type { FeedItem } from "../src/panel/protocol";
import type { ToolUpdate } from "../src/runner/turn-events";
import { $, el } from "./dom";
import { shortTime } from "./format";
import { renderMarkdown } from "./markdown";
import { state } from "./state";
import { setStatus } from "./status";
import { Turn } from "./turn";

interface Block {
  node: HTMLElement;
  text: string;
  dirty: boolean;
}

const LONG_PROMPT = 900;

const blocks = new Map<string, Block>();
const turns = new WeakMap<Node, Turn>();
const feed = () => $("feed");
const messages = () => $("messages");
let current: Turn | undefined;
let account = "";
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

function noteNode(text: string): HTMLElement {
  return el("div", "note", text);
}

function promptNode(text: string, time?: number, images: HTMLElement[] = []): HTMLElement {
  const wrap = el("div", "prompt");
  const article = el("article", "user", text);
  if (images.length) {
    const strip = el("div", "thumbs");
    strip.append(...images);
    wrap.append(strip);
  }
  if (text) wrap.append(article);
  if (text.length > LONG_PROMPT) {
    article.classList.add("long");
    const more = el("button", "more", "Show more");
    more.addEventListener("click", () => {
      more.textContent = article.classList.toggle("long") ? "Show more" : "Show less";
    });
    wrap.append(more);
  }
  if (time) wrap.append(el("small", "time", shortTime(time)));
  return wrap;
}

function newTurn(by?: string): Turn {
  const turn = new Turn(by);
  turns.set(turn.node, turn);
  return turn;
}

function add(node: HTMLElement): void {
  $("empty").hidden = true;
  messages().append(node);
  scroll();
}

function live(): Turn {
  if (!current) {
    current = newTurn(state.profiles.length > 1 ? account : undefined);
    add(current.node);
  }
  return current;
}

export function note(text: string): void {
  messages().append(noteNode(text));
  scroll();
}

export function prompt(text: string, images: HTMLElement[]): void {
  add(promptNode(text, Date.now(), images));
}

export function failure(text: string): void {
  add(el("article", "error", text));
}

export function reply(text: string): void {
  live().text(text);
  scroll();
}

export function thinking(): void {
  live().thinking("");
  setStatus("Thinking…");
  scroll();
}

function paint(): void {
  frame = 0;
  for (const block of blocks.values())
    if (block.dirty) {
      renderMarkdown(block.node, block.text);
      block.dirty = false;
    }
  scroll();
}

export function delta(key: string, text: string): void {
  let block = blocks.get(key);
  if (!block) {
    block = Object.assign(live().text(""), { dirty: false });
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

export function tool(update: ToolUpdate): void {
  const step = live().tool(update);
  setStatus(`${update.state} · ${step.label}`);
  scroll();
}

export function startTurn(by: string): void {
  blocks.clear();
  current = undefined;
  account = by;
  follow = true;
}

export function finishTurn(ms?: number): void {
  if (frame) {
    cancelAnimationFrame(frame);
    paint();
  }
  current?.finish(ms);
  current = undefined;
  scroll();
}

function build(items: FeedItem[]): HTMLElement[] {
  const nodes: HTMLElement[] = [];
  let turn: Turn | undefined;
  const open = () => {
    if (!turn) {
      turn = newTurn();
      nodes.push(turn.node);
    }
    return turn;
  };
  const close = () => {
    turn?.finish();
    turn = undefined;
  };
  for (const item of items) {
    if (item.kind === "text") open().text(item.text);
    else if (item.kind === "thinking") open().thinking(item.text);
    else if (item.kind === "tool") open().tool(item.tool);
    else {
      close();
      const { images = 0 } = item.kind === "user" ? item : {};
      const badge = images ? [el("span", "badge", `${images} image${images === 1 ? "" : "s"}`)] : [];
      nodes.push(item.kind === "user" ? promptNode(item.text, item.time, badge) : noteNode(item.text));
    }
  }
  close();
  return nodes;
}

export function showHistory(items: FeedItem[], earlier: boolean): void {
  const box = messages();
  const nodes = build(items);
  if (!earlier) {
    box.replaceChildren(...(nodes.length ? nodes : [noteNode("Nothing to show in this part. Claude still resumes the saved session.")]));
    scroll(true);
    return;
  }
  follow = false;
  const f = feed();
  const [top, height] = [f.scrollTop, f.scrollHeight];
  const last = nodes.at(-1);
  const first = box.firstChild;
  const before = last && turns.get(last);
  const after = first && turns.get(first);
  if (first && before && after) {
    before.absorb(after);
    first.remove();
  }
  box.prepend(...nodes);
  f.scrollTop = top + f.scrollHeight - height;
}

export function clearFeed(): void {
  blocks.clear();
  current = undefined;
  messages().replaceChildren();
}

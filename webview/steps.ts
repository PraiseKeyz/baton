import type { FileDiff } from "../src/runner/tool-result";
import type { ToolInput } from "../src/runner/cli-events";
import { ENTER_PLAN_TOOL, PLAN_TOOL, QUESTION_TOOL } from "../src/runner/modes";
import type { ToolUpdate } from "../src/runner/turn-events";
import { emit } from "./bridge";
import { diffCounts, proposedDiff, renderDiff } from "./diff";
import { el } from "./dom";
import { renderMarkdown } from "./markdown";
import { readQuestions } from "./questions";
import { state } from "./state";

export interface ToolInputView {
  command?: unknown;
  description?: unknown;
  file_path?: unknown;
  pattern?: unknown;
  path?: unknown;
  query?: unknown;
  url?: unknown;
  content?: unknown;
  old_string?: unknown;
  new_string?: unknown;
  replace_all?: unknown;
  plan?: unknown;
}

const DONE = ["Completed", "Failed", "Ended"];
const LONG_LINES = 6;
const LONG_TEXT = 480;

const text = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);

export function relativePath(path: string): string {
  const root = state.root;
  if (!root || !path.startsWith(root)) return path;
  return path.slice(root.length).replace(/^[\\/]/, "") || path;
}

export function fileLink(path: string, line?: number): HTMLButtonElement {
  const shown = relativePath(path);
  const link = el("button", "file", shown.split(/[\\/]/).pop() || shown);
  link.title = `Open ${shown}`;
  link.addEventListener("click", (event) => {
    event.stopPropagation();
    emit({ type: "openFile", path, line });
  });
  return link;
}

export function inputDiff(input: ToolInputView): FileDiff | undefined {
  const [before, after, content] = [text(input.old_string), text(input.new_string), text(input.content)];
  if (before !== undefined && after !== undefined) return proposedDiff(before, after);
  if (content !== undefined) return proposedDiff("", content);
  return undefined;
}

const TOOL_NAMES: Record<string, string> = {
  [QUESTION_TOOL]: "Question",
  [PLAN_TOOL]: "Plan",
  [ENTER_PLAN_TOOL]: "Started planning",
};

function toolName(name: string): string {
  if (TOOL_NAMES[name]) return TOOL_NAMES[name];
  const mcp = /^mcp__(.+?)__(.+)$/.exec(name);
  return mcp ? mcp[2].replaceAll("_", " ") : name;
}

function summarize(input: ToolInputView): string {
  for (const value of [input.description, input.pattern, input.query, input.url, input.path]) {
    const found = text(value);
    if (found) return found;
  }
  return "";
}

function expandable(node: HTMLElement, long: boolean): HTMLElement {
  if (!long) return node;
  const wrap = el("div", "clamp");
  const more = el("button", "more", "Show more");
  more.setAttribute("aria-expanded", "false");
  more.addEventListener("click", () => {
    const open = wrap.classList.toggle("open");
    more.textContent = open ? "Show less" : "Show more";
    more.setAttribute("aria-expanded", String(open));
  });
  wrap.append(node, more);
  return wrap;
}

function panel(label: string, value: string): HTMLElement {
  const row = el("div", "io");
  const body = el("pre", "", value);
  row.append(el("span", "io-label", label), expandable(body, value.split("\n").length > LONG_LINES || value.length > LONG_TEXT));
  return row;
}

export class ToolStep {
  readonly node = el("div", "step tool");
  private readonly head = el("div", "head");
  private readonly body = el("div", "detail");
  private name = "";
  private input: ToolInputView = {};
  private output = "";
  private diff: FileDiff | undefined;
  private answers: Record<string, string> = {};
  private status = "";

  constructor() {
    this.node.append(this.head, this.body);
  }

  get label(): string {
    return toolName(this.name);
  }

  get change(): { path: string; added: number; removed: number } | undefined {
    const path = text(this.input.file_path);
    const diff = this.status === "Completed" ? (this.diff ?? inputDiff(this.input)) : undefined;
    return path && diff ? { path, added: diff.added, removed: diff.removed } : undefined;
  }

  update(update: ToolUpdate): void {
    if (update.name) this.name = update.name;
    if (update.input) this.input = update.input as ToolInputView;
    if (update.output) this.output = update.output;
    if (update.diff) this.diff = update.diff;
    if (update.answers) this.answers = update.answers;
    this.status = update.state;
    this.render();
  }

  end(): void {
    if (DONE.includes(this.status)) return;
    this.status = "Ended";
    this.render();
  }

  private render(): void {
    this.node.dataset.state = DONE.includes(this.status) ? this.status : "Running";
    this.node.dataset.tool = this.name;
    const path = text(this.input.file_path);
    const diff = this.diff ?? inputDiff(this.input);
    this.head.replaceChildren(el("b", "", this.label));
    if (path) this.head.append(fileLink(path, this.diff?.hunks[0]?.start));
    else this.head.append(el("span", "about", summarize(this.input)));
    if (diff) this.head.append(diffCounts(diff.added, diff.removed));
    const declined = this.name === QUESTION_TOOL ? "Skipped" : this.name === PLAN_TOOL ? "Not approved" : "Failed";
    if (this.status !== "Completed")
      this.head.append(el("small", "", this.status === "Failed" ? declined : this.status));
    this.body.replaceChildren(...this.details(diff));
    this.body.hidden = !this.body.childNodes.length;
  }

  private conversation(): HTMLElement[] {
    if (this.name === QUESTION_TOOL)
      return readQuestions(this.input as ToolInput).map(({ question }) => {
        const row = el("div", "asked");
        const skipped = this.status === "Failed" ? "Skipped" : "";
        row.append(el("span", "", question), el("b", "", this.answers[question] ?? skipped));
        return row;
      });
    const plan = this.name === PLAN_TOOL ? text(this.input.plan) : undefined;
    if (!plan) return [];
    const body = el("div", "planned markdown");
    renderMarkdown(body, plan);
    return [expandable(body, plan.length > LONG_TEXT || plan.split("\n").length > LONG_LINES)];
  }

  private details(diff: FileDiff | undefined): HTMLElement[] {
    if (TOOL_NAMES[this.name]) return this.conversation();
    const failed = this.status === "Failed" && this.output ? [panel("ERR", this.output)] : [];
    if (diff) {
      const count = diff.hunks.reduce((sum, hunk) => sum + hunk.lines.length, 0);
      return count ? [expandable(renderDiff(diff), count > 12), ...failed] : failed;
    }
    if (failed.length && !text(this.input.command)) return failed;
    if (this.name === "Read") return [];
    const command = text(this.input.command);
    const parts: HTMLElement[] = [];
    if (command) parts.push(panel("IN", command));
    if (failed.length) parts.push(...failed);
    else if (this.output.trim()) parts.push(panel("OUT", this.output.trimEnd()));
    return parts;
  }
}

export function renderRequest(input: ToolInputView): Node[] {
  const command = text(input.command);
  if (command) return [el("pre", "", command)];
  const path = text(input.file_path);
  const diff = inputDiff(input);
  if (path && diff) {
    const head = el("div", "head");
    head.append(el("span", "path", relativePath(path)), diffCounts(diff.added, diff.removed));
    if (input.replace_all) head.append(el("small", "", "Replaces every match"));
    return [head, renderDiff(diff)];
  }
  return [el("pre", "", JSON.stringify(input, null, 2))];
}

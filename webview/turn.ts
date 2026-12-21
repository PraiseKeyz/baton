import type { ToolUpdate } from "../src/runner/turn-events";
import { diffCounts } from "./diff";
import { copyButton, el, initials } from "./dom";
import { seconds } from "./format";
import { renderMarkdown } from "./markdown";
import { fileLink, ToolStep } from "./steps";

const SHOWN_FILES = 6;

const plural =(count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export class Turn {
  readonly node = el("section", "turn");
  private readonly steps = el("div", "steps");
  private readonly foot = el("div", "summary");
  private readonly tools: ToolStep[] = [];
  private readonly byId = new Map<string, ToolStep>();
  private replies: { text: string }[] = [];

  constructor(account?: string) {
    if (account) {
      const speaker = el("div", "speaker row");
      speaker.append(el("span", "avatar small", initials(account)), el("span", "cut", account));
      this.node.append(speaker);
    }
    this.foot.hidden = true;
    this.node.append(this.steps, this.foot);
  }

  text(value: string): { node: HTMLElement; text: string } {
    const node = el("div", "step reply markdown");
    const reply = { node, text: value };
    if (value) renderMarkdown(node, value);
    this.replies.push(reply);
    this.append(node);
    return reply;
  }

  thinking(value: string): void {
    const last = this.steps.lastElementChild;
    if (last?.classList.contains("thinking") && !value) return;
    if (!value) {
      this.append(el("div", "step thinking", "Thinking"));
      return;
    }
    const box = el("details", "step thinking");
    box.append(el("summary", "", "Thinking"), el("div", "thought", value));
    if (last?.classList.contains("thinking") && last.tagName === "DIV") last.remove();
    this.append(box);
  }

  tool(update: ToolUpdate): ToolStep {
    let step = this.byId.get(update.id);
    if (!step) {
      step = new ToolStep();
      this.byId.set(update.id, step);
      this.tools.push(step);
      this.append(step.node);
    }
    step.update(update);
    return step;
  }

  absorb(later: Turn): void {
    this.steps.append(...later.steps.childNodes);
    this.tools.push(...later.tools);
    this.replies.push(...later.replies);
    this.finish();
  }

  finish(ms?: number): void {
    for (const step of this.tools) step.end();
    const files = new Map<string, { added: number; removed: number }>();
    for (const { change } of this.tools) {
      if (!change) continue;
      const total = files.get(change.path) ?? { added: 0, removed: 0 };
      files.set(change.path, { added: total.added + change.added, removed: total.removed + change.removed });
    }
    const facts = el("div", "facts");
    const parts: string[] = [];
    if (this.tools.length) parts.push(plural(this.tools.length, "step"));
    if (files.size) parts.push(`${plural(files.size, "file")} changed`);
    if (ms !== undefined) parts.push(seconds(ms));
    facts.append(el("span", "", parts.join(" · ")));
    if (files.size) {
      const all = [...files.values()];
      facts.append(
        diffCounts(
          all.reduce((sum, f) => sum + f.added, 0),
          all.reduce((sum, f) => sum + f.removed, 0),
        ),
      );
    }
    const last = this.replies.at(-1);
    if (last) facts.append(copyButton("Copy reply", () => last.text));
    this.foot.replaceChildren(facts);
    if (files.size) {
      const list = el("div", "files");
      for (const [path, { added, removed }] of files) {
        const item = el("span", "changed");
        item.append(fileLink(path), diffCounts(added, removed));
        item.hidden = list.childElementCount >= SHOWN_FILES;
        list.append(item);
      }
      const extra = files.size - SHOWN_FILES;
      if (extra > 0) {
        const all = el("button", "all", `${extra} more`);
        all.addEventListener("click", () => {
          for (const item of list.children) (item as HTMLElement).hidden = false;
          all.remove();
        });
        list.append(all);
      }
      this.foot.append(list);
    }
    this.foot.hidden = !parts.length && !last;
    this.steps.querySelector(".final")?.classList.remove("final");
    const replies = this.steps.querySelectorAll(".reply");
    replies[replies.length - 1]?.classList.add("final");
  }

  private append(node: HTMLElement): void {
    this.steps.append(node);
  }
}

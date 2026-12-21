import type { FileDiff } from "../src/runner/tool-result";
import { el } from "./dom";

const lines = (text: string) => (text ? text.replace(/\n$/, "").split("\n") : []);

export function proposedDiff(before: string, after: string): FileDiff {
  const old = lines(before);
  const next = lines(after);
  let head = 0;
  while (head < old.length && head < next.length && old[head] === next[head]) head++;
  let tail = 0;
  while (tail < old.length - head && tail < next.length - head && old[old.length - 1 - tail] === next[next.length - 1 - tail])
    tail++;
  const removed = old.slice(head, old.length - tail);
  const added = next.slice(head, next.length - tail);
  return {
    added: added.length,
    removed: removed.length,
    hunks: [
      {
        start: 0,
        lines: [
          ...old.slice(0, head).map((l) => ` ${l}`),
          ...removed.map((l) => `-${l}`),
          ...added.map((l) => `+${l}`),
          ...old.slice(old.length - tail).map((l) => ` ${l}`),
        ],
      },
    ],
  };
}

export function diffCounts(added: number, removed: number): HTMLElement {
  const node = el("span", "counts");
  if (added) node.append(el("span", "plus", `+${added}`));
  if (removed) node.append(el("span", "minus", `−${removed}`));
  return node;
}

export function renderDiff(diff: FileDiff): HTMLElement {
  const table = el("div", "diff");
  diff.hunks.forEach((hunk, index) => {
    if (index) table.append(el("div", "gap", "⋯"));
    let before = hunk.start;
    let after = hunk.start;
    for (const raw of hunk.lines) {
      const mark = raw[0] ?? " ";
      if (mark === "\\") continue;
      const row = el("div", mark === "+" ? "add" : mark === "-" ? "del" : "same");
      const number = mark === "-" ? before : after;
      const gutter = el("span", "num", hunk.start ? String(number) : "");
      gutter.setAttribute("aria-hidden", "true");
      row.append(gutter, el("span", "mark", mark), el("code", "", raw.slice(1)));
      if (mark !== "+") before++;
      if (mark !== "-") after++;
      table.append(row);
    }
  });
  if (diff.cut) table.append(el("div", "gap", "More changes not shown · open the file to see them all"));
  return table;
}

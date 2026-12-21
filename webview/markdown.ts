import { copyButton } from "./dom";

const md = window.markdownit?.({ html: false, linkify: false, breaks: true }).disable(["image", "link", "autolink"]);

export function renderMarkdown(node: HTMLElement, text: string): void {
  if (!md) {
    node.textContent = text;
    return;
  }
  node.innerHTML = md.render(text);
  for (const pre of node.querySelectorAll("pre")) {
    const source = pre.textContent ?? "";
    pre.before(copyButton("Copy", () => source));
  }
}

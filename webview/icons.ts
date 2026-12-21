const PATHS = {
  logo: "M8.3 19.3 19.3 8.3A2.5 2.5 0 0 0 15.7 4.7L4.7 15.7A2.5 2.5 0 0 0 8.3 19.3Z M8 12.4 11.6 16 M12.4 8 16 11.6",
  panel: "M3 4h18v16H3z M9 4v16",
  plus: "M12 5v14 M5 12h14",
  steps: "M5 6h.01 M5 12h.01 M5 18h.01 M10 6h10 M10 12h10 M10 18h10",
  tab:"M20 12v8H4V5h8 M18 3v6 M15 6h6",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6",
  swap: "M7 7h13l-4-4 M17 17H4l4 4",
  file: "M6 3h8l5 5v13H6z M14 3v5h5",
  folder:"M3 5h7l2 2h9v12H3z",
  refresh: "M20 10a8 8 0 1 0-2 8 M20 4v6h-6",
  user: "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21a8 7 0 0 1 16 0",
  layers: "M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5",
  code: "M7 7l-5 5 5 5 M17 7l5 5-5 5 M14 4l-4 16",
  plan: "M3 6l2 2 4-5 M12 6h9 M3 16l2 2 4-5 M12 16h9",
  arrow: "M12 20V4 M5 11l7-7 7 7",
  close: "M6 6l12 12 M18 6 6 18",
  terminal: "M4 17l6-5-6-5 M12 19h8",
  chevron: "M6 9l6 6 6-6",
  check: "M5 12l5 5L20 7",
  edit: "M4 20h4L20 8l-4-4L4 16z",
  trash: "M4 7h16 M10 11v6 M14 11v6 M6 7l1 13h10l1-13 M9 7V4h6v3",
  login: "M10 17l5-5-5-5 M15 12H3 M14 4h6v16h-6",
  alert: "M12 9v4 M12 17h.01 M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  paperclip: "M21 11l-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7",
} as const;

export type IconName = keyof typeof PATHS;

export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const path = document.createElementNS(svg.namespaceURI, "path");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  if (name === "logo") svg.setAttribute("class", "logo");
  path.setAttribute("d", PATHS[name]);
  svg.append(path);
  return svg;
}

export function hydrateIcons(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>("[data-icon]").forEach((node) => {
    const name = node.dataset.icon as IconName;
    if (!(name in PATHS)) return;
    const svg = icon(name);
    if (node.tagName === "I") node.replaceWith(svg);
    else node.append(svg);
    delete node.dataset.icon;
  });
}

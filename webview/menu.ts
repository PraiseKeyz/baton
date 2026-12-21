import { $ } from "./dom";

export interface Menu {
  close(): void;
  readonly open: boolean;
}

export function bindMenu(buttonId: string, menuId: string, render: (menu: HTMLElement) => void): Menu {
  const button = $<HTMLButtonElement>(buttonId);
  const menu = $(menuId);
  const close = () => {
    menu.hidden = true;
    button.setAttribute("aria-expanded", "false");
  };
  button.addEventListener("click", () => {
    if (!menu.hidden) return close();
    render(menu);
    menu.hidden = false;
    button.setAttribute("aria-expanded", "true");
    menu.querySelector<HTMLButtonElement>("button[aria-checked='true'], button")?.focus();
  });
  document.addEventListener("click", (event) => {
    const path = event.composedPath();
    if (!menu.hidden && !path.includes(menu) && !path.includes(button)) close();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || menu.hidden) return;
    event.stopImmediatePropagation();
    close();
    button.focus();
  });
  return {
    close,
    get open() {
      return !menu.hidden;
    },
  };
}

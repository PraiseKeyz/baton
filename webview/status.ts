import { $ } from "./dom";

export function setStatus(text: string): void {
  $("status").textContent = text;
}

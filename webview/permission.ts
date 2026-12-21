import type { PermissionRequest } from "../src/runner/turn-events";
import { emit } from "./bridge";
import { $ } from "./dom";
import { state } from "./state";
import { setStatus } from "./status";
import { renderRequest, type ToolInputView } from "./steps";

const requests = new Map<string, PermissionRequest>();

function warning(name: string): string {
  if (name === "Bash") return "Commands can change files and use the network.";
  if (name === "Edit" || name === "Write") return "Review the proposed file change.";
  return "Review the requested file access.";
}

function render(): void {
  const request = requests.values().next().value;
  $("review").hidden = !request;
  if (!request) return;
  setStatus("Waiting for your permission");
  $("operation").textContent = `Allow ${request.name} in ${state.folder}?`;
  $("payload").replaceChildren(...renderRequest(request.input as ToolInputView));
  $("payload").scrollTop = 0;
  $("warning").textContent = warning(request.name);
  const allow = $<HTMLButtonElement>("allow");
  const deny = $<HTMLButtonElement>("deny");
  for (const button of [allow, deny]) {
    button.disabled = false;
    button.onclick = () => {
      allow.disabled = deny.disabled = true;
      emit({ type: "decision", token: request.token, allow: button === allow });
    };
  }
}

export function addRequest(request: PermissionRequest): void {
  requests.set(request.token, request);
  if (requests.size === 1) render();
}

export function dismissRequest(token: string): void {
  requests.delete(token);
  render();
}

export function clearRequests(): void {
  requests.clear();
  render();
}

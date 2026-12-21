import { PLAN_TOOL, QUESTION_TOOL } from "../src/runner/modes";
import type { DecisionReply, PermissionRequest } from "../src/runner/turn-events";
import { emit } from "./bridge";
import { modeNote } from "./composer";
import { $, el } from "./dom";
import { renderMarkdown } from "./markdown";
import { persist } from "./persist";
import { questionForm } from "./questions";
import { state } from "./state";
import { setStatus } from "./status";
import { renderRequest, type ToolInputView } from "./steps";

interface Review {
  title: string;
  status: string;
  warning: string;
  allow: string;
  deny: string;
  nodes: Node[];
  ready?: () => boolean;
  reply?: (allow: boolean) => DecisionReply;
  allowed?: () => void;
}

const requests = new Map<string, PermissionRequest>();

function warning(name: string): string {
  if (name === "Bash") return "Commands can change files and use the network.";
  if (name === "Edit" || name === "Write") return "Review the proposed file change.";
  return "Review the requested file access.";
}

function leavePlanMode(): void {
  const mode = $<HTMLSelectElement>("mode");
  if (mode.value !== "plan") return;
  mode.value = "ask";
  modeNote();
  persist();
}

function questionReview(request: PermissionRequest): Review {
  const form = questionForm(request.input, () => {
    $<HTMLButtonElement>("allow").disabled = !form.answers();
  });
  return {
    title: "Claude has a question",
    status: "Waiting for your answer",
    warning: "",
    allow: "Answer",
    deny: "Skip",
    nodes: [form.node],
    ready: () => Boolean(form.answers()),
    reply: () => ({ answers: form.answers() }),
  };
}

function planReview(request: PermissionRequest): Review {
  const plan = el("div", "plan markdown");
  renderMarkdown(plan, typeof request.input.plan === "string" ? request.input.plan : "Claude's plan is in its reply above.");
  const feedback = el("textarea", "feedback");
  feedback.rows = 2;
  feedback.placeholder = "What should change? (optional)";
  feedback.setAttribute("aria-label", "What should change in the plan");
  return {
    title: "Review Claude's plan",
    status: "Waiting for you to review the plan",
    warning: "Nothing has been changed yet. After you approve, Claude starts the work with your permission rules.",
    allow: "Approve plan",
    deny: "Keep planning",
    nodes: [plan, feedback],
    reply: (allow) => {
      const text = feedback.value.trim();
      return allow || !text ? {} : { feedback: `The user wants changes to the plan before you start: ${text}` };
    },
    allowed: leavePlanMode,
  };
}

function toolReview(request: PermissionRequest): Review {
  return {
    title: `Allow ${request.name} in ${state.folder}?`,
    status: "Waiting for your permission",
    warning: warning(request.name),
    allow: "Allow once",
    deny: "Deny",
    nodes: renderRequest(request.input as ToolInputView),
  };
}

function describe(request: PermissionRequest): Review {
  if (request.name === QUESTION_TOOL) return questionReview(request);
  if (request.name === PLAN_TOOL) return planReview(request);
  return toolReview(request);
}

function render(): void {
  const request = requests.values().next().value;
  $("review").hidden = !request;
  if (!request) return;
  const review = describe(request);
  $("review").classList.toggle("roomy", request.name === QUESTION_TOOL || request.name === PLAN_TOOL);
  setStatus(review.status);
  $("operation").textContent = review.title;
  $("payload").replaceChildren(...review.nodes);
  $("review").scrollTop = 0;
  $("warning").textContent = review.warning;
  const allow = $<HTMLButtonElement>("allow");
  const deny = $<HTMLButtonElement>("deny");
  allow.textContent = review.allow;
  deny.textContent = review.deny;
  allow.disabled = review.ready ? !review.ready() : false;
  deny.disabled = false;
  for (const button of [allow, deny])
    button.onclick = () => {
      const allowed = button === allow;
      allow.disabled = deny.disabled = true;
      emit({ type: "decision", token: request.token, allow: allowed, ...review.reply?.(allowed) });
      if (allowed) review.allowed?.();
    };
}

export function addRequest(request: PermissionRequest): void {
  requests.set(request.token, request);
  if (requests.size === 1) render();
}

export function dismissRequest(token: string): void {
  const first = requests.keys().next().value === token;
  requests.delete(token);
  if (first) render();
}

export function clearRequests(): void {
  requests.clear();
  render();
}

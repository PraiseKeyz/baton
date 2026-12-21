import type { ToolInput } from "../src/runner/cli-events";
import { el } from "./dom";

export interface QuestionForm {
  node: HTMLElement;
  answers(): Record<string, string> | undefined;
}

interface Option {
  label: string;
  description: string;
}

interface Question {
  question: string;
  header: string;
  multiple: boolean;
  options: Option[];
}

const OTHER = "Something else";
const text = (value: unknown): string => (typeof value === "string" ? value : "");

export function readQuestions(input: ToolInput): Question[] {
  if (!Array.isArray(input.questions)) return [];
  return input.questions
    .filter((q) => q && typeof q === "object" && text(q.question))
    .map((q) => ({
      question: text(q.question),
      header: text(q.header),
      multiple: q.multiSelect === true,
      options: (Array.isArray(q.options) ? q.options : [])
        .map((o: { label?: unknown; description?: unknown }) => ({ label: text(o?.label), description: text(o?.description) }))
        .filter((o: Option) => o.label),
    }));
}

function field(question: Question, index: number, changed: () => void): { node: HTMLElement; answer(): string } {
  const node = el("fieldset", "question");
  const legend = el("legend");
  if (question.header) legend.append(el("small", "", question.header));
  legend.append(el("span", "", question.question));
  node.append(legend);
  const inputs: HTMLInputElement[] = [];
  const own = el("input", "own");
  const add = (option: Option): HTMLInputElement => {
    const row = el("label", "choice");
    const input = el("input");
    input.type = question.multiple ? "checkbox" : "radio";
    input.name = `question-${index}`;
    input.value = option.label;
    input.addEventListener("change", () => {
      own.hidden = !other.checked;
      if (input === other && other.checked) own.focus();
      changed();
    });
    const body = el("span", "grow");
    body.append(el("span", "", option.label));
    if (option.description) body.append(el("small", "", option.description));
    row.append(input, body);
    node.append(row);
    inputs.push(input);
    return input;
  };
  for (const option of question.options) add(option);
  const other = add({ label: OTHER, description: "" });
  own.type = "text";
  own.hidden = true;
  own.placeholder = "Type your answer";
  own.setAttribute("aria-label", `Your answer to: ${question.question}`);
  own.addEventListener("input", changed);
  node.append(own);
  return {
    node,
    answer() {
      const picked = inputs.filter((i) => i.checked).map((i) => (i === other ? own.value.trim() : i.value));
      return picked.every(Boolean) ? picked.join(", ") : "";
    },
  };
}

export function questionForm(input: ToolInput, changed: () => void): QuestionForm {
  const node = el("div");
  const questions = readQuestions(input);
  const fields = questions.map((question, index) => field(question, index, changed));
  node.append(...fields.map((f) => f.node));
  return {
    node,
    answers() {
      const given = fields.map((f) => f.answer());
      return given.every(Boolean) ? Object.fromEntries(questions.map((q, i) => [q.question, given[i]])) : undefined;
    },
  };
}

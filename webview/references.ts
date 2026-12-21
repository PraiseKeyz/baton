import type { Reference } from "../src/panel/reference";

function fence(text: string): string {
  const longest = Math.max(2, ...Array.from(text.matchAll(/`+/g), (m) => m[0].length));
  const marks = "`".repeat(longest + 1);
  return `${marks}\n${text}\n${marks}`;
}

export function describeReference(reference: Reference): string {
  const name = `Project ${reference.folder ? "folder" : "file"}: ${JSON.stringify(reference.path)}`;
  if (!reference.lines) return name;
  const [first, last] = reference.lines;
  const where = first === last ? `line ${first}` : `lines ${first}-${last}`;
  if (reference.snippet === undefined) return `${name}, ${where}`;
  return `${name}, ${where}, with unsaved changes:\n${fence(reference.snippet)}`;
}

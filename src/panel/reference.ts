import { isAbsolute, relative, sep } from "node:path";

export interface Reference {
  path: string;
  folder?: boolean;
  lines?: [number, number];
  snippet?: string;
}

export interface SelectionRange {
  startLine: number;
  endLine: number;
  endCharacter: number;
}

export function projectPath(root: string, file: string): string {
  const path = relative(root, file);
  if (path === ".." || path.startsWith(`..${sep}`) || isAbsolute(path))
    throw new Error("Choose a file inside this project.");
  return path.split(sep).join("/") || ".";
}

export function selectedLines(range: SelectionRange): [number, number] {
  const trailing = range.endCharacter === 0 && range.endLine > range.startLine;
  return [range.startLine + 1, trailing ? range.endLine : range.endLine + 1];
}

export interface FileMatch {
  path: string;
  folder: boolean;
}

function score(path: string, query: string): number {
  if (!query) return path.split("/").length;
  const lower = path.toLowerCase();
  const name = lower.slice(lower.lastIndexOf("/", lower.length - 2) + 1);
  const depth = path.length / 1000;
  if (name.startsWith(query)) return depth;
  if (name.includes(query)) return 1 + depth;
  if (lower.includes(query)) return 2 + depth;
  let at = -1;
  for (const char of query) {
    at = lower.indexOf(char, at + 1);
    if (at < 0) return Number.POSITIVE_INFINITY;
  }
  return 3 + depth;
}

export function rankFiles(files: string[], query: string, limit: number): FileMatch[] {
  const folders = new Set<string>();
  for (const file of files)
    for (let at = file.indexOf("/"); at >= 0; at = file.indexOf("/", at + 1)) folders.add(file.slice(0, at + 1));
  const wanted = query.toLowerCase();
  return [...files.map((path) => ({ path, folder: false })), ...[...folders].map((path) => ({ path, folder: true }))]
    .map((match) => ({ match, rank: score(match.path, wanted) }))
    .filter(({ rank }) => Number.isFinite(rank))
    .sort((a, b) => a.rank - b.rank || a.match.path.localeCompare(b.match.path))
    .slice(0, limit)
    .map(({ match }) => match);
}

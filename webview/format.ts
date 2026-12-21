const DAY = 86_400_000;

export const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);

export type DayGroup = "Today" | "Yesterday" | "Previous 7 days" | "Earlier";

function startOfToday(): number {
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}

export function dayGroup(time: number): DayGroup {
  const diff = (startOfToday() - time) / DAY;
  if (diff <= 0) return "Today";
  if (diff <= 1) return "Yesterday";
  if (diff <= 7) return "Previous 7 days";
  return "Earlier";
}

export function shortTime(time: number): string {
  const date = new Date(time);
  if (dayGroup(time) === "Today")
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

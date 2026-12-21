import type { ProfileState } from "../profiles/types";
import type { PermissionMode } from "../runner/args";
import type { PermissionRequest, ToolUpdate } from "../runner/turn-events";
import type { HistoryTurn } from "../sessions/history";
import type { Reference } from "./reference";

export interface ProfileView {
  id: string;
  label: string;
  isDefault: boolean;
  state: ProfileState | "checking";
  email?: string;
  orgName?: string;
  plan?: string;
  message?: string;
}

export interface SessionView {
  id: string;
  title: string;
  time: number;
  size: number;
  ownerLabel?: string;
  ownerProfileId?: string;
}

export type ToHost =
  | { type: "ready"; sessionId?: string; profileId?: string }
  | { type: "refresh" }
  | { type: "focus"; focused: boolean }
  | { type: "session"; sessionId: string }
  | { type: "openTab"; sessionId: string }
  | { type: "history"; sessionId: string; before?: number }
  | { type: "attach" }
  | { type: "send"; sessionId: string; profileId: string; text: string; mode: PermissionMode }
  | { type: "stop" }
  | { type: "decision"; token: string; allow: boolean }
  | { type: "selectProfile"; profileId: string }
  | { type: "addAccount" }
  | { type: "signIn"; profileId: string }
  | { type: "renameProfile"; profileId: string }
  | { type: "removeProfile"; profileId: string }
  | { type: "openTerminal"; profileId: string };

export type ToWebview =
  | { kind: "init"; folder: string; root: string; sessionId: string }
  | { kind: "cli"; version: string }
  | { kind: "focus" }
  | { kind: "busy"; busy: boolean }
  | { kind: "profiles"; profiles: ProfileView[]; activeId: string }
  | { kind: "sessions"; sessions: SessionView[] }
  | { kind: "history"; sessionId: string; turns: HistoryTurn[]; cursor: number; earlier: boolean }
  | { kind: "references"; references: Reference[] }
  | { kind: "turnStart"; prompt: string; profileLabel: string; switched: boolean }
  | { kind: "turnEnd"; sessionId: string; reply: string; durationMs?: number }
  | { kind: "model"; model: string; mode: string }
  | { kind: "mode"; mode: string }
  | { kind: "activity"; text: string }
  | { kind: "delta"; block: string; text: string }
  | { kind: "tool"; tool: ToolUpdate }
  | { kind: "permission"; request: PermissionRequest }
  | { kind: "dismiss"; token: string }
  | { kind: "error"; message: string; limitReached?: boolean; turnFailed?: boolean }
  | { kind: "notice"; text: string }
  | { kind: "showAccounts" };

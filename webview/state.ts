import type { ModelSelection, ProfileView, SessionView } from "../src/panel/protocol";
import type { ModelChoice, SlashCommand } from "../src/runner/capabilities";

export const state = {
  models: [] as ModelChoice[],
  commands: [] as SlashCommand[],
  selection: { model: "", effort: "" } as ModelSelection,
  sessions: [] as SessionView[],
  profiles: [] as ProfileView[],
  activeProfile: "",
  sessionId: "",
  folder: "Workspace",
  root: "",
  busy: false,
  sending: false,
  submitted: false,
  model: "",
  lastPrompt: "",
  started: 0,
  cursor: 0,
  limitedProfile: "",
};

export function activeProfile(): ProfileView | undefined {
  return state.profiles.find((p) => p.id === state.activeProfile);
}

export function currentSession(): SessionView | undefined {
  return state.sessions.find((s) => s.id === state.sessionId);
}

import type { ToWebview } from "../src/panel/protocol";
import { onPreviewEmit } from "./bridge";
import { setStatus } from "./status";

const HOUR = 3_600_000;

export function startPreview(update: (message: ToWebview) => void): void {
  onPreviewEmit((message) => {
    if (message.type === "selectProfile") {
      update({ kind: "profiles", profiles: PROFILES, activeId: message.profileId });
      return;
    }
    setStatus("Preview only · Open Baton in VS Code to use Claude");
  });
  update({ kind: "init", folder: "Example project", root: "", sessionId: "" });
  update({ kind: "busy", busy: false });
  update({ kind: "profiles", profiles: PROFILES, activeId: "work" });
  update({
    kind: "capabilities",
    profileId: "work",
    models: [
      { value: "default", name: "Default", description: "Recommended for your plan", efforts: ["low", "medium", "high"] },
      { value: "opus", name: "Opus", description: "For complex work", efforts: ["low", "medium", "high"] },
    ],
    commands: [{ name: "compact", description: "Summarize the conversation to free up space", hint: "" }],
  });
  update({
    kind: "sessions",
    sessions: [
      ["Review authentication flow", 0.5, "work"],
      ["Plan the dashboard redesign", 15, "personal"],
      ["Fix search pagination", 40, "work"],
      ["Update email templates", 70, undefined],
    ].map(([title, hours, owner], i) => ({
      id: `example-${i}`,
      title: String(title),
      time: Date.now() - Number(hours) * HOUR,
      size: 380_000 * (i + 1),
      ownerProfileId: owner === undefined ? undefined : String(owner),
      ownerLabel: owner === "personal" ? "Personal" : owner === "work" ? "Work" : undefined,
    })),
  });
}

const PROFILES = [
  { id: "default", label: "Default", isDefault: true, state: "signedOut" as const },
  {
    id: "work",
    label: "Work",
    isDefault: false,
    state: "signedIn" as const,
    email: "you@company.example",
    orgName: "Company",
    plan: "max",
  },
  {
    id: "personal",
    label: "Personal",
    isDefault: false,
    state: "signedIn" as const,
    email: "you@example.com",
    orgName: "Personal",
    plan: "pro",
  },
];

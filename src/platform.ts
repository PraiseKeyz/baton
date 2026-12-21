import { join } from "node:path";

export type Platform = "darwin" | "linux" | "win32";

export interface PlatformPaths {
  cliName: string;
  extraPathDirs: string[];
  staticCandidates: string[];
}

export function currentPlatform(): Platform {
  if (process.platform === "win32" || process.platform === "darwin") return process.platform;
  return "linux";
}

export function platformPaths(platform: Platform, home: string, env: NodeJS.ProcessEnv): PlatformPaths {
  if (platform === "win32") {
    const localAppData = env.LOCALAPPDATA ?? join(home, "AppData", "Local");
    return {
      cliName: "claude.exe",
      extraPathDirs: [join(home, ".local", "bin")],
      staticCandidates: [
        join(home, ".local", "bin", "claude.exe"),
        join(home, ".claude", "local", "claude.exe"),
        join(localAppData, "Programs", "claude", "claude.exe"),
      ],
    };
  }
  if (platform === "darwin")
    return {
      cliName: "claude",
      extraPathDirs: ["/opt/homebrew/bin", "/usr/local/bin", join(home, ".local", "bin")],
      staticCandidates: [
        join(home, ".local", "bin", "claude"),
        join(home, ".claude", "local", "claude"),
        "/opt/homebrew/bin/claude",
        "/usr/local/bin/claude",
      ],
    };
  return {
    cliName: "claude",
    extraPathDirs: [join(home, ".local", "bin"), "/usr/local/bin", "/usr/bin"],
    staticCandidates: [
      join(home, ".local", "bin", "claude"),
      join(home, ".claude", "local", "claude"),
      "/usr/local/bin/claude",
      "/usr/bin/claude",
    ],
  };
}

export function findEnvKey(env: NodeJS.ProcessEnv, name: string, platform: Platform): string {
  if (platform !== "win32") return name;
  return Object.keys(env).find((key) => key.toUpperCase() === name.toUpperCase()) ?? name;
}

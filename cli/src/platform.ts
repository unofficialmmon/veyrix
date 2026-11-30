import { homedir } from "node:os";
import { join } from "node:path";

export type LinkMode = "symlink" | "junction" | "copy";
export type Mode = "personal" | "work";

/** Windows defaults to junctions because they need no elevation (docs/V2_V0.md). */
export function defaultLinkMode(platform: NodeJS.Platform = process.platform): LinkMode {
  return platform === "win32" ? "junction" : "symlink";
}

/** The user's home. Tests override it with VEYRIX_USER_HOME. */
export function userHome(): string {
  return process.env.VEYRIX_USER_HOME ?? homedir();
}

/** Veyrix's own folder (~/.veyrix). Tests override it with VEYRIX_HOME. */
export function veyrixHome(): string {
  return process.env.VEYRIX_HOME ?? join(userHome(), ".veyrix");
}

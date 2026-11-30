import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { readJson } from "./fsutil.js";
import { SKILL_ID, VeyrixError } from "./library.js";

/** One signal: a file at the project root exists, and optionally contains a string. */
export interface KitRule {
  file: string[];
  contains?: string;
}

/** A named set of Skills and the signals that make it a suggestion. */
export interface Kit {
  schema: 1;
  id: string;
  title: string;
  skills: string[];
  match: KitRule[];
  source?: string;
}

export function readKits(library: string): Kit[] {
  const dir = join(library, "kits");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((n) => n.endsWith(".json")).sort().map((n) => {
    const k = readJson<Kit>(join(dir, n));
    const ok = k && k.schema === 1 && SKILL_ID.test(k.id) && typeof k.title === "string"
      && Array.isArray(k.skills) && k.skills.every((s) => SKILL_ID.test(s)) && Array.isArray(k.match)
      && k.match.every((r) => Array.isArray(r.file) && r.file.length > 0);
    if (!ok) throw new VeyrixError("KIT_INVALID", `Unreadable kit: kits/${n}`, "Fix the kit file in the library.");
    return k;
  });
}

export interface Suggestion {
  kit: Kit;
  matched: boolean;
  /** Human-readable evidence, e.g. "pom.xml: spring-boot". Empty when nothing matched. */
  reason: string;
}

const MAX_READ = 1024 * 1024;

/** Reads only the named files at the project root. Never runs project code. */
export function suggest(projectRoot: string, kits: Kit[]): Suggestion[] {
  const cache = new Map<string, string | null>();
  const text = (name: string): string | null => {
    if (!cache.has(name)) {
      const p = join(projectRoot, name);
      let value: string | null = null;
      try {
        if (statSync(p).isFile()) value = readFileSync(p, "utf8").slice(0, MAX_READ);
      } catch { /* missing */ }
      cache.set(name, value);
    }
    return cache.get(name) ?? null;
  };
  return kits.map((kit) => {
    for (const rule of kit.match) {
      for (const file of rule.file) {
        const body = text(file);
        if (body === null) continue;
        if (rule.contains === undefined) return { kit, matched: true, reason: file };
        if (body.includes(rule.contains)) return { kit, matched: true, reason: `${file}: ${rule.contains.replace(/"/g, "")}` };
      }
    }
    return { kit, matched: false, reason: "" };
  });
}

import { existsSync } from "node:fs";
import { join } from "node:path";

export type AgentId = "claude" | "codex" | "pi" | "opencode" | "zcode" | "antigravity";

export interface Agent {
  id: AgentId;
  name: string;
  /** Path segments of the agent's user folder, relative to the user's home. */
  home: readonly string[];
  /** Project folder this agent scans for Skills when it does not read `.agents/skills`. */
  projectLink?: string;
}

export const AGENTS: readonly Agent[] = [
  { id: "claude", name: "Claude Code", home: [".claude"], projectLink: ".claude/skills" },
  { id: "codex", name: "Codex", home: [".codex"] },
  { id: "pi", name: "Pi", home: [".pi", "agent"] },
  { id: "opencode", name: "OpenCode", home: [".config", "opencode"] },
  // ZCode 0.17 reads .agents/skills (project) and ~/.agents/skills (user) itself; a .zcode/skills link
  // only listed every Skill twice (checked 2026-12-01). Links left from earlier versions are removed.
  { id: "zcode", name: "ZCode", home: [".zcode"] },
  { id: "antigravity", name: "Antigravity", home: [".gemini"] },
];

export function isAgentId(value: string): value is AgentId {
  return AGENTS.some((a) => a.id === value);
}

export function agentById(id: AgentId): Agent {
  const agent = AGENTS.find((a) => a.id === id);
  if (!agent) throw new Error(`Unknown agent: ${id}`);
  return agent;
}

export interface Detection {
  id: AgentId;
  name: string;
  detected: boolean;
  path: string;
}

/** Reports which agent user folders exist. It never runs an agent. */
export function detectAgents(userHome: string): Detection[] {
  return AGENTS.map((a) => {
    const path = join(userHome, ...a.home);
    return { id: a.id, name: a.name, detected: existsSync(path), path };
  });
}

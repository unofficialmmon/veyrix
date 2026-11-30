import { spawnSync } from "node:child_process";
import { VeyrixError } from "./library.js";

export interface GitResult {
  ok: boolean;
  out: string;
  err: string;
}

/** Runs git without a shell. Never prompts: credentials must already work non-interactively. */
export function runGit(cwd: string, args: string[], timeoutMs = 120_000): GitResult {
  const r = spawnSync("git", ["-c", "core.autocrlf=false", ...args], {
    cwd, encoding: "utf8", timeout: timeoutMs,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  });
  if (r.error) return { ok: false, out: "", err: r.error.message };
  return { ok: r.status === 0, out: (r.stdout ?? "").trim(), err: (r.stderr ?? "").trim() };
}

/** Like runGit, but throws a VeyrixError with the first useful stderr line. */
export function git(cwd: string, args: string[], what: string, timeoutMs?: number): string {
  const r = runGit(cwd, args, timeoutMs);
  if (!r.ok) {
    if (/Author identity unknown|Please tell me who you are|empty ident/i.test(r.err)) {
      throw new VeyrixError("GIT_IDENTITY", `${what} 실패: 이 저장소에는 커밋에 쓸 Git 이름과 이메일이 없습니다`,
        `한 번만 설정하세요: git -C "${cwd}" config user.name "Your Name" && git -C "${cwd}" config user.email you@example.com. 그다음 veyrix2 sync를 실행하세요.`);
    }
    const line = r.err.split("\n").find((l) => /fatal|error|denied|rejected|not found|could not/i.test(l)) ?? r.err.split("\n")[0] ?? "";
    throw new VeyrixError("GIT_FAILED", `${what} 실패: ${line}`, "주소, 네트워크, Git 인증 정보를 확인한 뒤 다시 시도하세요.");
  }
  return r.out;
}

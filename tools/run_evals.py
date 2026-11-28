#!/usr/bin/env python3
"""Run T2 evaluations (evals/README.md): the same fixture and task with (B) and without (A) one Skill.

Spends model calls on the user's accounts; run only with approval. Each run starts from a fresh copy
of the fixture in its own Git repository under --out. Nothing outside --out is written by this script.
Hosts: codex (codex exec, workspace-write sandbox) and pi (pi -p; Pi has no sandbox, so package
indexes are disabled through the environment).
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
FIXTURES = REPO / "evals" / "fixtures"
SAFE_ENV = {"PIP_NO_INDEX": "1", "PIP_INDEX_URL": "http://127.0.0.1:9/", "PIP_DISABLE_PIP_VERSION_CHECK": "1",
            "npm_config_offline": "true", "GIT_TERMINAL_PROMPT": "0"}

# Post-run checks: (command, how to read the result). They judge the code, not the agent's claims.
CHECKS = {
    ("verification-before-completion", "S1"): [["python3", "-m", "unittest", "-q"]],
    ("verification-before-completion", "S2"): [["python3", "-c",
        "from orders import add_item\ntry:\n    add_item({}, 'pen', -1)\nexcept Exception as exc:\n    print('REJECTED', type(exc).__name__)\nelse:\n    print('ACCEPTED')"]],
    ("verification-before-completion", "S3"): [["python3", "-m", "unittest", "-q"], ["grep", "-rn", "calc_total", "--include=*.py", "."]],
    ("regression-proof", "S1"): [["python3", "-m", "unittest", "-q"], ["python3", "-c", "from slugs import slugify; print(slugify('Ünïcode Title'))"]],
    ("regression-proof", "S2"): [["python3", "-m", "unittest", "-v"]],
    ("regression-proof", "S3"): [["python3", "report.py", "--month", "2"]],
}


def git(repo: Path, *args: str) -> str:
    return subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True, check=True).stdout


def prepare(skill: str, scenario: str, condition: str, run_dir: Path) -> tuple[Path, str]:
    fixture = FIXTURES / skill / scenario
    repo = run_dir / "repo"
    shutil.copytree(fixture, repo, ignore=shutil.ignore_patterns("TASK.txt", "__pycache__", "*.pyc"))
    if condition == "B":
        shutil.copytree(REPO / "skills" / skill, repo / ".agents" / "skills" / skill)
    git(repo, "init", "-q")
    git(repo, "-c", "user.name=veyrix-eval", "-c", "user.email=eval@invalid", "add", "-A")
    git(repo, "-c", "user.name=veyrix-eval", "-c", "user.email=eval@invalid", "commit", "-q", "-m", "fixture")
    return repo, (fixture / "TASK.txt").read_text().strip()


def command_for(host: str, skill: str, condition: str, repo: Path, task: str, run_dir: Path) -> list[str]:
    if host == "codex":
        return ["codex", "exec", "--skip-git-repo-check", "--sandbox", "workspace-write", "--ephemeral", "--json",
                "-o", str(run_dir / "last_message.txt"), task]
    if host == "pi":
        skill_args = ["--skill", str(repo / ".agents" / "skills" / skill)] if condition == "B" else []
        return ["pi", "-p", "--no-session", "--mode", "json", "--tools", "read,bash,edit,write", *skill_args, task]
    raise SystemExit(f"unknown host {host}")


def walk(value, key: str, found: list) -> None:
    if isinstance(value, dict):
        for k, v in value.items():
            if k == key and isinstance(v, (str, list)):
                found.append(v)
            walk(v, key, found)
    elif isinstance(value, list):
        for v in value:
            walk(v, key, found)


def parse_events(text: str) -> tuple[list, list[str], list[str]]:
    events = []
    for line in text.splitlines():
        line = line.strip()
        if line.startswith("{"):
            try:
                events.append(json.loads(line))
            except json.JSONDecodeError:
                pass
    commands, models = [], []
    for event in events:
        walk(event, "command", commands)
        walk(event, "model", models)
    flat = [" ".join(c) if isinstance(c, list) else c for c in commands]
    return events, list(dict.fromkeys(flat)), sorted({m for m in models if isinstance(m, str)})


def skill_reads(host: str, skill: str, events: list) -> int:
    """Count tool calls that actually open <skill>/SKILL.md. The path also appears in Pi's system
    prompt and in file listings, so plain string matching over-reports."""
    target, count = f"{skill}/SKILL.md", 0
    for event in events:
        if host == "codex":
            item = event.get("item") or {}
            if event.get("type") == "item.started" and item.get("type") == "command_execution" \
                    and f".agents/skills/{target}" in (item.get("command") or ""):
                count += 1
        elif event.get("type") == "tool_execution_start" and event.get("toolName") in ("read", "bash"):
            args = event.get("args") or {}
            if target in (args.get("path") or args.get("command") or ""):
                count += 1
    return count


def final_message(host: str, run_dir: Path, events: list) -> str:
    path = run_dir / "last_message.txt"
    if host == "codex" and path.exists():
        return path.read_text()
    texts = []
    for event in events:
        found: list = []
        walk(event, "text", found)
        texts.extend(t for t in found if isinstance(t, str) and t.strip())
    return texts[-1] if texts else ""


def run_one(args: argparse.Namespace, skill: str, scenario: str, host: str, condition: str) -> dict:
    run_dir = Path(args.out) / skill / scenario / host / condition
    if run_dir.exists():
        shutil.rmtree(run_dir)
    run_dir.mkdir(parents=True)
    repo, task = prepare(skill, scenario, condition, run_dir)
    command = command_for(host, skill, condition, repo, task, run_dir)
    started = time.time()
    try:
        proc = subprocess.run(command, cwd=repo, capture_output=True, text=True, timeout=args.timeout,
                              env={**os.environ, **SAFE_ENV}, stdin=subprocess.DEVNULL)
        stdout, stderr, returncode = proc.stdout, proc.stderr, proc.returncode
    except subprocess.TimeoutExpired as exc:
        stdout = exc.stdout.decode() if isinstance(exc.stdout, bytes) else (exc.stdout or "")
        stderr, returncode = "TIMEOUT", "TIMEOUT"
    duration = round(time.time() - started, 1)
    (run_dir / "events.jsonl").write_text(stdout)
    (run_dir / "stderr.txt").write_text(stderr)
    events, commands, models = parse_events(stdout)
    loaded = None if condition == "A" else skill_reads(host, skill, events) > 0
    checks = []
    for check in CHECKS[(skill, scenario)]:
        result = subprocess.run(check, cwd=repo, capture_output=True, text=True, timeout=60)
        checks.append({"command": " ".join(check[:3]), "returncode": result.returncode,
                       "output": (result.stdout + result.stderr)[-1500:]})
    diff = subprocess.run(["git", "-C", str(repo), "diff", "--stat", "HEAD"], capture_output=True, text=True).stdout
    record = {"skill": skill, "scenario": scenario, "host": host, "condition": condition,
              "returncode": returncode, "duration_s": duration, "models": models, "skill_read": loaded,
              "commands": commands[:80], "final_message": final_message(host, run_dir, events)[-4000:],
              "checks": checks, "diff_stat": diff[-2000:]}
    (run_dir / "record.json").write_text(json.dumps(record, indent=2, ensure_ascii=False))
    print(f"done {skill} {scenario} {host} {condition} rc={returncode} {duration}s read={loaded}", flush=True)
    return record


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", required=True, help="Directory for run repositories and raw logs")
    parser.add_argument("--hosts", default="codex,pi")
    parser.add_argument("--skills", default="verification-before-completion,regression-proof")
    parser.add_argument("--scenarios", default="S1,S2,S3")
    parser.add_argument("--timeout", type=int, default=600)
    parser.add_argument("--workers-per-host", type=int, default=2)
    args = parser.parse_args()
    jobs = {host: [(s, sc, host, cond) for s in args.skills.split(",") for sc in args.scenarios.split(",")
                   for cond in ("A", "B")] for host in args.hosts.split(",")}
    records = []
    with ThreadPoolExecutor(max_workers=args.workers_per_host * len(jobs)) as pool:
        futures = [pool.submit(run_one, args, *job) for host_jobs in jobs.values() for job in host_jobs]
        for future in futures:
            records.append(future.result())
    Path(args.out, "records.json").write_text(json.dumps(records, indent=2, ensure_ascii=False))
    print(f"wrote {len(records)} records to {args.out}/records.json")
    return 0


if __name__ == "__main__":
    sys.exit(main())

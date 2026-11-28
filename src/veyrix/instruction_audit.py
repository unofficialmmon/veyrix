"""Read-only checks of a project's instruction files (PROJECT_AGENTS_AUTHORING_PROMPT.md section 6, mechanical part).

Findings are proposals. Nothing is written, and a clean result does not prove a host loads the files.
"""
from __future__ import annotations

import re
from pathlib import Path

from .common import guarded, read_regular

CODEX_LIMIT = 32 * 1024
ANTIGRAVITY_LIMIT = 24_000
LONG_LINES = 150
PATTERNS = {
    "VEYRIX_COMMANDS": (re.compile(r"\bveyrix (init|sync|update|audit|add|remove|doctor)\b"),
                        "Veyrix operating commands belong in Veyrix documentation, not AGENTS.md"),
    "COMMIT_HASH": (re.compile(r"`[0-9a-f]{7,40}`"),
                    "A commit hash is transient state; link the decision or document instead"),
    "ROUTING": (re.compile(r"(?i)^#+ .*(model routing|request routing|agent role)"),
                "Agent roles and model routing belong to the host configuration"),
}


def _finding(code: str, file: str, message: str, line: int | None = None) -> dict:
    return {"code": code, "file": file, "message": message, **({"line": line} if line else {})}


def audit_instructions(project: Path) -> dict:
    files = {name: read_regular(guarded(project, name)) for name in ("AGENTS.md", "CLAUDE.md", "AGENTS.override.md")}
    findings = []
    agents, claude = files["AGENTS.md"], files["CLAUDE.md"]
    if agents is not None and claude is not None and not re.search(rb"^@AGENTS\.md[ \t]*$", claude, re.M):
        findings.append(_finding("CLAUDE_SKIPS_AGENTS", "CLAUDE.md",
                                 "CLAUDE.md has no '@AGENTS.md' import line, so Claude Code does not read AGENTS.md"))
    if files["AGENTS.override.md"] is not None:
        findings.append(_finding("PI_OVERRIDE_SHADOWS", "AGENTS.override.md",
                                 "Pi applies AGENTS.override.md instead of AGENTS.md in this directory"))
    for name in ("AGENTS.md", "CLAUDE.md"):
        data = files[name]
        if data is None:
            continue
        if len(data) > CODEX_LIMIT:
            findings.append(_finding("CODEX_SIZE_LIMIT", name, f"{len(data)} bytes; Codex stops reading at {CODEX_LIMIT}"))
        if len(data) > ANTIGRAVITY_LIMIT:
            findings.append(_finding("ANTIGRAVITY_SIZE_LIMIT", name,
                                     f"{len(data)} bytes; Antigravity limits a file to {ANTIGRAVITY_LIMIT}"))
        text = data.decode("utf-8", errors="replace")
        if text.count("\n") > LONG_LINES:
            findings.append(_finding("LONG", name, f"{text.count(chr(10))} lines; the authoring target is 50-150"))
        if name != "AGENTS.md":
            continue
        for number, line in enumerate(text.splitlines(), 1):
            for code, (pattern, message) in PATTERNS.items():
                if pattern.search(line):
                    findings.append(_finding(code, name, message, number))
    if agents is None and claude is None:
        findings.append(_finding("NO_INSTRUCTIONS", "AGENTS.md", "No AGENTS.md or CLAUDE.md at the project root"))
    return {"result": "INSTRUCTIONS_FINDINGS" if findings else "INSTRUCTIONS_OK", "findings": findings,
            "evidence": "STATIC", "host_runtime": "NOT_RUN",
            "notes": ["Findings are proposals (docs/agents/PROJECT_AGENTS_AUTHORING_PROMPT.md section 6). "
                      "Nothing was changed. A clean result does not prove that a host loads these files."]}

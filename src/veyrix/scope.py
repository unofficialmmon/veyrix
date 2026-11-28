"""Explicit scopes: a Git project, or the user's home for global (user-level) Skills.

Both scopes share resolve/plan/apply. The global scope differs only in where its state lives,
which hosts it can link and which paths it may write. HOME is never treated as a project.
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from .common import require
from .hosts import GLOBAL_HOSTS, NATIVE_GLOBAL_READERS, claude_config_home
from .instructions import OWNED as INSTRUCTION_FILES, relocated

STATE_DIR = ".agents/veyrix"
RECEIPT = STATE_DIR + "/managed.json"


@dataclass(frozen=True)
class Layout:
    name: str
    manifest: str
    lock: str


PROJECT = Layout("project", "veyrix.yml", "veyrix.lock.json")
GLOBAL = Layout("global", STATE_DIR + "/veyrix.yml", STATE_DIR + "/veyrix.lock.json")

GLOBAL_PROFILE_PREFIX = "global-"
GLOBAL_WRITE_PREFIXES = (".agents/skills/", ".claude/skills/", ".zcode/skills/")
GLOBAL_STATE_FILES = frozenset({GLOBAL.manifest, GLOBAL.lock, RECEIPT})


def home() -> Path:
    return Path.home().expanduser().absolute()


def check_global_spec(spec: dict) -> None:
    """Global selections deploy Skills only, through explicit global adapters."""
    require(spec.get("target") == "skills-only", "SCOPE",
            "The global scope deploys Skills only (target skills-only); prompts and OMO config stay per project")
    hosts = set(spec.get("hosts", []))
    require(hosts <= GLOBAL_HOSTS, "SCOPE",
            "Global adapters are claude-code and zcode. Pi, OpenCode and Codex read ~/.agents/skills directly; "
            "Antigravity has no global adapter yet")
    require(spec["profile"].startswith(GLOBAL_PROFILE_PREFIX), "SCOPE",
            "The global scope requires a global-* profile such as global-core; select Skills with --addon")
    if "claude-code" in hosts:
        require(claude_config_home().resolve() == (home() / ".claude").resolve(), "SCOPE",
                "CLAUDE_CONFIG_DIR relocates personal Skills; the global claude-code adapter supports only ~/.claude")
    for host in spec.get("instruction_hosts", []):
        variable = relocated(host, home())
        require(variable is None, "SCOPE",
                f"{variable} relocates {host} configuration; global instructions support only the HOME default")


def check_project_spec(spec: dict) -> None:
    require(not spec["profile"].startswith(GLOBAL_PROFILE_PREFIX), "SCOPE",
            "global-* profiles are for veyrix --global; choose a project profile")
    require(not spec.get("instruction_hosts"), "SCOPE",
            "instruction_hosts belongs to veyrix --global; project AGENTS.md stays project-owned")


def check_global_writes(paths) -> None:
    """Defense in depth: the global scope never writes outside its owned set."""
    for path in paths:
        require(path in GLOBAL_STATE_FILES or path in INSTRUCTION_FILES or path.startswith(GLOBAL_WRITE_PREFIXES),
                "SCOPE", f"The global scope may not write {path}")


def global_notes(spec: dict) -> list[str]:
    readers = ", ".join(NATIVE_GLOBAL_READERS)
    notes = [f"{readers} read ~/.agents/skills directly; these Skills are visible there whether or not a host is listed."]
    if spec.get("hosts"):
        notes.append("Projects synced with Veyrix CLI older than 0.4.0 treat these global links as unowned and stop with "
                     "DISCOVERY. Upgrade the CLI that manages your projects.")
    notes.append("Antigravity has no global Skill adapter in this version; its personal Skill path is unverified.")
    return notes

"""Explicit host adapters; Skill selection and versioning remain host-neutral."""
from __future__ import annotations

import os
from pathlib import Path

from .common import require

# The canonical tree always has one owner. Link adapters only expose that tree.
LINK_ROOTS = {"zcode": ".zcode/skills", "claude-code": ".claude/skills"}
HOSTS = set(LINK_ROOTS) | {"antigravity", "pi", "opencode-omo"}
TARGETS = {"skills-only", "pi", "opencode-omo"}
# Global (user-level) scope: links only where a host does not read ~/.agents/skills itself.
# Native readers were observed or read from code in docs/GLOBAL_SCOPE_P0.md. Antigravity has no
# global adapter until its personal Skill path is verified.
GLOBAL_HOSTS = frozenset({"claude-code", "zcode"})
NATIVE_GLOBAL_READERS = ("pi", "opencode", "codex")


def selected_hosts(spec: dict) -> list[str]:
    target = spec.get("target", "opencode-omo")
    return spec.get("hosts", []) if target == "skills-only" else [target]


def claude_config_home() -> Path:
    """Read the host's override; never create or edit its configuration."""
    value = os.environ.get("CLAUDE_CONFIG_DIR")
    return (Path(value).expanduser() if value else Path.home() / ".claude").absolute()


def skill_links(spec: dict, names: list[str]) -> dict[str, str]:
    return {f"{LINK_ROOTS[host]}/{name}": f"../../.agents/skills/{name}"
            for host in sorted(selected_hosts(spec)) if host in LINK_ROOTS
            for name in names}


def validate_skill(hosts: list[str], name: str, front: dict, entrypoint: str) -> None:
    if "zcode" in hosts:
        require(len(front["description"]) <= 1024, "HOST_SKILL_FORMAT",
                f"ZCode rejects descriptions over 1024 characters: {name}; select compatible Skills without editing snapshots")
        body = entrypoint.split("---", 2)[2]
        # Conservative byte bound: do not certify a body that the host may truncate.
        require(len(body.encode()) <= 100_000, "HOST_SKILL_FORMAT",
                f"ZCode may truncate bodies over 100KB: {name}; select compatible Skills without editing snapshots")


def connections(spec: dict) -> dict:
    return {host: {"skill_root": LINK_ROOTS.get(host, ".agents/skills"),
                   "mode": "owned-relative-symlinks" if host in LINK_ROOTS else "native",
                   "evidence": "STATIC_DISK_ONLY", "host_runtime": "NOT_RUN"}
            for host in selected_hosts(spec)}


def describe_hosts() -> dict:
    """Report CLI capabilities without requiring a project, cache or network."""
    from .instructions import TARGETS as INSTRUCTION_TARGETS
    adapters = connections({"target": "skills-only", "hosts": sorted(HOSTS)})
    for item in adapters.values():
        item["evidence"] = "ADAPTER_DEFINITION_ONLY"
    return {"result": "HOSTS", "target": "skills-only", "hosts": adapters,
            "global": {"skill_root": "~/.agents/skills",
                       "adapters": {h: {"skill_root": "~/" + LINK_ROOTS[h], "mode": "owned-relative-symlinks"}
                                    for h in sorted(GLOBAL_HOSTS)},
                       "native_readers": list(NATIVE_GLOBAL_READERS), "unsupported": ["antigravity"],
                       "instruction_targets": {h: "~/" + rel for h, rel in sorted(INSTRUCTION_TARGETS.items())}},
            "host_runtime": "NOT_RUN"}

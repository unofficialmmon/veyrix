"""Explicit host adapters; Skill selection and versioning remain host-neutral."""
from __future__ import annotations

from .common import require

HOSTS = {"zcode", "antigravity", "pi", "opencode-omo"}
TARGETS = {"skills-only", "pi", "opencode-omo"}


def selected_hosts(spec: dict) -> list[str]:
    target = spec.get("target", "opencode-omo")
    return spec.get("hosts", []) if target == "skills-only" else [target]


def skill_links(spec: dict, names: list[str]) -> dict[str, str]:
    if "zcode" not in selected_hosts(spec):
        return {}
    return {f".zcode/skills/{name}": f"../../.agents/skills/{name}" for name in names}


def validate_skill(hosts: list[str], name: str, front: dict, entrypoint: str) -> None:
    if "zcode" in hosts:
        require(len(front["description"]) <= 1024, "HOST_SKILL_FORMAT",
                f"ZCode rejects descriptions over 1024 characters: {name}; select compatible Skills without editing snapshots")
        body = entrypoint.split("---", 2)[2]
        # Conservative byte bound: do not certify a body that the host may truncate.
        require(len(body.encode()) <= 100_000, "HOST_SKILL_FORMAT",
                f"ZCode may truncate bodies over 100KB: {name}; select compatible Skills without editing snapshots")


def connections(spec: dict) -> dict:
    return {host: {"skill_root": ".zcode/skills" if host == "zcode" else ".agents/skills",
                   "mode": "owned-relative-symlinks" if host == "zcode" else "native",
                   "evidence": "STATIC_DISK_ONLY", "host_runtime": "NOT_RUN"}
            for host in selected_hosts(spec)}

"""Bounded file ownership, native Skill collision inventory and safe apply."""
from __future__ import annotations

import os
import re
import uuid
from dataclasses import dataclass, field
from pathlib import Path

from . import jsonc
from .common import Error, HASH, ID, config_home, digest, encoded, guarded, ids, is_link, load_json, load_yaml, read_regular, require, safe_rel
from .source import mutex
from .hosts import LINK_ROOTS, claude_config_home, connections, selected_hosts, skill_links
from .links import Link, link_path, probe_links, read_link
from .scope import GLOBAL, PROJECT, RECEIPT, STATE_DIR, Layout, home
from .instructions import OWNED as INSTRUCTION_FILES

OMO = ".opencode/oh-my-opencode-slim.jsonc"
LEGACY_OMO = ".opencode/oh-my-opencode-slim.json"
LOCK = PROJECT.lock
MANIFEST = PROJECT.manifest


def managed_path(path: str, layout: Layout = PROJECT) -> bool:
    safe_rel(path)
    parts = path.split("/")
    return (len(parts) >= 4 and parts[:2] == [".agents", "skills"] and ID.fullmatch(parts[2]) is not None
            or path in {f"{prefix}/veyrix-{x}.md" for prefix in (".opencode/commands", ".pi/prompts")
                        for x in ("setup", "sync", "audit")}
            or layout is GLOBAL and path in INSTRUCTION_FILES)


def read_state(root: Path, layout: Layout = PROJECT) -> tuple[dict | None, dict | None]:
    lock_raw = read_regular(guarded(root, layout.lock))
    raw = read_regular(guarded(root, RECEIPT))
    require((raw is None) == (lock_raw is None), "STATE", "Lock and ownership receipt must both exist")
    if raw is None:
        return None, None
    receipt = load_json(raw)
    lock = load_json(lock_raw)
    require(isinstance(receipt, dict) and receipt.get("schema") in (1, 2),
            "STATE", "Invalid ownership receipt")
    keys = {"schema", "lock_sha256", "files", "routes"}
    if receipt["schema"] == 2:
        keys.add("links")
    require(set(receipt) == keys, "STATE", "Invalid ownership receipt keys")
    require(receipt["lock_sha256"] == digest(lock_raw), "LOCK_MODIFIED", "Lock changed outside Veyrix; use update")
    require(isinstance(lock, dict) and lock.get("schema") == receipt["schema"], "STATE", "Invalid lock")
    if receipt["schema"] == 2:
        from .resolve import manifest
        spec = manifest(encoded(lock.get("manifest")), allow_local=True)
        require(spec.get("target") == "skills-only", "STATE", "Schema 2 requires skills-only")
        names = ids(lock.get("skills"), "locked Skills")
        expected_links = skill_links(spec, names)
        require(receipt["links"] == lock.get("links") == expected_links,
                "STATE", "Receipt/lock links differ from explicit adapters")
    else:
        require("links" not in lock and lock.get("manifest", {}).get("target") != "skills-only",
                "STATE", "Host adapters require schema 2")
    require(isinstance(receipt["files"], dict) and isinstance(receipt["routes"], dict), "STATE", "Invalid receipt maps")
    for path, value in receipt["files"].items():
        require(managed_path(path, layout) and isinstance(value, str) and HASH.fullmatch(value) is not None,
                "STATE", "Receipt contains an invalid managed path or digest")
    require(receipt["files"] == lock.get("files"), "STATE", "Receipt/lock file set mismatch")
    for role, values in receipt["routes"].items():
        require(role in {"fixer", "designer", "oracle", "librarian"}, "STATE", "Unknown owned role")
        ids(values, role)
        require(set(values) <= set(lock.get("routes", {}).get(role, [])), "STATE", "Invalid owned grants")
    return lock, receipt


def roots_for(project: Path, extra: list[Path], hosts=()) -> list[Path]:
    roots = [project / p / "skills" for p in (".agents", ".opencode", ".claude", ".pi")]
    roots += [config_home() / "skills", Path.home() / ".agents/skills", Path.home() / ".claude/skills",
              Path.home() / ".pi/agent/skills"]
    if "zcode" in hosts:
        roots += [project / ".zcode/skills", Path.home() / ".zcode/skills"]
    if "claude-code" in hosts:
        roots += [claude_config_home() / "skills", project / ".claude/commands",
                  Path.home() / ".claude/commands", claude_config_home() / "commands"]
    if "antigravity" in hosts:
        roots += [project / ".agent/skills", Path.home() / ".gemini/config/skills",
                  Path.home() / ".gemini/antigravity/skills"]
    roots += extra
    return list(dict.fromkeys(p.expanduser().absolute() for p in roots))


@dataclass
class ForeignOwnership:
    """Links and Skill copies owned by the other scope (global, seen from a project)."""
    links: dict[Path, str] = field(default_factory=dict)
    skills: dict[str, Path] = field(default_factory=dict)


def _normal(path: Path) -> Path:
    return Path(os.path.realpath(path.parent)) / path.name


def global_ownership(notes: list[str]) -> ForeignOwnership:
    """Read the global scope's lock and receipt; any doubt keeps its links unowned (fail closed)."""
    root = home()
    try:
        # No global lock means no global scope (a project at HOME may own the shared receipt path).
        if read_regular(guarded(root, GLOBAL.lock)) is None:
            return ForeignOwnership()
        lock, receipt = read_state(root, GLOBAL)
    except Error as exc:
        notes.append(f"Global Veyrix state is unreadable ({exc.code}); its links are treated as unowned.")
        return ForeignOwnership()
    if lock is None:
        return ForeignOwnership()
    return ForeignOwnership(
        links={root / rel: target for rel, target in receipt.get("links", {}).items()},
        skills={name: root / ".agents/skills" / name for name in lock.get("skills", [])})


def check_collisions(project: Path, names: list[str], previous: dict, extra: list[Path],
                     hosts=(), owned_links: dict | None = None,
                     foreign: ForeignOwnership | None = None) -> list[str]:
    own = {str((project / p).resolve()) for p in previous if p.endswith("/SKILL.md")}
    selected = set(names)
    seen = set()
    aliases = {project / p for p in (owned_links or {})}
    foreign = foreign or ForeignOwnership()
    # A global link is accepted only while it still matches the target its lock expects.
    aliases |= {_normal(path) for path, target in foreign.links.items()
                if path.is_symlink() and os.readlink(path) == target}
    foreign_skill_roots = {str(_normal(path)): name for name, path in foreign.skills.items()}
    guarded_roots = {project / LINK_ROOTS[h] for h in hosts if h in LINK_ROOTS}
    guarded_roots.add(project / ".agent/skills")
    claude_roots = {project / ".claude/skills", Path.home() / ".claude/skills",
                    claude_config_home() / "skills"} if "claude-code" in hosts else set()
    claude_commands = {project / ".claude/commands", Path.home() / ".claude/commands",
                       claude_config_home() / "commands"} if "claude-code" in hosts else set()
    if "claude-code" in hosts:
        guarded_roots.add(project / ".claude/commands")
    for root in roots_for(project, extra, hosts):
        if root in guarded_roots:
            guarded(project, root.relative_to(project).as_posix())
        if not root.exists():
            require(not root.is_symlink(), "DISCOVERY", f"Dangling Skill root: {root}")
            continue
        require(root.is_dir(), "DISCOVERY", f"Skill root is not a directory: {root}")
        actual_root = root.resolve()
        claude_root = root in claude_roots
        claude_command_root = root in claude_commands
        if str(actual_root) in seen:
            continue
        seen.add(str(actual_root))
        for directory, dirs, files in os.walk(actual_root, followlinks=False):
            for name in list(dirs):
                candidate = Path(directory) / name
                if candidate in aliases:
                    dirs.remove(name)
                    continue
                require(not is_link(candidate), "DISCOVERY", f"Symlink subtree requires explicit ownership review: {candidate}")
            candidates = ["SKILL.md"] if "SKILL.md" in files else []
            if Path(directory) == actual_root or claude_command_root:
                candidates += [n for n in files if n.endswith(".md") and n != "SKILL.md"]
            for name in candidates:
                path = Path(directory) / name
                require(not path.is_symlink(), "DISCOVERY", f"Symlink entrypoint requires review: {path}")
                data = read_regular(path)
                assert data is not None
                try:
                    text = data.decode()
                    front = load_yaml(text.split("---", 2)[1]) if text.startswith("---\n") else {}
                except (Error, UnicodeError, IndexError):
                    if not (claude_root or claude_command_root):
                        continue
                    # Claude can fall back to the directory even on malformed
                    # frontmatter. Do not miss a user-owned shadowing Skill.
                    front = {}
                skill = front.get("name") if isinstance(front, dict) else None
                # Claude project/personal command identity is the directory or
                # filename; frontmatter name is only a display label. Other
                # hosts retain their existing identity rules.
                candidate_id = skill if name == "SKILL.md" else path.stem
                if name == "SKILL.md" and (
                        ("antigravity" in hosts and not skill)
                        or claude_root):
                    candidate_id = path.parent.name
                if isinstance(candidate_id, str) and candidate_id in selected and str(path.resolve()) not in own:
                    if foreign_skill_roots.get(str(_normal(path.parent))) == candidate_id:
                        raise Error("SKILL_COLLISION",
                                    f"Selected ID {candidate_id} is installed by the Veyrix global scope at {path.parent}; "
                                    "keep it in either the global or the project selection. Nothing is replaced automatically")
                    raise Error("SKILL_COLLISION", f"Selected ID {candidate_id} already exists at {path}; no automatic removal/adoption")
    typo = project / ".agent/skills"
    if typo.exists() and "antigravity" not in hosts:
        require(not any((typo / name).exists() for name in names), "WRONG_SKILL_ROOT", "Found selected Skill in .agent/skills; expected .agents/skills")
    return ["Disk inventory only; plugin registrations, remote catalogs, runtime permissions and actual Skill loads are NOT_RUN."]


@dataclass
class Plan:
    root: Path
    after: dict[str, bytes | Link | None] = field(default_factory=dict)
    before: dict[str, bytes | Link | None] = field(default_factory=dict)
    link_paths: set[str] = field(default_factory=set)
    host_connections: dict = field(default_factory=dict)
    modes: dict[str, int] = field(default_factory=dict)
    notes: list[str] = field(default_factory=list)

    def target(self, path: str) -> Path:
        return link_path(self.root, path) if path in self.link_paths else guarded(self.root, path)

    def current(self, path: str) -> bytes | Link | None:
        target = self.target(path)
        return read_link(target) if path in self.link_paths else read_regular(target)

    def watch(self, path: str) -> bytes | Link | None:
        if path not in self.before:
            target = self.target(path)
            self.before[path] = self.current(path)
            if path not in self.link_paths and target.exists():
                self.modes[path] = target.stat().st_mode & 0o777
        return self.before[path]

    def put(self, path: str, data: bytes | Link | None) -> None:
        if self.watch(path) != data:
            self.after[path] = data

    def summary(self) -> dict:
        return {"result": "CHANGES_PLANNED" if self.after else "NOOP",
                "changes": [{"path": p, "action": "DELETE" if b is None else
                             "CREATE" if self.before[p] is None else "UPDATE",
                             **({"kind": "symlink", "target": b.target if isinstance(b, Link)
                                 else self.before[p].target} if p in self.link_paths else {})}
                            for p, b in sorted(self.after.items())],
                "notes": self.notes, "host_runtime": "NOT_RUN",
                "host_connections": self.host_connections}


def plan(root: Path, lock: dict, content: dict[str, bytes], old: dict | None,
         receipt: dict | None, extra: list[Path], init_manifest: bytes | None = None,
         layout: Layout = PROJECT, foreign: ForeignOwnership | None = None,
         manifest_update: bytes | None = None) -> Plan:
    hosts = selected_hosts(lock["manifest"])
    old_hosts = selected_hosts(old["manifest"]) if old else []
    if "opencode-omo" in hosts:
        require(not (root / LEGACY_OMO).exists() and not (root / LEGACY_OMO).is_symlink(),
                "LEGACY_OMO_CONFIG", "Existing .json OMO config requires explicit migration; will not shadow it with .jsonc")
    links = lock.get("links", {})
    previous_links = receipt.get("links", {}) if receipt else {}
    result = Plan(root, link_paths=set(links) | set(previous_links),
                  host_connections=connections(lock["manifest"]))
    for path in sorted(result.link_paths):
        actual = result.watch(path)
        if path in previous_links:
            require(actual is None or actual == Link(previous_links[path]), "MANAGED_MODIFIED",
                    f"Managed link changed: {path}")
        else:
            require(actual is None, "UNOWNED", f"Existing link has another owner: {path}")
        result.put(path, Link(links[path]) if path in links else None)
    if links:
        adapters = ", ".join(sorted(h for h in hosts if h in LINK_ROOTS))
        result.notes.append(f"{adapters} require directory symlinks. Dry-run does not probe permissions; no copy/junction fallback.")
    if "claude-code" in hosts:
        result.notes.append("Claude Code reads native Skill frontmatter; review allowed-tools, hooks and dynamic commands before trusting/invoking Skills. Veyrix changes no Claude settings or permissions.")
    for watched in (layout.manifest, layout.lock, RECEIPT, OMO, LEGACY_OMO):
        result.watch(watched)
    previous = receipt["files"] if receipt else {}
    # Existing owned bytes must remain unchanged. A missing file may be restored.
    for path, expected in previous.items():
        data = result.watch(path)
        require(data is None or digest(data) == expected, "MANAGED_MODIFIED", f"Managed file modified: {path}")
    for path in content:
        data = result.watch(path)
        require(path in previous or data is None, "UNOWNED", f"Existing file has another owner: {path}")
    all_ids = set(lock["skills"]) | set(old.get("skills", []) if old else [])
    for name in all_ids:
        folder = guarded(root, ".agents/skills/" + name)
        if folder.exists():
            for directory, dirs, files in os.walk(folder, followlinks=False):
                for child in dirs:
                    require(not is_link(Path(directory) / child), "SYMLINK", f"Symlink in managed Skill: {name}")
                for child in files:
                    rel = (Path(directory) / child).relative_to(root).as_posix()
                    require(rel in previous, "UNOWNED", f"Unowned file in managed Skill directory: {rel}")
    result.notes += check_collisions(root, lock["skills"], previous, extra,
                                     set(hosts) | set(old_hosts), previous_links, foreign)
    original_omo = result.before[OMO]
    routes = {}
    if "opencode-omo" in hosts:
        text = original_omo.decode() if original_omo is not None else "{\n}\n"
        new_text, routes = jsonc.reconcile(text, lock["routes"], receipt["routes"] if receipt else {})
        if original_omo is None:
            new_text = encoded({"agents": {role: {"skills_add": values} for role, values in lock["routes"].items()}}).decode()
        result.put(OMO, new_text.encode())
    elif "opencode-omo" in old_hosts and receipt is not None and original_omo is not None:
        # During a target change, revoke only Veyrix-owned grants. A file
        # consisting solely of our generated grants can be removed entirely.
        previous_routes = receipt["routes"]
        generated = encoded({"agents": {role: {"skills_add": values} for role, values in previous_routes.items()}})
        if original_omo == generated:
            result.put(OMO, None)
        else:
            new_text, _ = jsonc.reconcile(original_omo.decode(), {}, previous_routes)
            result.put(OMO, new_text.encode())
    # Fresh Pi deployments never create or alter OMO configuration.
    for path in sorted(set(previous) | set(content)):
        result.put(path, content.get(path))
    lock_bytes = encoded(lock)
    result.put(layout.lock, lock_bytes)
    new_receipt = {"schema": lock["schema"], "lock_sha256": digest(lock_bytes),
                   "files": lock["files"], "routes": routes}
    if lock["schema"] == 2:
        new_receipt["links"] = links
    result.put(RECEIPT, encoded(new_receipt))
    if init_manifest is not None:
        require(result.before[layout.manifest] is None, "EXISTS", f"{layout.manifest} already exists")
        result.put(layout.manifest, init_manifest)
    if manifest_update is not None:
        # add/remove: the manifest changes in the same reviewed, rollback-protected apply.
        result.put(layout.manifest, manifest_update)
    if lock["limitations"]:
        result.notes.append("Selected Skills retain upstream limitations; read veyrix.lock.json limitations.")
    return result


def _replace(path: Path, data: bytes | Link | None, mode: int) -> None:
    if data is None:
        if path.is_symlink() or path.exists():
            path.unlink()
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.parent / (".veyrix-" + uuid.uuid4().hex + ".tmp")
    try:
        if isinstance(data, Link):
            temp.symlink_to(data.target, target_is_directory=True)
        else:
            fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, mode)
            with os.fdopen(fd, "wb") as handle:
                handle.write(data)
                handle.flush()
                os.fsync(handle.fileno())
                if hasattr(os, "fchmod"):
                    os.fchmod(handle.fileno(), mode)
            if not hasattr(os, "fchmod"):
                os.chmod(temp, mode)
        os.replace(temp, path)
    finally:
        if temp.is_symlink() or temp.exists():
            temp.unlink()


def _prune_empty_skill_dirs(root: Path, deleted: list[str]) -> None:
    """Remove directories that deleted Skill files left empty, up to but not including .agents/skills."""
    skill_root = guarded(root, ".agents/skills")
    for path in deleted:
        if not path.startswith(".agents/skills/"):
            continue
        try:
            folder = guarded(root, path).parent
        except Error:
            continue  # cleanup is best effort; the owned files are already applied
        while folder != skill_root and skill_root in folder.parents:
            try:
                folder.rmdir()  # fails on a non-empty directory, e.g. one holding a user file
            except OSError:
                break
            folder = folder.parent


def apply(change: Plan, cache_root: Path) -> dict:
    if not change.after:
        return change.summary()
    if any(isinstance(data, Link) for data in change.after.values()):
        probe_links(cache_root)
    root = change.root
    state = guarded(root, STATE_DIR)
    state.mkdir(parents=True, exist_ok=True, mode=0o700)
    with mutex(state / "write.lock"):
        for path, before in change.before.items():
            require(change.current(path) == before, "CONCURRENT_CHANGE", f"Target changed after planning: {path}")
        # Backups have opaque names, never SKILL.md, and are not in a Skill root.
        backup = cache_root / "recovery" / uuid.uuid4().hex
        backup.mkdir(parents=True, mode=0o700)
        os.chmod(backup, 0o700)
        record = {"project": str(root), "files": {}}
        for index, path in enumerate(sorted(change.after)):
            data = change.before[path]
            key = f"{index:05d}.backup"
            if isinstance(data, bytes):
                (backup / key).write_bytes(data)
                os.chmod(backup / key, 0o600)
            record["files"][path] = {"backup": key if isinstance(data, bytes) else None,
                                      "sha256": digest(data) if isinstance(data, bytes) else None,
                                      "mode": change.modes.get(path, 0o644)}
            if path in change.link_paths:
                record["files"][path].update({"kind": "symlink",
                                              "target": data.target if isinstance(data, Link) else None})
        (backup / "recovery.json").write_bytes(encoded(record))
        os.chmod(backup / "recovery.json", 0o600)
        written = []
        try:
            # Receipt last; it never certifies a partially applied file set.
            paths = sorted(change.after, key=lambda p: (p == RECEIPT, p in (PROJECT.lock, GLOBAL.lock), p))
            for path in paths:
                target = change.target(path)
                require(change.current(path) == change.before[path], "CONCURRENT_CHANGE", f"Concurrent target change: {path}")
                _replace(target, change.after[path], change.modes.get(path, 0o644))
                written.append(path)
        except Exception as exc:
            conflicts = []
            for path in reversed(written):
                try:
                    target = change.target(path)
                    if change.current(path) == change.after[path]:
                        _replace(target, change.before[path], change.modes.get(path, 0o644))
                    else:
                        conflicts.append(path)
                except (Error, OSError):
                    conflicts.append(path)
            raise Error("APPLY_FAILED", f"Apply stopped; recovery at {backup}; rollback conflicts: {conflicts}") from exc
        _prune_empty_skill_dirs(root, [p for p in change.after if change.after[p] is None])
    result = change.summary()
    result["result"] = "UPDATED"
    result["recovery"] = str(backup)
    return result

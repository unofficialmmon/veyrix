"""Resolve explicit profiles and verify complete source inventories."""
from __future__ import annotations
from typing import Any
from .common import HASH, ID, digest, ids, load_json, load_yaml, require, safe_rel
from .source import Snapshot
from .hosts import HOSTS, TARGETS, selected_hosts, skill_links, validate_skill

def load_catalog(snapshot: Snapshot) -> tuple[dict, str]:
    base_bytes = snapshot.read("catalog/skills.json")
    catalog = load_json(base_bytes)
    require(isinstance(catalog, dict) and catalog.get("schema") == 1 and isinstance(catalog.get("skills"), dict), "CATALOG", "Invalid catalog")
    if "catalog/additions.json" not in snapshot.files:
        return catalog, digest(base_bytes)
    extra_bytes = snapshot.read("catalog/additions.json")
    extra = load_json(extra_bytes)
    require(isinstance(extra, dict) and extra.get("schema") == 1 and isinstance(extra.get("skills"), dict),
            "CATALOG", "Invalid additions catalog")
    added = []
    for name, entry in extra["skills"].items():
        require(name not in catalog["skills"], "CATALOG", f"Duplicate catalog Skill: {name}")
        require(isinstance(entry, dict) and isinstance(entry.get("files_git_blob"), dict),
                "CATALOG", f"Invalid addition: {name}")
        normalized = dict(entry)
        normalized["files"] = {}
        prefix = safe_rel(entry["path"]) + "/"
        actual = {p[len(prefix):] for p in snapshot.files if p.startswith(prefix)}
        require(actual == set(entry["files_git_blob"]) and "SKILL.md" in actual,
                "INVENTORY", f"Incomplete added Skill inventory: {name}")
        for rel, blob in entry["files_git_blob"].items():
            safe_rel(rel)
            path = prefix + rel
            require(snapshot.files[path][2] == blob, "HASH", f"Added Skill Git blob differs: {name}/{rel}")
        added.append((name, normalized, prefix))
    # Verify inventories/blob identities before reading; batch transport does
    # not skip unselected additions or change the catalog digest contract.
    snapshot.prefetch(prefix + rel for _, entry, prefix in added for rel in entry["files_git_blob"])
    for name, normalized, prefix in added:
        normalized["files"] = {rel: digest(snapshot.read(prefix + rel))
                               for rel in normalized["files_git_blob"]}
        catalog["skills"][name] = normalized
    return catalog, digest(base_bytes + b"\0" + extra_bytes)

def selection_conflicts(snapshot: Snapshot, skill_ids: list[str]) -> list[dict]:
    """Report documented contradicting pairs among explicitly selected Skills.

    Warning-only: the pinned source's catalog/conflicts.json lists the rules.
    Older pins without the file report nothing. Nothing is inferred or blocked,
    and the lock is unchanged so normal sync stays idempotent.
    """
    path = "catalog/conflicts.json"
    if path not in snapshot.files:
        return []
    data = load_json(snapshot.read(path))
    require(isinstance(data, dict) and data.get("schema") == 1 and isinstance(data.get("conflicts"), list),
            "CATALOG", "Invalid conflicts catalog")
    selected = set(skill_ids)
    found = []
    for rule in data["conflicts"]:
        require(isinstance(rule, dict) and isinstance(rule.get("id"), str) and
                isinstance(rule.get("reason"), str), "CATALOG", "Invalid conflict rule")
        left = selected & set(ids(rule.get("skills_a", []), rule["id"] + ":skills_a"))
        right = selected & set(ids(rule.get("skills_b", []), rule["id"] + ":skills_b"))
        if left and right:
            found.append({"id": rule["id"], "skills_a": sorted(left), "skills_b": sorted(right),
                          "reason": rule["reason"]})
    return found

def conflict_notes(conflicts: list[dict]) -> list[str]:
    return [f"Selection conflict {c['id']}: {', '.join(c['skills_a'])} vs {', '.join(c['skills_b'])}. "
            f"{c['reason']} Keep one side; see docs/SKILL_OVERLAP.md. Warning only; nothing was blocked."
            for c in conflicts]

MANIFEST_KEYS = {"schema", "repository", "profile", "addons", "accept_limitations", "target", "hosts",
                 "instruction_hosts"}

def manifest(data: bytes, allow_local: bool = False) -> dict:
    from .source import repository
    obj = load_yaml(data)
    require(isinstance(obj, dict) and obj.get("schema") == 1 and not set(obj) - MANIFEST_KEYS,
            "MANIFEST", "Invalid veyrix.yml schema/keys")
    require(isinstance(obj.get("profile"), str) and ID.fullmatch(obj["profile"]) is not None,
            "MANIFEST", "An explicit profile is required")
    repository(obj.get("repository", ""), allow_local)
    require(isinstance(obj.get("target", "opencode-omo"), str) and
            obj.get("target", "opencode-omo") in TARGETS, "MANIFEST",
            "target must be opencode-omo, pi or skills-only")
    if "hosts" in obj:
        require(obj.get("target") == "skills-only", "MANIFEST",
                "hosts requires explicit target: skills-only; legacy targets remain presets")
        obj["hosts"] = sorted(ids(obj["hosts"], "hosts"))
        require(set(obj["hosts"]) <= HOSTS, "MANIFEST", "Unknown host adapter; run veyrix hosts for supported IDs")
    if "instruction_hosts" in obj:
        from .instructions import INSTRUCTION_HOSTS
        obj["instruction_hosts"] = sorted(ids(obj["instruction_hosts"], "instruction_hosts"))
        require(set(obj["instruction_hosts"]) <= INSTRUCTION_HOSTS, "MANIFEST",
                f"instruction_hosts must be among {sorted(INSTRUCTION_HOSTS)}")
    for key in ("addons", "accept_limitations"):
        obj[key] = sorted(ids(obj.get(key, []), key))
    return obj

def profile(snapshot: Snapshot, path: str) -> dict[str, list[str]]:
    obj = load_json(snapshot.read(path))
    require(isinstance(obj, dict) and set(obj) == {"schema", "roles"} and obj["schema"] == 1,
            "PROFILE", f"Invalid profile: {path}")
    roles = obj["roles"]
    require(isinstance(roles, dict) and set(roles) <= {"fixer", "designer", "oracle", "librarian"},
            "PROFILE", f"Unsupported roles in {path}")
    return {name: ids(values, path + ":" + name) for name, values in roles.items()}

def selection(snapshot: Snapshot, spec: dict) -> tuple[dict[str, set[str]], dict[str, str]]:
    """Role routes and definition digests of the explicit profile plus add-ons."""
    routes: dict[str, set[str]] = {}
    definition_hashes = {}
    for path in ["profiles/" + spec["profile"] + ".json"] + ["addons/" + x + ".json" for x in spec["addons"]]:
        definition_hashes[path] = digest(snapshot.read(path))
        for role, values in profile(snapshot, path).items():
            routes.setdefault(role, set()).update(values)
    return routes, definition_hashes

def resolve(snapshot: Snapshot, spec: dict) -> tuple[dict, dict[str, bytes]]:
    catalog, catalog_digest = load_catalog(snapshot)
    hosts = selected_hosts(spec)
    routes, definition_hashes = selection(snapshot, spec)
    skill_ids = sorted(set().union(*routes.values())) if routes else []
    # Only the global scope accepts instruction_hosts; it may deploy instructions without Skills.
    require(bool(skill_ids) or bool(spec.get("instruction_hosts")), "PROFILE", "Profile resolves to no Skills")
    result: dict[str, bytes] = {}
    warnings: dict[str, Any] = {}
    require(set(spec["accept_limitations"]) <= set(skill_ids), "LIMITATIONS", "Acceptance contains unselected IDs")
    for name in skill_ids:
        require(name in catalog["skills"], "CATALOG", f"Unknown Skill: {name}")
        entry = catalog["skills"][name]
        companions = ids(entry.get("required_skills", []), name + " required_skills")
        require(set(companions) <= set(skill_ids), "PROFILE",
                f"Missing required companions for {name}: {sorted(set(companions) - set(skill_ids))}; select an explicit matching add-on")
        require(entry.get("status") in ("available", "conditional"), "HELD", f"Skill unavailable: {name}")
        if entry["status"] == "conditional":
            require(name in spec["accept_limitations"], "LIMITATIONS",
                    f"Read catalog limitations and explicitly accept {name} before deployment")
        prefix = safe_rel(entry["path"]) + "/"
        require(prefix == "skills/" + name + "/", "CATALOG", f"Noncanonical source path: {name}")
        hashes = entry["files"]
        actual = {p[len(prefix):] for p in snapshot.files if p.startswith(prefix)}
        require(isinstance(hashes, dict) and actual == set(hashes) and "SKILL.md" in hashes,
                "INVENTORY", f"Incomplete Skill inventory: {name}")
        snapshot.prefetch(prefix + rel for rel in hashes)
        for rel, expected in hashes.items():
            safe_rel(rel)
            require(isinstance(expected, str) and HASH.fullmatch(expected) is not None,
                    "CATALOG", f"Invalid digest: {name}/{rel}")
            content = snapshot.read(prefix + rel)
            require(digest(content) == expected, "HASH", f"Source hash differs: {name}/{rel}")
            result[".agents/skills/" + name + "/" + rel] = content
        entrypoint = result[".agents/skills/" + name + "/SKILL.md"].decode()
        require(entrypoint.startswith("---\n") and "\n---" in entrypoint[4:], "SKILL", f"Bad frontmatter: {name}")
        front = load_yaml(entrypoint.split("---", 2)[1])
        require(isinstance(front, dict) and front.get("name") == name and
                isinstance(front.get("description"), str) and bool(front["description"].strip()),
                "SKILL", f"Invalid Skill identity: {name}")
        validate_skill(hosts, name, front, entrypoint)
        if entry.get("limitations"):
            warnings[name] = entry["limitations"]
    target = spec.get("target", "opencode-omo")
    for command in ("setup", "sync", "audit"):
        name = "veyrix-" + command + ".md"
        if "pi" in hosts:
            result[".pi/prompts/" + name] = snapshot.read("pi-prompts/" + name)
        if "opencode-omo" in hosts:
            result[".opencode/commands/" + name] = snapshot.read("commands/" + name)
    require(sum(map(len, result.values())) <= 32 * 1024 * 1024, "SIZE_LIMIT", "Selection exceeds size limit")
    lock = {"schema":1,"repository":spec["repository"],"commit":snapshot.commit,
            "manifest":spec,"catalog_sha256":catalog_digest,"definitions":definition_hashes,
            "skills":skill_ids,"routes":{k:sorted(v) for k,v in sorted(routes.items())},
            "files":{p:digest(b) for p,b in sorted(result.items())},"limitations":warnings}
    if target == "skills-only":
        lock["schema"] = 2
        lock["links"] = skill_links(spec, skill_ids)
    return lock, result

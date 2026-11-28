"""Read profile/add-on metadata from one explicit immutable source snapshot."""
from __future__ import annotations
from .common import ID, Error, digest, load_json, load_yaml, require
from .resolve import load_catalog, profile
from .source import Snapshot


def _quality(snapshot: Snapshot) -> dict:
    """Static T1 results at this pin; older pins without catalog/quality.json report nothing."""
    if "catalog/quality.json" not in snapshot.files:
        return {}
    data = load_json(snapshot.read("catalog/quality.json"))
    skills = data.get("skills") if isinstance(data, dict) else None
    return {name: {"static": q.get("static"), "warnings": q.get("warnings", []), "behavior": q.get("behavior")}
            for name, q in (skills or {}).items() if isinstance(q, dict)}


def _description(snapshot: Snapshot, skill: str) -> str:
    try:
        text = snapshot.read(f"skills/{skill}/SKILL.md").decode()
        front = load_yaml(text.split("---", 2)[1]) if text.startswith("---\n") else {}
    except (Error, UnicodeError, IndexError):
        return ""
    value = front.get("description") if isinstance(front, dict) else None
    return value.strip() if isinstance(value, str) else ""


def search(snapshot: Snapshot, terms: list[str]) -> dict:
    """Case-insensitive AND match over add-on IDs, the Skill IDs they select and those Skills' descriptions."""
    needles = [t.strip().lower() for t in terms]
    require(bool(needles) and all(needles), "SEARCH", "Give at least one non-empty search term")
    catalog, catalog_digest = load_catalog(snapshot)
    paths = sorted(p for p in snapshot.files if p.startswith("addons/") and p.count("/") == 1 and p.endswith(".json"))
    selected = {path: sorted({s for values in profile(snapshot, path).values() for s in values}) for path in paths}
    snapshot.prefetch(sorted({f"skills/{s}/SKILL.md" for skills in selected.values() for s in skills
                              if f"skills/{s}/SKILL.md" in snapshot.files}))
    descriptions: dict[str, str] = {}
    quality = _quality(snapshot)
    matches = []
    for path, skills in selected.items():
        identifier = path.split("/", 1)[1][:-5]
        for skill in skills:
            descriptions.setdefault(skill, _description(snapshot, skill))
        haystack = " ".join([identifier, *skills, *(descriptions[s] for s in skills)]).lower()
        if all(n in haystack for n in needles):
            matches.append({"addon": identifier, "skills": skills,
                            "skill_status": {s: catalog["skills"].get(s, {}).get("status") for s in skills},
                            "descriptions": {s: descriptions[s][:300] for s in skills},
                            "quality": {s: quality[s] for s in skills if s in quality}})
    return {"result": "SEARCH", "terms": terms, "repository": snapshot.cache.repo, "commit": snapshot.commit,
            "catalog_sha256": catalog_digest, "matches": matches, "evidence": "STATIC_METADATA",
            "host_runtime": "NOT_RUN"}

def describe(snapshot: Snapshot, group: str, name: str | None = None) -> dict:
    require(group in ("profiles", "addons"), "PROFILE", "Unknown definition group")
    catalog, catalog_digest = load_catalog(snapshot)
    if name is not None:
        require(isinstance(name, str) and ID.fullmatch(name) is not None, "PROFILE",
                "Use a profile ID returned by veyrix profiles")
        paths = [f"{group}/{name}.json"]
    else:
        paths = sorted(p for p in snapshot.files
                       if p.startswith(group + "/") and p.count("/") == 1 and p.endswith(".json"))
    entries = []
    quality = _quality(snapshot)
    for path in paths:
        identifier = path.split("/", 1)[1][:-5]
        require(ID.fullmatch(identifier) is not None, "PROFILE", "Invalid definition filename")
        roles = profile(snapshot, path)
        skills = sorted({skill for values in roles.values() for skill in values})
        limitations, statuses = {}, {}
        for skill in skills:
            entry = catalog["skills"].get(skill)
            require(isinstance(entry, dict) and entry.get("status") in ("available", "conditional"),
                    "CATALOG", f"Missing/unavailable Skill metadata: {skill}")
            statuses[skill] = entry["status"]
            if entry.get("limitations"):
                limitations[skill] = entry["limitations"]
        entries.append({"id": identifier, "roles": roles, "skills": skills,
                        "skill_status": statuses, "limitations": limitations,
                        "quality": {s: quality[s] for s in skills if s in quality}})
    output = {"result": "PROFILE" if name is not None else group.upper(),
              "repository": snapshot.cache.repo, "commit": snapshot.commit,
              "catalog_sha256": catalog_digest, "evidence": "STATIC_METADATA",
              "host_runtime": "NOT_RUN"}
    output["profile" if name is not None else group] = entries[0] if name is not None else entries
    return output

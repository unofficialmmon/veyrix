#!/usr/bin/env python3
"""Offline catalog integrity checks. Does not certify upstream code or host use.

Standalone: needs only Python 3.11+ and PyYAML (for SKILL.md frontmatter).
"""
from __future__ import annotations
import hashlib, json, re, sys
from collections import Counter
from pathlib import Path, PurePosixPath
from typing import Any

import yaml

ID = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*\Z")
SHA = re.compile(r"[0-9a-f]{40}\Z")
HASH = re.compile(r"[0-9a-f]{64}\Z")


class Error(Exception):
    def __init__(self, code: str, message: str):
        self.code = code
        super().__init__(message)


def require(condition: bool, code: str, message: str) -> None:
    if not condition:
        raise Error(code, message)


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def encoded(value: Any) -> bytes:
    """Canonical JSON (sorted keys, two-space indent); cli/src/fsutil.ts canonical() writes the same format."""
    return (json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n").encode()


def _unique_pairs(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        require(key not in result, "DUPLICATE_KEY", f"Duplicate key: {key}")
        result[key] = value
    return result


def load_json(data: bytes | str) -> Any:
    try:
        return json.loads(data, object_pairs_hook=_unique_pairs,
                          parse_constant=lambda x: (_ for _ in ()).throw(ValueError(x)))
    except (ValueError, UnicodeError) as exc:
        raise Error("INVALID_JSON", str(exc)) from exc


class _StrictLoader(yaml.SafeLoader):
    pass


def _mapping(loader: _StrictLoader, node: yaml.MappingNode, deep: bool = False) -> dict:
    return _unique_pairs([(loader.construct_object(k, deep=deep),
                           loader.construct_object(v, deep=deep)) for k, v in node.value])


_StrictLoader.add_constructor(yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG, _mapping)


def load_yaml(data: bytes | str) -> Any:
    try:
        return yaml.load(data, Loader=_StrictLoader)
    except (yaml.YAMLError, TypeError, UnicodeError, RecursionError) as exc:
        raise Error("INVALID_YAML", str(exc)) from exc


def safe_rel(text: str) -> str:
    require(isinstance(text, str) and bool(text), "UNSAFE_PATH", "Empty/non-string path")
    p = PurePosixPath(text)
    require(not p.is_absolute() and str(p) == text and
            all(part not in (".", "..", ".git") for part in p.parts) and
            not any(c in text for c in ("\\", ":", "\0", "\n", "\r")),
            "UNSAFE_PATH", f"Unsafe relative path: {text!r}")
    return text


def git_blob(data: bytes) -> str:
    return hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()

def upstream_tree_hash(files: dict) -> str:
    """Reconstruct a Git tree identity from the complete preserved source inventory."""
    root = {}
    for rel, item in files.items():
        safe_rel(rel)
        node = root
        parts = rel.split("/")
        for part in parts[:-1]:
            require(not isinstance(node.get(part), tuple), "ORIGIN", "Conflicting upstream paths")
            node = node.setdefault(part, {})
        require(parts[-1] not in node, "ORIGIN", "Duplicate upstream path")
        node[parts[-1]] = (item["mode"], item["git_blob"])
    def tree(node):
        records = []
        for name, child in sorted(node.items(), key=lambda x: x[0].encode() + (b"/" if isinstance(x[1], dict) else b"")):
            mode, sha = ("40000", tree(child)) if isinstance(child, dict) else child
            records.append(mode.encode() + b" " + name.encode() + b"\0" + bytes.fromhex(sha))
        data = b"".join(records)
        return hashlib.sha1(b"tree " + str(len(data)).encode() + b"\0" + data).hexdigest()
    return tree(root)


def check_intake(name: str, entry: dict) -> None:
    """Validate new preserved/wrapped snapshots without fetching or executing upstream code."""
    intake = entry.get("intake")
    if intake is None:
        return  # Historical entries retain their existing provenance format.
    require(isinstance(intake, dict) and intake.get("kind") in ("preserved", "wrapped"), "ORIGIN", name)
    require(intake.get("distribution_mode") == "100644", "ORIGIN", "Unsupported distribution mode: " + name)
    files = intake.get("upstream_files")
    require(isinstance(files, dict) and "SKILL.md" in files, "ORIGIN", name)
    require(SHA.fullmatch(intake.get("upstream_tree", "")) is not None, "ORIGIN", name)
    require(isinstance(intake.get("upstream_name"), str) and bool(intake["upstream_name"]), "ORIGIN", name)
    targets = set()
    for rel, item in files.items():
        safe_rel(rel)
        require(isinstance(item, dict) and item.get("mode") in ("100644", "100755"), "ORIGIN", name)
        target = safe_rel(item.get("path", ""))
        require(target not in targets and SHA.fullmatch(item.get("git_blob", "")) is not None, "ORIGIN", name)
        require(entry["files_git_blob"].get(target) == item["git_blob"], "ORIGIN", name + "/" + rel)
        expected = "UPSTREAM_SKILL.md" if intake["kind"] == "wrapped" and rel == "SKILL.md" else rel
        require(target == expected, "ORIGIN", "Unexpected upstream resource relocation: " + name)
        targets.add(target)
    require(upstream_tree_hash(files) == intake["upstream_tree"], "ORIGIN", "Incomplete/changed upstream tree: " + name)
    supplements = intake.get("supplement_sources")
    require(isinstance(supplements, dict), "ORIGIN", name)
    for rel, source in supplements.items():
        safe_rel(rel)
        require(rel not in targets and isinstance(source, dict), "ORIGIN", name)
        require(SHA.fullmatch(source.get("commit", "")) is not None and bool(source.get("repository")), "ORIGIN", name)
        safe_rel(source.get("path", ""))
        require(SHA.fullmatch(source.get("git_blob", "")) is not None and
                entry["files_git_blob"].get(rel) == source["git_blob"], "ORIGIN", name + "/" + rel)
    local = intake.get("local_files")
    require(local == (["SKILL.md"] if intake["kind"] == "wrapped" else []), "ORIGIN", name)
    require(not (set(local) & (targets | set(supplements))), "ORIGIN", name)
    require(targets | set(supplements) | set(local) == set(entry["files_git_blob"]), "ORIGIN", name)
    kind = "external-wrapped" if intake["kind"] == "wrapped" else "external"
    require(entry.get("upstream", {}).get("sourceType") == kind, "ORIGIN", "Mislabelled wrapper: " + name)
    require(entry.get("host_runtime") == "NOT_RUN", "EVIDENCE", name)
    if entry["status"] == "conditional":
        require(bool(entry.get("limitations")), "EVIDENCE", name)


def companions(name: str, entries: dict, trail: tuple = ()) -> set[str]:
    """A Skill plus its declared `required_skills`, transitively (cli/src/catalog.ts withCompanions)."""
    require(name in entries, "COMPANION", "Unknown companion Skill: " + name)
    require(name not in trail, "COMPANION", "Cyclic companions: " + name)
    required = entries[name].get("required_skills", [])
    require(isinstance(required, list) and
            all(isinstance(n, str) and ID.fullmatch(n) for n in required),
            "COMPANION", "Invalid companions: " + name)
    selected = {name}
    for companion in required:
        selected.update(companions(companion, entries, (*trail, name)))
    return selected


def check_conflicts(root: Path, entries: dict) -> int:
    """Validate the recorded conflict rules (docs/SKILL_OVERLAP.md): known IDs, sorted, disjoint sides."""
    path = root / "catalog/conflicts.json"
    if not path.exists():
        return 0
    data = load_json(path.read_bytes())
    require(isinstance(data, dict) and set(data) == {"schema", "scope", "conflicts"} and
            data["schema"] == 1 and isinstance(data["conflicts"], list), "SCHEMA", "Invalid conflicts catalog")
    rules, seen = [], set()
    for rule in data["conflicts"]:
        require(isinstance(rule, dict) and set(rule) == {"id", "reason", "evidence", "skills_a", "skills_b"},
                "CONFLICT", "Invalid conflict rule")
        name = rule["id"]
        require(isinstance(name, str) and ID.fullmatch(name) is not None and name not in seen, "CONFLICT", str(name))
        seen.add(name)
        require(isinstance(rule["reason"], str) and bool(rule["reason"].strip()) and
                isinstance(rule["evidence"], list) and bool(rule["evidence"]), "CONFLICT", name)
        sides = []
        for key in ("skills_a", "skills_b"):
            names = rule[key]
            require(isinstance(names, list) and bool(names) and names == sorted(set(names)) and
                    set(names) <= set(entries), "CONFLICT", "Unknown or unsorted conflict Skill: " + name)
            sides.append(set(names))
        require(not (sides[0] & sides[1]), "CONFLICT", "Overlapping conflict sides: " + name)
        rules.append((name, *sides))
    return len(rules)


QUALITY_CRITERIA = {
    "NAME": "name is 1-64 lowercase letters, digits and single hyphens and matches the directory (Agent Skills spec)",
    "DESCRIPTION_LENGTH": "description is 1-1024 characters (Agent Skills spec)",
    "BODY_LINES": "SKILL.md body is at most 500 lines (Agent Skills spec, Anthropic best practices)",
    "BODY_TOKENS": "SKILL.md body is at most about 5000 tokens, estimated as characters/4 (Agent Skills spec)",
    "OUTSIDE_REFERENCE": "a link leaves the Skill directory, so it breaks when the Skill is deployed alone",
    "MISSING_REFERENCE": "a link points to a file that the Skill does not contain",
    "CHAINED_REFERENCE": "a file linked from SKILL.md links on to another local document (keep references one level deep)",
    "WINDOWS_PATH": "a link uses backslashes (use forward slashes)",
}
_LINK = re.compile(r"\]\(([^)\s#]+)")
_NAME = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")


def _local_links(text: str) -> list[str]:
    return [t for t in _LINK.findall(text) if not re.match(r"^[A-Za-z][A-Za-z0-9+.-]*:", t) and not t.startswith("/")]


def skill_quality(skill_dir: Path) -> dict:
    """Static T1 checks (docs/GLOBAL_SCOPE_PLAN.md §9.2). Preserved bodies are reported, never edited."""
    text = (skill_dir / "SKILL.md").read_text(encoding="utf-8-sig")
    parts = text.split("---", 2)
    front = load_yaml(parts[1]) if text.startswith("---\n") and len(parts) == 3 else {}
    body = parts[2] if len(parts) == 3 else text
    name, description = front.get("name"), front.get("description")
    warnings = set()
    if not (isinstance(name, str) and len(name) <= 64 and _NAME.match(name) and name == skill_dir.name):
        warnings.add("NAME")
    if not (isinstance(description, str) and 1 <= len(description.strip()) <= 1024):
        warnings.add("DESCRIPTION_LENGTH")
    lines, tokens = body.count("\n"), len(body) // 4
    if lines > 500:
        warnings.add("BODY_LINES")
    if tokens > 5000:
        warnings.add("BODY_TOKENS")
    root = skill_dir.resolve()
    for target in _local_links(body):
        if "\\" in target:
            warnings.add("WINDOWS_PATH")
            continue
        path = (skill_dir / target).resolve()
        if not path.is_relative_to(root):
            warnings.add("OUTSIDE_REFERENCE")
        elif not path.exists():
            warnings.add("MISSING_REFERENCE")
        elif path.suffix == ".md" and path.is_file():
            chained = [t for t in _local_links(path.read_text(encoding="utf-8", errors="replace"))
                       if t.endswith(".md") and "\\" not in t]
            if any((path.parent / t).resolve().is_relative_to(root) and (path.parent / t).resolve().exists()
                   for t in chained):
                warnings.add("CHAINED_REFERENCE")
    return {"static": "WARN" if warnings else "PASS", "warnings": sorted(warnings),
            "metrics": {"description_chars": len(description.strip()) if isinstance(description, str) else 0,
                        "body_lines": lines, "body_tokens_estimate": tokens},
            "behavior": "NOT_RUN"}


BEHAVIOR_VERDICTS = {"NOT_RUN", "IMPROVED", "NO_CLEAR_GAIN", "WORSE"}


def catalog_ids(root: Path) -> set[str]:
    """Skills curated in catalog/skills.json or catalog/additions.json (not ones registered later by veyrix2)."""
    ids: set[str] = set()
    for name in ("skills.json", "additions.json"):
        path = root / "catalog" / name
        if path.exists():
            ids |= set(load_json(path.read_bytes()).get("skills", {}))
    return ids


def catalog_pin(entry: dict) -> str:
    """The reviewed upstream commit of a curated entry, as `veyrix2 library import-v1` recorded it."""
    return entry.get("upstream", {}).get("revision") or entry.get("origin", {}).get("commit") or "unknown"


def updated_ids(root: Path) -> set[str]:
    """Curated Skills that `veyrix2 library update` replaced: sources/<id>.json records a commit other than
    the catalog pin. The record then owns the files; the catalog entry keeps the reviewed baseline,
    status and limitations."""
    updated: set[str] = set()
    for name in ("skills.json", "additions.json"):
        path = root / "catalog" / name
        if not path.exists():
            continue
        for skill, entry in load_json(path.read_bytes()).get("skills", {}).items():
            record_path = root / "sources" / (skill + ".json")
            if record_path.is_file() and load_json(record_path.read_bytes()).get("commit") != catalog_pin(entry):
                updated.add(skill)
    return updated


def check_updatable(name: str, entry: dict) -> None:
    """Only a byte-identical upstream snapshot may be replaced from upstream (cli/src/source.ts importV1Catalog)."""
    kind = (entry.get("intake") or {}).get("kind") or entry.get("upstream", {}).get("sourceType")
    path = entry.get("upstream", {}).get("upstreamPath") or entry.get("origin", {}).get("path") or ""
    require(kind in ("preserved", "external") and not entry.get("adapted_files") and not path.endswith("SKILL.md"),
            "UPDATED", f"{name} is wrapped, adapted or a single file; it cannot be replaced from upstream")


def compute_quality(root: Path) -> dict:
    # Static quality covers the curated catalog. Skills registered later with `veyrix2 library add` are
    # checked against their sources/<id>.json record instead, so registering one never makes this file stale.
    # A curated Skill replaced by `veyrix2 library update` is checked against its source record too.
    curated = catalog_ids(root) - updated_ids(root)
    skills = {d.name: skill_quality(d) for d in sorted((root / "skills").iterdir())
              if (d / "SKILL.md").is_file() and d.name in curated}
    summary_path = root / "evals/results/summary.json"
    if summary_path.exists():
        # Behavior (T2) verdicts come only from recorded evaluations, never from static checks.
        summary = load_json(summary_path.read_bytes())
        require(isinstance(summary, dict) and summary.get("schema") == 1 and isinstance(summary.get("skills"), dict),
                "QUALITY", "Invalid evals/results/summary.json")
        for name, record in summary["skills"].items():
            require((root / "skills" / name / "SKILL.md").is_file() and isinstance(record, dict)
                    and record.get("behavior") in BEHAVIOR_VERDICTS
                    and (root / str(record.get("evidence", ""))).is_file(), "QUALITY", f"Invalid behavior record: {name}")
            if name not in skills:
                continue  # a registered (non-catalog) Skill: veyrix2 reads its verdict from summary.json
            skills[name]["behavior"] = record["behavior"]
            skills[name]["behavior_evidence"] = record["evidence"]
    return {"schema": 1, "generated_by": "tools/check_catalog.py --write-quality", "criteria": QUALITY_CRITERIA,
            "skills": skills}


def check_quality(root: Path) -> dict:
    """catalog/quality.json must equal a fresh computation, so it cannot go stale."""
    path = root / "catalog/quality.json"
    require(path.exists(), "QUALITY", "Missing catalog/quality.json; run tools/check_catalog.py --write-quality")
    require(load_json(path.read_bytes()) == compute_quality(root), "QUALITY",
            "catalog/quality.json is stale; run tools/check_catalog.py --write-quality and review the diff")
    skills = compute_quality(root)["skills"]
    return {"pass": sum(1 for q in skills.values() if q["static"] == "PASS"),
            "warn": sum(1 for q in skills.values() if q["static"] == "WARN")}


def check_instructions(root: Path) -> int:
    """Every file under instructions/ is indexed with its sha256; the CLI renders only indexed bytes."""
    index_path = root / "catalog/instructions.json"
    actual = {p.relative_to(root).as_posix() for p in (root / "instructions").rglob("*") if p.is_file()} \
        if (root / "instructions").exists() else set()
    if not index_path.exists():
        require(not actual, "INSTRUCTIONS", "instructions/ files need catalog/instructions.json")
        return 0
    index = load_json(index_path.read_bytes())
    require(isinstance(index, dict) and set(index) == {"schema", "files"} and index["schema"] == 1
            and isinstance(index["files"], dict), "INSTRUCTIONS", "Invalid instructions index")
    require(set(index["files"]) == actual, "INSTRUCTIONS",
            f"Index and instructions/ differ: {sorted(set(index['files']) ^ actual)}")
    for rel, expected in index["files"].items():
        safe_rel(rel)
        require(digest((root / rel).read_bytes()) == expected, "INSTRUCTIONS", f"Instruction hash differs: {rel}")
    return len(actual)


def check_registered(root: Path, names: set[str]) -> set[str]:
    """Skill folders outside the curated catalog must be registered by `veyrix2 library add`: a
    sources/<id>.json record whose sha256 file list matches the folder exactly."""
    for name in sorted(names):
        folder = root / "skills" / name
        record_path = root / "sources" / (name + ".json")
        require(ID.fullmatch(name) is not None and folder.is_dir() and record_path.is_file(), "CATALOG",
                f"skills/{name} is neither in the catalog nor registered (sources/{name}.json)")
        record = load_json(record_path.read_bytes())
        files = record.get("files")
        require(record.get("id") == name and isinstance(files, dict) and "SKILL.md" in files, "REGISTERED", name)
        require(not any(p.is_symlink() for p in folder.rglob("*")), "SYMLINK", name)
        actual = {p.relative_to(folder).as_posix() for p in folder.rglob("*") if p.is_file()}
        require(actual == set(files), "INVENTORY", name)
        for rel, expected in files.items():
            safe_rel(rel)
            require(hashlib.sha256((folder / rel).read_bytes()).hexdigest() == expected, "HASH", f"{name}/{rel}")
        front = load_yaml((folder / "SKILL.md").read_text().split("---", 2)[1])
        require(front.get("name") == name and isinstance(front.get("description"), str), "FRONTMATTER", name)
    return names


def check(root: Path) -> dict:
    catalog=load_json((root/"catalog/skills.json").read_bytes()); entries=dict(catalog["skills"])
    migration=load_json((root/"catalog/migration.json").read_bytes())
    additions_path=root/"catalog/additions.json"
    additions=load_json(additions_path.read_bytes()) if additions_path.exists() else {"schema":1,"skills":{}}
    require(catalog["schema"]==migration["schema"]==additions["schema"]==1,"SCHEMA","Unsupported catalog schema")
    require(len(migration["decisions"])==95,"MIGRATION","Migration inventory must cover the reviewed 95 IDs")
    require(isinstance(additions.get("skills"),dict),"MIGRATION","Invalid additions catalog")
    updated=updated_ids(root)
    for name,entry in additions["skills"].items():
        require(name not in entries and ID.fullmatch(name) is not None,"MIGRATION","Invalid/duplicate addition")
        require(entry.get("path")=="skills/"+name and entry.get("status") in ("available","conditional"),
                "MIGRATION","Invalid addition metadata")
        require(SHA.fullmatch(entry.get("origin",{}).get("commit","")) is not None,"ORIGIN",name)
        blobs=entry.get("files_git_blob")
        require(isinstance(blobs,dict) and "SKILL.md" in blobs,"INVENTORY",name)
        if name in updated:
            check_updatable(name, entry)  # its folder is checked against sources/<id>.json below
        else:
            folder=root/entry["path"]
            require(not folder.is_symlink() and not any(p.is_symlink() for p in folder.rglob("*")), "SYMLINK", name)
            actual={p.relative_to(folder).as_posix() for p in folder.rglob("*") if p.is_file()}
            require(actual==set(blobs),"INVENTORY",name)
            require(any(Path(p).name.lower().startswith("license") for p in actual),"LICENSE",name)
            for rel,expected in blobs.items():
                if entry.get("intake"):
                    require(not ((folder/rel).stat().st_mode & 0o111), "SOURCE_TYPE", name+"/"+rel)
                safe_rel(rel); data=(folder/rel).read_bytes()
                require(git_blob(data)==expected,"HASH",name+"/"+rel)
            front=load_yaml((folder/"SKILL.md").read_text().split("---",2)[1])
            require(front.get("name")==name and isinstance(front.get("description"),str),"FRONTMATTER",name)
        check_intake(name, entry)
        entries[name]=entry
    roots={p.name for p in (root/"skills").iterdir()}
    registered=check_registered(root, roots-set(entries))
    check_registered(root, updated)
    require(roots==set(entries)|registered,"CATALOG","Catalog and source directories differ")
    count=size=0
    for name,entry in catalog["skills"].items():
        require(bool(ID.fullmatch(name)) and entry["path"]=="skills/"+name,"PATH",name)
        current=name not in updated  # an updated Skill's folder is checked against sources/<id>.json
        if not current:
            check_updatable(name, entry)
        folder=root/entry["path"]
        if current:
            paths=list(folder.rglob("*"))
            require(not any(p.is_symlink() for p in paths),"SYMLINK",name)
            actual={p.relative_to(folder).as_posix() for p in paths if p.is_file()}
            require(actual==set(entry["files"]),"INVENTORY",name)
        require(set(entry["files"])==set(entry["original_files"])|set(entry["supplements"]),"ORIGIN",name)
        adapted=entry.get("adapted_files",{})
        require(isinstance(adapted,dict) and set(adapted)<=set(entry["original_files"]),"ORIGIN",name)
        for rel,expected in entry["original_files"].items():
            require(HASH.fullmatch(expected) is not None,"ORIGIN",name+"/"+rel)
        if adapted:
            sources=entry.get("adaptation_sources")
            require(isinstance(sources,list) and bool(sources),"ORIGIN",name)
            for source in sources:
                require(isinstance(source,dict) and SHA.fullmatch(source.get("commit","")) is not None and
                        isinstance(source.get("repository"),str) and bool(source["repository"]) and
                        isinstance(source.get("path"),str) and bool(safe_rel(source["path"])) and
                        isinstance(source.get("scope"),str) and bool(source["scope"].strip()),"ORIGIN",name)
            for rel,expected in adapted.items():
                require(HASH.fullmatch(expected) is not None and expected!=entry["original_files"][rel],
                        "ORIGIN",name+"/"+rel)
        else:
            require("adaptation_sources" not in entry,"ORIGIN",name)
        if current:
            require(any(Path(p).name.lower().startswith("license") for p in actual),"LICENSE",name)
        require(SHA.fullmatch(entry["origin"]["commit"]) is not None,"ORIGIN",name)
        for rel,expected in entry["files"].items():
            safe_rel(rel)
            source_expected=adapted.get(rel,entry["original_files"].get(rel,entry["supplements"].get(rel,{}).get("sha256")))
            if current:
                data=(folder/rel).read_bytes()
                require(HASH.fullmatch(expected) is not None and digest(data)==expected,"HASH",name+"/"+rel)
                count+=1; size+=len(data)
            require(expected==source_expected,"ORIGIN",name+"/"+rel)
        if current:
            front=load_yaml((folder/"SKILL.md").read_text().split("---",2)[1])
            require(front["name"]==name and isinstance(front["description"],str),"FRONTMATTER",name)
        require(entry["status"] in ("available","conditional") and entry["host_runtime"]=="NOT_RUN","EVIDENCE",name)
    for name in entries:
        companions(name, entries)
    conflicts = check_conflicts(root, entries)
    instruction_files = check_instructions(root)
    # A KEEP whose ledger entry has a `removed` record left the library later (docs/CATALOG.md); its decision stays.
    kept={n for n,e in migration["decisions"].items() if e["decision"]=="KEEP" and not e.get("removed")}
    require(kept|{"emil-design-eng"}|set(additions["skills"])==set(entries),"MIGRATION","Historical KEEP plus additions differ from catalog")
    # Keep the historical migration ledger immutable. A later, explicit external
    # re-intake may restore an initially excluded ID only with reviewed provenance.
    for name, entry in additions["skills"].items():
        prior = migration["decisions"].get(name)
        if prior is None:
            require("reintroduced_from_exclusion" not in entry,"MIGRATION","Unexpected reintroduction marker")
            continue
        record = entry.get("reintroduced_from_exclusion")
        require(prior["decision"]=="EXCLUDE" and isinstance(record,dict),
                "MIGRATION","Addition overlaps historical decision")
        require(isinstance(record.get("reason"),str) and bool(record["reason"].strip()) and
                record.get("historical_decision")=="EXCLUDE" and
                record.get("source_commit")==entry["origin"]["commit"],
                "MIGRATION","Unreviewed historical reintroduction")
    require(all(e["decision"] in ("KEEP","EXCLUDE","DEFER") and e.get("reason") for e in migration["decisions"].values()),
            "MIGRATION","Every decision needs a reason")
    require(not (root/".apm").exists(),"SCOPE","No APM mirrors in Veyrix")
    # Last: staleness of derived quality data must not mask integrity or provenance errors.
    quality = check_quality(root)
    # Skills registered or updated by veyrix2 (sources/<id>.json) count toward files and bytes too.
    registered_files=[p for n in registered|updated for p in (root/"skills"/n).rglob("*") if p.is_file()]
    return {"result":"PASS","skills":len(entries),"registered":len(registered),"updated":len(updated),
            # An updated addition is counted once, from its folder (registered_files), not from its catalog entry.
            "files":count+sum(len(e["files_git_blob"]) for n,e in additions["skills"].items() if n not in updated)+len(registered_files),
            "bytes":size+sum((root/e["path"]/rel).stat().st_size for n,e in additions["skills"].items() if n not in updated for rel in e["files_git_blob"])
                    +sum(p.stat().st_size for p in registered_files),
            "conflicts":conflicts,"instructions":instruction_files,"quality":quality,
            "conditional":[n for n,e in entries.items() if e["status"]=="conditional"],
            "origins":dict(Counter(e.get("upstream",{}).get("sourceType","local-derived") for e in entries.values())),
            "migration":dict(Counter(e["decision"] for e in migration["decisions"].values())),
            "host_runtime":"NOT_RUN"}

if __name__=="__main__":
    args=[a for a in sys.argv[1:] if a!="--write-quality"]
    target=Path(args[0]) if args else Path(__file__).resolve().parents[1]
    if "--write-quality" in sys.argv[1:]:
        (target/"catalog/quality.json").write_bytes(encoded(compute_quality(target)))
    try: print(encoded(check(target)).decode(),end="")
    except (Error,KeyError,ValueError,OSError,TypeError) as exc:
        print(json.dumps({"result":"FAIL","message":str(exc)})); raise SystemExit(1)

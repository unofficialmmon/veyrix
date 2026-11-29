#!/usr/bin/env python3
"""Offline integrity/selection checks. Does not certify upstream code or host use."""
from __future__ import annotations
import hashlib, json, re, sys
from collections import Counter
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"src"))
from veyrix.common import HASH, ID, SHA, Error, digest, encoded, load_json, load_yaml, require, safe_rel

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


def check_design_recipes(root: Path, entries: dict) -> None:
    suite_path = root / "catalog/design-suite.json"
    recipes_path = root / "catalog/design-workflows.json"
    if not suite_path.exists() and not recipes_path.exists():
        return
    require(suite_path.exists() and recipes_path.exists(), "PROFILE", "Incomplete design suite metadata")
    suite = load_json(suite_path.read_bytes())
    recipes = load_json(recipes_path.read_bytes())
    require(suite.get("schema") == recipes.get("schema") == 1, "SCHEMA", "Invalid design metadata")
    new = set(suite["new_skills"])
    # Full intake provenance is shared by independent catalog additions.
    require(new <= {n for n, e in entries.items() if e.get("intake")}, "ORIGIN", "Design suite Skill missing intake provenance")
    require(set(suite["reused_skills"]) <= set(entries) - new, "ORIGIN", "Invalid preserved design IDs")
    grouped = set()
    for repo, source in suite["sources"].items():
        for name in source["skills"]:
            require(name in new and name not in grouped, "ORIGIN", name)
            require(entries[name]["origin"]["repository"] == repo and
                    entries[name]["origin"]["commit"] == source["commit"], "ORIGIN", name)
            grouped.add(name)
    require(grouped == new, "ORIGIN", "Missing design source group")
    seen = set()
    for recipe in recipes["workflows"]:
        require(recipe["id"] not in seen, "PROFILE", "Duplicate design recipe")
        seen.add(recipe["id"])
        spec = load_json((root / "addons" / (safe_rel(recipe["addon"]) + ".json")).read_bytes())
        selected = set().union(*(set(v) for v in spec["roles"].values()))
        require(sorted(selected) == recipe["selected_skills"], "PROFILE", recipe["id"])
        refs = set()
        for step in recipe["steps"]:
            if isinstance(step, str): refs.add(step)
            elif isinstance(step, list): refs.update(step)
            elif isinstance(step, dict): refs.add(step.get("skill", step.get("optional")))
            else: require(False, "PROFILE", "Invalid design recipe step")
        require(refs <= selected, "PROFILE", "Unselected recipe step: " + recipe["id"])
        require(recipe["accept_limitations"] == sorted(n for n in selected if entries[n]["status"] == "conditional"),
                "PROFILE", "Recipe limitation acceptance differs: " + recipe["id"])



def design_selection(name: str, entries: dict, trail: tuple = ()) -> set[str]:
    """Compute only declared companions; never infer stylistic dependencies."""
    require(name in entries, "PROFILE", "Unknown design Skill: " + name)
    require(name not in trail, "PROFILE", "Cyclic design companions: " + name)
    companions = entries[name].get("required_skills", [])
    require(isinstance(companions, list) and
            all(isinstance(n, str) and ID.fullmatch(n) for n in companions),
            "PROFILE", "Invalid design companions: " + name)
    selected = {name}
    for companion in companions:
        selected.update(design_selection(companion, entries, (*trail, name)))
    return selected


def check_design_selectors(root: Path, entries: dict) -> None:
    """Require a minimal explicit add-on for each design-suite Skill."""
    suite_path = root / "catalog/design-suite.json"
    path = root / "catalog/design-selectors.json"
    if not suite_path.exists():
        require(not path.exists(), "PROFILE", "Design selectors have no suite")
        return
    require(path.exists(), "PROFILE", "Missing individual design selectors")
    suite = load_json(suite_path.read_bytes())
    index = load_json(path.read_bytes())
    require(isinstance(index, dict) and set(index) == {"schema", "selectors"} and
            index["schema"] == 1 and isinstance(index["selectors"], dict),
            "SCHEMA", "Invalid design selectors")
    scope = set(suite["new_skills"]) | set(suite["reused_skills"])
    require(set(index["selectors"]) == scope, "PROFILE", "Incomplete design selectors")
    for name, addon in index["selectors"].items():
        require(isinstance(addon, str) and ID.fullmatch(addon) is not None,
                "PROFILE", "Invalid individual design add-on: " + name)
        definition = root / "addons" / (addon + ".json")
        require(definition.is_file(), "PROFILE", "Missing individual design add-on: " + addon)
        spec = load_json(definition.read_bytes())
        require(isinstance(spec, dict) and set(spec) == {"schema", "roles"} and
                spec["schema"] == 1 and isinstance(spec["roles"], dict),
                "PROFILE", "Invalid individual design add-on: " + addon)
        selected = set()
        for role, names in spec["roles"].items():
            require(role in ("fixer", "designer", "oracle", "librarian") and
                    isinstance(names, list) and
                    all(isinstance(n, str) and ID.fullmatch(n) for n in names) and
                    names == sorted(set(names)), "PROFILE", addon)
            selected.update(names)
        require(selected == design_selection(name, entries), "PROFILE",
                "Individual design add-on includes unrelated or missing Skills: " + addon)


def check_conflicts(root: Path, entries: dict) -> int:
    """Validate warning-only conflict rules; no single definition may ship a conflict."""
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
    for folder in ("profiles", "addons"):
        for definition in sorted((root / folder).glob("*.json")):
            selected = set().union(*(set(v) for v in load_json(definition.read_bytes())["roles"].values()))
            for name, left, right in rules:
                require(not (selected & left and selected & right), "CONFLICT",
                        f"{folder}/{definition.name} ships conflict {name}")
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
    text = (skill_dir / "SKILL.md").read_text(encoding="utf-8")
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


def compute_quality(root: Path) -> dict:
    skills = {d.name: skill_quality(d) for d in sorted((root / "skills").iterdir()) if (d / "SKILL.md").is_file()}
    summary_path = root / "evals/results/summary.json"
    if summary_path.exists():
        # Behavior (T2) verdicts come only from recorded evaluations, never from static checks.
        summary = load_json(summary_path.read_bytes())
        require(isinstance(summary, dict) and summary.get("schema") == 1 and isinstance(summary.get("skills"), dict),
                "QUALITY", "Invalid evals/results/summary.json")
        for name, record in summary["skills"].items():
            require(name in skills and isinstance(record, dict) and record.get("behavior") in BEHAVIOR_VERDICTS
                    and (root / str(record.get("evidence", ""))).is_file(), "QUALITY", f"Invalid behavior record: {name}")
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


def check(root: Path) -> dict:
    catalog=load_json((root/"catalog/skills.json").read_bytes()); entries=dict(catalog["skills"])
    migration=load_json((root/"catalog/migration.json").read_bytes())
    additions_path=root/"catalog/additions.json"
    additions=load_json(additions_path.read_bytes()) if additions_path.exists() else {"schema":1,"skills":{}}
    require(catalog["schema"]==migration["schema"]==additions["schema"]==1,"SCHEMA","Unsupported catalog schema")
    require(len(migration["decisions"])==95,"MIGRATION","Migration inventory must cover the reviewed 95 IDs")
    require(isinstance(additions.get("skills"),dict),"MIGRATION","Invalid additions catalog")
    for name,entry in additions["skills"].items():
        require(name not in entries and ID.fullmatch(name) is not None,"MIGRATION","Invalid/duplicate addition")
        require(entry.get("path")=="skills/"+name and entry.get("status") in ("available","conditional"),
                "MIGRATION","Invalid addition metadata")
        require(SHA.fullmatch(entry.get("origin",{}).get("commit","")) is not None,"ORIGIN",name)
        blobs=entry.get("files_git_blob")
        require(isinstance(blobs,dict) and "SKILL.md" in blobs,"INVENTORY",name)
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
    require(roots==set(entries),"CATALOG","Catalog and source directories differ")
    count=size=0
    for name,entry in catalog["skills"].items():
        require(bool(ID.fullmatch(name)) and entry["path"]=="skills/"+name,"PATH",name)
        folder=root/entry["path"]; paths=list(folder.rglob("*"))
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
        require(any(Path(p).name.lower().startswith("license") for p in actual),"LICENSE",name)
        require(SHA.fullmatch(entry["origin"]["commit"]) is not None,"ORIGIN",name)
        for rel,expected in entry["files"].items():
            safe_rel(rel); data=(folder/rel).read_bytes()
            require(HASH.fullmatch(expected) is not None and digest(data)==expected,"HASH",name+"/"+rel)
            source_expected=adapted.get(rel,entry["original_files"].get(rel,entry["supplements"].get(rel,{}).get("sha256")))
            require(expected==source_expected,"ORIGIN",name+"/"+rel)
            count+=1; size+=len(data)
        front=load_yaml((folder/"SKILL.md").read_text().split("---",2)[1])
        require(front["name"]==name and isinstance(front["description"],str),"FRONTMATTER",name)
        require(entry["status"] in ("available","conditional") and entry["host_runtime"]=="NOT_RUN","EVIDENCE",name)
    reachable=set()
    for folder in ("profiles","addons"):
        for path in sorted((root/folder).glob("*.json")):
            spec=load_json(path.read_bytes()); require(spec["schema"]==1 and isinstance(spec["roles"],dict),"PROFILE",path.name)
            selected=set().union(*(set(v) for v in spec["roles"].values()))
            for name in selected:
                if name in entries:
                    require(set(entries[name].get("required_skills", [])) <= selected,
                            "PROFILE", "Missing explicitly selected companion: " + path.name + "/" + name)
            for role,names in spec["roles"].items():
                require(role in ("fixer","designer","oracle","librarian"),"ROLE",role)
                require(names==sorted(set(names)) and set(names)<=set(entries),"PROFILE",path.name)
                if folder=="profiles":
                    require(all(entries[n]["status"]=="available" for n in names),"PROFILE","Conditional IDs must remain opt-in")
                reachable.update(names)
    require(reachable==set(entries),"PROFILE","Unreachable catalog entries")
    check_design_recipes(root, entries)
    check_design_selectors(root, entries)
    conflicts = check_conflicts(root, entries)
    instruction_files = check_instructions(root)
    kept={n for n,e in migration["decisions"].items() if e["decision"]=="KEEP"}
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
    for name in ("setup","sync","audit"):
        for folder in ("commands", "pi-prompts"):
            text=(root/folder/f"veyrix-{name}.md").read_text()
            require(text.startswith("---\n") and "$ARGUMENTS" in text,"COMMAND",f"{folder}/{name}")
    require(not (root/".apm").exists(),"SCOPE","No APM mirrors in Veyrix")
    # Last: staleness of derived quality data must not mask integrity or provenance errors.
    quality = check_quality(root)
    return {"result":"PASS","skills":len(entries),"files":count+sum(len(e["files_git_blob"]) for e in additions["skills"].values()),
            "bytes":size+sum((root/e["path"]/rel).stat().st_size for e in additions["skills"].values() for rel in e["files_git_blob"]),"profiles":len(list((root/"profiles").glob("*.json"))),
            "addons":len(list((root/"addons").glob("*.json"))),"conflicts":conflicts,"instructions":instruction_files,"quality":quality,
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

"""Explicit init/sync/update/audit; ordinary sync never selects a newer revision."""
from __future__ import annotations
import argparse, os, sys
from pathlib import Path
from . import __version__
from .common import Error, SHA, digest, encoded, guarded, read_regular, require
from .deploy import apply, global_ownership, plan, read_state, roots_for
from .discovery import describe, search
from .feedback import failure
from .provenance import installed_pin, installed_source
from .resolve import conflict_notes, manifest, resolve, selection, selection_conflicts
from .hosts import HOSTS, describe_hosts, selected_hosts
from .instruction_audit import audit_instructions
from . import instructions
from .scope import (GLOBAL, PROJECT, Layout, check_global_spec, check_global_writes, check_project_spec,
                    global_notes, home)
from .source import Cache, Snapshot

DEFAULT_REPOSITORY = "https://github.com/unofficialmmon/veyrix.git"

def parser() -> argparse.ArgumentParser:
    result=argparse.ArgumentParser(prog="veyrix",description=__doc__)
    result.add_argument("--version",action="version",version=__version__)
    result.add_argument("--project",type=Path,default=None,help="Git project root (default: current directory)")
    result.add_argument("--global",dest="global_scope",action="store_true",
                        help="Manage user-level Skills under HOME (~/.agents/skills); state in ~/.agents/veyrix")
    result.add_argument("--cache-dir",type=Path,default=Path(os.environ.get("XDG_CACHE_HOME",str(Path.home()/".cache")))/"veyrix")
    result.add_argument("--offline",action="store_true",help="Use cached exact commits only")
    result.add_argument("--allow-local-source",action="store_true",help="Explicit development/test-only file:// source permission")
    result.add_argument("--extra-skill-root",type=Path,action="append",default=[],help="Additional disk discovery root to check for collisions")
    commands=result.add_subparsers(dest="command",required=True)
    commands.add_parser("hosts",help="List supported host adapters; no project or network required")
    init=commands.add_parser("init",help="Create a manifest, lock and explicit profile deployment")
    init.add_argument("--profile",required=True); init.add_argument("--repository",default=DEFAULT_REPOSITORY)
    init.add_argument("--ref",help="Default: installed Git commit for this repository; named refs are preview-only")
    init.add_argument("--target",choices=("pi", "opencode-omo", "skills-only"),default=None,
                      help="Existing host preset or neutral Skill deployment (default: opencode-omo; --global: skills-only)")
    init.add_argument("--host",choices=sorted(HOSTS),action="append",default=None,
                      help="Explicit adapter; repeat for multiple hosts (requires --target skills-only)")
    init.add_argument("--instruction-host",choices=sorted(instructions.INSTRUCTION_HOSTS),action="append",default=None,
                      help="--global only: render global instructions for this host; repeat for several hosts")
    init.add_argument("--addon",action="append",default=[]); init.add_argument("--accept-limitations",action="append",default=[],metavar="SKILL_ID")
    init.add_argument("--dry-run",action="store_true")
    sync=commands.add_parser("sync",help="Reconcile manifest at the existing immutable pin"); sync.add_argument("--dry-run",action="store_true")
    update=commands.add_parser("update",help="Preview a new ref; only --apply updates project state")
    update.add_argument("--ref",required=True); update.add_argument("--apply",action="store_true")
    add=commands.add_parser("add",help="Add an add-on to the selection; preview unless --apply")
    add.add_argument("id"); add.add_argument("--accept-limitations",action="append",default=[],metavar="SKILL_ID")
    add.add_argument("--apply",action="store_true")
    remove=commands.add_parser("remove",help="Remove an add-on from the selection; preview unless --apply")
    remove.add_argument("id"); remove.add_argument("--apply",action="store_true")
    outdated=commands.add_parser("outdated",help="Compare pins of several projects with one reference; read-only")
    outdated.add_argument("paths",type=Path,nargs="*",help="Project roots; add --global to include HOME")
    outdated.add_argument("--ref",required=True,help="Reference commit or ref to compare against; nothing is applied")
    audit=commands.add_parser("audit",help="Check frozen desired state without project writes")
    audit.add_argument("--instructions",action="store_true",
                       help="Instead: read-only lint of the project's AGENTS.md/CLAUDE.md; works without Veyrix state")
    commands.add_parser("info",help="Print this project's selected IDs and limitations")
    commands.add_parser("doctor",help="Diagnose local state using cached source only; never repair or fetch")
    profiles=commands.add_parser("profiles",help="List profiles at the project or installed source pin")
    addons=commands.add_parser("addons",help="List add-ons and their limitations at the same pin")
    search=commands.add_parser("search",help="Find add-ons by ID, selected Skill IDs and descriptions at the same pin")
    search.add_argument("terms",nargs="+")
    show=commands.add_parser("profile",help="Inspect a profile definition"); subs=show.add_subparsers(dest="profile_command",required=True)
    detail=subs.add_parser("show",help="Show selected Skills, roles and limitations"); detail.add_argument("id")
    for command in (profiles,addons,search,detail):
        command.add_argument("--repository",help="Explicit catalog repository override")
        command.add_argument("--ref",help="Explicit source ref override; no automatic latest lookup")
    return result

def browse(args: argparse.Namespace, project: Path, layout: Layout) -> tuple[dict,int]:
    old,_=read_state(project,layout); raw=read_regular(guarded(project,layout.manifest))
    require((old is None)==(raw is None),"NOT_INITIALIZED","Incomplete project state; review before source selection")
    spec=manifest(raw,args.allow_local_source) if raw is not None else None
    if old is not None: require(spec["repository"]==old["repository"],"SOURCE_CHANGED","Manifest and pinned source differ")
    repo=args.repository or (spec["repository"] if spec else DEFAULT_REPOSITORY)
    if args.ref is not None: ref=args.ref
    elif old is not None and repo==old["repository"]: ref=old["commit"]
    else: ref=installed_pin(repo,args.allow_local_source)
    cache=Cache(args.cache_dir,repo,args.offline,args.allow_local_source); source=Snapshot(cache,cache.resolve(ref))
    if old is not None and repo==old["repository"] and source.commit==old["commit"]:
        require(resolve(source,spec)[0]["catalog_sha256"]==old.get("catalog_sha256"),"LOCK_MODIFIED","Locked catalog digest differs from pinned source")
    if args.command=="search": return search(source,args.terms),0
    group="addons" if args.command=="addons" else "profiles"
    return describe(source,group,args.id if args.command=="profile" else None),0

def outdated(args: argparse.Namespace) -> dict:
    """Read each pin and compare it with one reference. Shallow caches cannot prove ancestry."""
    entries=[("project",p.expanduser().absolute()) for p in args.paths]+([("global",home())] if args.global_scope else [])
    require(bool(entries),"SELECTION","Give project paths, --global, or both")
    references,rows={},[]
    for scope,root in entries:
        row={"path":str(root),"scope":scope}
        try:
            old,_=read_state(root,GLOBAL if scope=="global" else PROJECT) if root.is_dir() else (None,None)
        except Error as exc:
            rows.append({**row,"status":"INVALID_STATE","code":exc.code}); continue
        if old is None:
            rows.append({**row,"status":"NOT_INITIALIZED"}); continue
        repo=old["repository"]
        if repo not in references:
            references[repo]=Cache(args.cache_dir,repo,args.offline,args.allow_local_source).resolve(args.ref)
        rows.append({**row,"repository":repo,"commit":old["commit"],"reference":references[repo],
                     "status":"CURRENT" if old["commit"]==references[repo] else "DIFFERENT"})
    return {"result":"OUTDATED","ref":args.ref,"projects":rows,
            "notes":["Read-only. DIFFERENT means another commit, not necessarily older. "
                     "Apply per project with veyrix update --ref <FULL_SHA> --apply."],"host_runtime":"NOT_RUN"}

def edit_selection(source: Snapshot, spec: dict, args: argparse.Namespace) -> tuple[dict,dict]:
    """Return the edited, validated manifest for add/remove. Nothing else in the manifest changes."""
    new=dict(spec)
    if args.command=="add":
        require(f"addons/{args.id}.json" in source.files,"SOURCE_MISSING",
                f"No add-on {args.id} at {source.commit[:12]}; run veyrix search or veyrix addons")
        new["addons"]=sorted(set(spec["addons"])|{args.id})
        new["accept_limitations"]=sorted(set(spec["accept_limitations"])|set(args.accept_limitations))
        change={"added":args.id}
    else:
        if args.id not in spec["addons"]:
            routes,_=selection(source,spec)
            from_profile=args.id in set().union(*routes.values()) if routes else False
            raise Error("SELECTION",f"{args.id} is not a selected add-on (add-ons: {spec['addons']})"
                        +("; it comes from the profile, so choose another profile instead" if from_profile else ""))
        new["addons"]=[a for a in spec["addons"] if a!=args.id]
        routes,_=selection(source,new)
        still=set().union(*routes.values()) if routes else set()
        new["accept_limitations"]=[a for a in spec["accept_limitations"] if a in still]
        change={"removed":args.id}
    return manifest(encoded(new),args.allow_local_source),change

def run(args: argparse.Namespace) -> tuple[dict,int]:
    if args.command == "hosts":
        return {**describe_hosts(), "cli_version": __version__}, 0
    if args.command == "outdated":
        return outdated(args), 0
    global_scope=args.global_scope
    require(not (global_scope and args.project is not None),"SCOPE","--global and --project are exclusive")
    layout=GLOBAL if global_scope else PROJECT
    project=home() if global_scope else (args.project or Path.cwd()).expanduser().absolute()
    require(not project.is_symlink() and project.is_dir(),"PROJECT","Use an existing real project directory")
    discovery=args.command in ("profiles","profile","addons","search")
    project_scope=not discovery or any((project/p).exists() or (project/p).is_symlink() for p in (".git",layout.manifest,layout.lock,".veyrix"))
    cache_path=args.cache_dir.expanduser().absolute()
    if global_scope:
        # HOME is not a project: only the global state and Skill roots must stay free of the cache.
        require(not cache_path.resolve().is_relative_to((project/".agents").resolve()),"CACHE_SCOPE","Cache must be outside ~/.agents")
    else:
        require(not project_scope or not cache_path.resolve().is_relative_to(project.resolve()),"CACHE_SCOPE","Cache must be outside the project")
    require(not any(cache_path.resolve().is_relative_to(p.resolve()) for p in roots_for(project,args.extra_skill_root,HOSTS)),
            "CACHE_SCOPE","Cache must be outside active disk Skill roots")
    if discovery: return browse(args,project,layout)
    if args.command=="audit" and getattr(args,"instructions",False):
        require(not global_scope,"SCOPE","audit --instructions checks a project; global copies are audited by veyrix --global audit")
        result=audit_instructions(project); return result,1 if result["findings"] else 0
    if args.command=="doctor":
        probe=argparse.Namespace(**vars(args)); probe.command,probe.offline="audit",True
        result,status=run(probe); result["result"]="HEALTHY" if status==0 else "DRIFT"
        if status: result["next_action"]="Review veyrix sync --dry-run before applying any repair. Doctor made no project changes."
        return result,status
    if global_scope:
        # Project state at HOME would share the ownership receipt with the global scope.
        require(all(read_regular(guarded(project,p)) is None for p in (PROJECT.manifest,PROJECT.lock)),"SCOPE",
                "HOME already holds project Veyrix state (veyrix.yml/veyrix.lock.json); the global scope cannot share it")
    else:
        require((project/".git").exists(),"PROJECT","Run at a Git project root (.git directory or worktree file)")
        if project.resolve()==home().resolve():
            require(all(read_regular(guarded(project,p)) is None for p in (GLOBAL.manifest,GLOBAL.lock)),"SCOPE",
                    "HOME holds global Veyrix state; manage it with veyrix --global and run project commands below HOME")
    old,receipt=read_state(project,layout); current_manifest=read_regular(guarded(project,layout.manifest)); new_manifest=None
    if args.command=="init":
        require(old is None and current_manifest is None,"EXISTS","Veyrix state already exists here; use sync")
        if global_scope:
            require(args.target in (None,"skills-only"),"SCOPE","The global scope deploys Skills only (target skills-only)")
        target=args.target or ("skills-only" if global_scope else "opencode-omo")
        selection={"schema":1,"repository":args.repository,"profile":args.profile,
                   "addons":args.addon,"accept_limitations":args.accept_limitations}
        if target != "opencode-omo":
            selection["target"] = target
        if args.host is not None:
            selection["hosts"] = args.host
        if args.instruction_host is not None:
            selection["instruction_hosts"] = args.instruction_host
        new_manifest=encoded(selection)
        spec=manifest(new_manifest,args.allow_local_source); new_manifest=encoded(spec)
        ref=args.ref if args.ref is not None else installed_pin(spec["repository"],args.allow_local_source)
    else:
        require(old is not None and current_manifest is not None,"NOT_INITIALIZED","No complete Veyrix state; run init")
        spec=manifest(current_manifest,args.allow_local_source)
        if args.command in ("add","remove"):
            require(current_manifest==encoded(spec),"MANIFEST_FORMAT",
                    f"{layout.manifest} has hand-written formatting or comments; edit it by hand, then run sync")
        require(spec["repository"]==old["repository"],"SOURCE_CHANGED","Repository migration is not an ordinary sync/update")
        ref=args.ref if args.command=="update" else old["commit"]
    (check_global_spec if global_scope else check_project_spec)(spec)
    if (args.command=="init" and not args.dry_run) or (args.command=="update" and args.apply):
        require(SHA.fullmatch(ref) is not None,"PIN_REQUIRED","Apply requires a full commit SHA; preview named refs first")
    cache=Cache(args.cache_dir,spec["repository"],args.offline,args.allow_local_source)
    commit=cache.resolve(ref); source=Snapshot(cache,commit); selection_change=None
    if args.command in ("add","remove"):
        spec,selection_change=edit_selection(source,spec,args); new_manifest=encoded(spec)
    locked,content=resolve(source,spec)
    if global_scope:
        instructions.attach(locked,content,source,spec,project)
    if old is not None and commit==old["commit"]:
        require(locked["catalog_sha256"]==old.get("catalog_sha256"),"LOCK_MODIFIED","Locked catalog digest differs from pinned source")
    conflicts=selection_conflicts(source,locked["skills"])
    if args.command=="info":
        return {"result":"INFO","cli_version":__version__,"scope":layout.name,"commit":commit,"profile":spec["profile"],"target":spec.get("target","opencode-omo"),"skills":locked["skills"],
                "limitations":locked["limitations"],"conflicts":conflicts,"hosts":selected_hosts(spec),"host_runtime":"NOT_RUN"},0
    scope_notes=[]
    foreign=None if global_scope else global_ownership(scope_notes)
    if global_scope:
        instructions.check_existing(project,spec,receipt["files"] if receipt else {})
    editing=args.command in ("add","remove")
    change=plan(project,locked,content,old,receipt,args.extra_skill_root,None if editing else new_manifest,layout,foreign,
                new_manifest if editing else None)
    if global_scope:
        check_global_writes(change.after); scope_notes+=global_notes(spec)+instructions.notes(spec)
    change.notes+=scope_notes+conflict_notes(conflicts)
    dry=args.command=="audit" or getattr(args,"dry_run",False) or args.command in ("update","add","remove") and not args.apply
    result=change.summary() if dry else apply(change,cache.root)
    result.update({"scope":layout.name,"commit":commit,"previous_commit":old["commit"] if old else None,"profile":spec["profile"],
                   "target":spec.get("target","opencode-omo"),"hosts":selected_hosts(spec),
                   "skills":locked["skills"],"routes":locked["routes"],"limitations":list(locked["limitations"]),
                   "conflicts":conflicts,"preview":dry})
    if selection_change is not None:
        result["selection_change"]=selection_change
    if args.command=="audit":
        result["result"]="DRIFT" if change.after else "STATIC_MATCH"; return result,1 if change.after else 0
    return result,0

def main(argv: list[str] | None=None) -> int:
    args=parser().parse_args(argv)
    try: result,status=run(args)
    except Error as exc: result,status=failure(exc),2
    except (OSError,UnicodeError,KeyError,TypeError,ValueError,RecursionError) as exc:
        result,status=failure(Error("INVALID_STATE",str(exc))),2
    if args.command=="doctor":
        try: provenance=installed_source(args.allow_local_source)
        except Error: provenance={"evidence":"UNAVAILABLE","note":"Explicit project pins remain usable; new init needs --ref."}
        result.update({"installation":{"version":__version__,"source":provenance},
                       "diagnostic_scope":"STATIC_CONFIGURATION_AND_DISK_INVENTORY","source_access":"CACHE_ONLY","host_runtime":"NOT_RUN"})
    print(encoded(result).decode(),end=""); return status

if __name__=="__main__": sys.exit(main())

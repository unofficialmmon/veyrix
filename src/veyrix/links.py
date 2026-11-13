"""Leaf-only owned directory links. Never traverse links while writing."""
from __future__ import annotations

import os
import tempfile
from dataclasses import dataclass
from pathlib import Path

from .common import Error, guarded, is_link, require, safe_rel


@dataclass(frozen=True)
class Link:
    target: str


def link_path(root: Path, rel: str) -> Path:
    safe_rel(rel)
    path = Path(rel)
    # Only the final component may be a link; all parents remain guarded.
    parent = guarded(root, path.parent.as_posix())
    require(not parent.exists() or parent.is_dir(), "PATH_TYPE", f"Not a directory: {parent}")
    return parent / path.name


def read_link(path: Path) -> Link | None:
    if path.is_symlink():
        text = os.readlink(path)
        # Win32 may return backslashes for the same relative directory link.
        return Link(text.replace("\\", "/") if os.name == "nt" else text)
    require(not is_link(path) and not path.exists(), "LINK_TYPE",
            f"Expected an owned directory symlink or missing path, not a file/directory/junction: {path}")
    return None


def probe_links(cache_root: Path) -> None:
    """Apply-only capability check outside the project; no automatic fallback."""
    cache_root.mkdir(parents=True, exist_ok=True)
    try:
        with tempfile.TemporaryDirectory(prefix="link-probe-", dir=cache_root) as temp:
            root = Path(temp)
            (root / "target").mkdir()
            link = root / "link"
            try:
                link.symlink_to("target", target_is_directory=True)
                require(link.is_symlink() and link.is_dir(), "LINK_UNAVAILABLE",
                        "Directory symlinks are unavailable in this environment")
            finally:
                if link.is_symlink():
                    link.unlink()
    except OSError as exc:
        raise Error("LINK_UNAVAILABLE",
                    "Cannot create directory symlinks; use a permitted filesystem/WSL workspace or omit the requested symlink adapters (zcode/claude-code)") from exc

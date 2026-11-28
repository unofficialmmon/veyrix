"""P0 baseline: how the current CLI reacts to Skills that already sit in HOME Skill roots.

Characterization tests for docs/GLOBAL_SCOPE_P0.md. They pin today's behavior so that a later
global-scope change (P1) alters it deliberately, not by accident. Every case also checks that
neither the project nor HOME was written.

P1 (CLI 0.4.0) left all of these unchanged: they use links and copies that no global lock owns.
Owned global links are covered in tests/test_global_scope.py.
"""
from __future__ import annotations

import contextlib
import io
import json
import os
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from veyrix.cli import main
from test_stack_additions import copy_repo, inventory
from test_veyrix import REPO, commit, initialize, write

SELECTED = 'python-code-style'   # selected by the `python` profile
UNRELATED = 'humanizer'          # not selected by the test projects


def snapshot(root: Path) -> dict[str, str]:
    """Record files and symlinks under root without following links."""
    found = {}
    for directory, dirs, files in os.walk(root, followlinks=False):
        for name in dirs + files:
            path = Path(directory) / name
            rel = path.relative_to(root).as_posix()
            if path.is_symlink():
                found[rel] = 'link:' + os.readlink(path)
            elif path.is_file():
                found[rel] = 'file:' + path.read_bytes().hex()
    return found


class HomeRootBaselineTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.source = copy_repo(Path(cls.temp.name) / 'source')
        initialize(cls.source)
        cls.pin = commit(cls.source)

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def setUp(self):
        self.tempdir = tempfile.TemporaryDirectory()
        root = Path(self.tempdir.name)
        self.home = root / 'home'
        self.home.mkdir()
        self.cache = root / 'cache'
        self.project = root / 'project'
        initialize(self.project)
        write(self.project, 'AGENTS.md', 'User-owned project instructions.\n')
        self.environment = patch.dict(os.environ, {
            'HOME': str(self.home), 'XDG_CONFIG_HOME': str(self.home / '.config'),
            'OPENCODE_CONFIG_DIR': str(self.home / '.config/opencode'),
        })
        self.environment.start()
        os.environ.pop('CLAUDE_CONFIG_DIR', None)

    def tearDown(self):
        self.environment.stop()
        self.tempdir.cleanup()

    def cli(self, *args):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            code = main(['--project', str(self.project), '--cache-dir', str(self.cache),
                         '--allow-local-source', *args])
        return code, json.loads(out.getvalue())

    def init(self, *target):
        code, out = self.cli('init', '--profile', 'python', '--repository', self.source.as_uri(),
                             '--ref', self.pin, *target)
        self.assertEqual(code, 0, out)

    def plant_copy(self, root: str, name: str, source_id: str) -> Path:
        target = self.home / root / name
        shutil.copytree(REPO / 'skills' / source_id, target)
        return target

    def plant_link(self, root: str, name: str, target: Path) -> None:
        link = self.home / root / name
        link.parent.mkdir(parents=True, exist_ok=True)
        os.symlink(target, link, target_is_directory=True)

    def sync(self):
        project_before, home_before = inventory(self.project), snapshot(self.home)
        code, out = self.cli('--offline', 'sync')
        self.assertEqual(inventory(self.project), project_before, out)
        self.assertEqual(snapshot(self.home), home_before, out)
        return code, out

    def assert_noop(self):
        code, out = self.sync()
        self.assertEqual((code, out['result']), (0, 'NOOP'), out)

    def assert_blocked(self, expected):
        code, out = self.sync()
        self.assertNotEqual(code, 0, out)
        self.assertEqual(out['code'], expected, out)

    # Clean HOME and HOME with unrelated real Skills: the "two HOME" pair for a project without duplicates.
    def test_clean_home_is_noop(self):
        self.init('--target', 'pi')
        self.assert_noop()

    def test_unrelated_real_skill_in_agents_root_is_noop(self):
        self.init('--target', 'pi')
        self.plant_copy('.agents/skills', UNRELATED, UNRELATED)
        self.assert_noop()

    # A byte-identical copy of a selected Skill is still a duplicate owner.
    def test_identical_copy_of_selected_skill_in_agents_root_blocks(self):
        self.init('--target', 'pi')
        self.plant_copy('.agents/skills', SELECTED, SELECTED)
        self.assert_blocked('SKILL_COLLISION')

    # ~/.claude/skills is always scanned: one link blocks a Pi project that never selected Claude Code.
    def test_any_link_in_claude_root_blocks_pi_project(self):
        self.init('--target', 'pi')
        real = self.plant_copy('.agents/skills', UNRELATED, UNRELATED)
        self.plant_link('.claude/skills', UNRELATED, real)
        self.assert_blocked('DISCOVERY')

    # ZCode and Antigravity HOME roots are scanned only when that host is selected.
    def test_zcode_link_matters_only_when_zcode_is_selected(self):
        real = self.plant_copy('.agents/skills', UNRELATED, UNRELATED)
        self.plant_link('.zcode/skills', UNRELATED, real)
        self.init('--target', 'pi')
        self.assert_noop()

    def test_zcode_link_blocks_project_that_selects_zcode(self):
        self.init('--target', 'skills-only', '--host', 'zcode')
        real = self.plant_copy('.agents/skills', UNRELATED, UNRELATED)
        self.plant_link('.zcode/skills', UNRELATED, real)
        self.assert_blocked('DISCOVERY')

    def test_antigravity_root_matters_only_when_selected(self):
        self.plant_copy('.gemini/config/skills', SELECTED, SELECTED)
        self.init('--target', 'pi')
        self.assert_noop()

    def test_antigravity_root_blocks_project_that_selects_antigravity(self):
        self.init('--target', 'skills-only', '--host', 'antigravity')
        self.plant_copy('.gemini/config/skills', SELECTED, SELECTED)
        self.assert_blocked('SKILL_COLLISION')


if __name__ == '__main__':
    unittest.main()

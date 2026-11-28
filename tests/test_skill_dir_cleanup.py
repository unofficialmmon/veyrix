"""Removing a Skill deletes the directories it leaves empty, never the Skill root or user files."""
from __future__ import annotations

import contextlib
import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from veyrix.cli import main
from veyrix.common import encoded, load_yaml
from test_stack_additions import copy_repo, inventory
from test_veyrix import commit, initialize, write

ADDON = 'engineering-quality'
REMOVED = ('engineering-quality', 'regression-proof', 'security-review')


class SkillDirectoryCleanupTests(unittest.TestCase):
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
        home = root / 'home'
        home.mkdir()
        self.cache = root / 'cache'
        self.project = root / 'project'
        initialize(self.project)
        write(self.project, 'AGENTS.md', 'User-owned project instructions.\n')
        self.environment = patch.dict(os.environ, {
            'HOME': str(home), 'XDG_CONFIG_HOME': str(home / '.config'),
            'OPENCODE_CONFIG_DIR': str(home / '.config/opencode'),
        })
        self.environment.start()
        code, out = self.cli('init', '--target', 'pi', '--profile', 'python', '--addon', ADDON,
                             '--repository', self.source.as_uri(), '--ref', self.pin)
        self.assertEqual(code, 0, out)
        self.skills = self.project / '.agents/skills'
        self.assertTrue((self.skills / ADDON / 'references').is_dir())

    def tearDown(self):
        self.environment.stop()
        self.tempdir.cleanup()

    def cli(self, *args):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            code = main(['--project', str(self.project), '--cache-dir', str(self.cache),
                         '--allow-local-source', *args])
        return code, json.loads(out.getvalue())

    def drop_addon(self):
        spec = load_yaml((self.project / 'veyrix.yml').read_bytes())
        spec['addons'].remove(ADDON)
        write(self.project, 'veyrix.yml', encoded(spec))

    def test_removal_deletes_emptied_skill_directories_only(self):
        kept = {p.name for p in self.skills.iterdir()} - set(REMOVED)
        self.assertTrue(kept)
        kept_before = inventory(self.skills / sorted(kept)[0])
        self.drop_addon()
        code, out = self.cli('sync')
        self.assertEqual((code, out['result']), (0, 'UPDATED'), out)
        for name in REMOVED:
            self.assertFalse((self.skills / name).exists(), name)
        self.assertEqual({p.name for p in self.skills.iterdir()}, kept)
        self.assertEqual(inventory(self.skills / sorted(kept)[0]), kept_before)
        self.assertEqual(self.cli('--offline', 'audit')[1]['result'], 'STATIC_MATCH')
        self.assertEqual(self.cli('--offline', 'sync')[1]['result'], 'NOOP')

    def test_user_file_keeps_its_directory(self):
        write(self.project, '.agents/skills/' + ADDON + '/references/my-notes.md', 'mine\n')
        self.drop_addon()
        before = inventory(self.skills)
        code, out = self.cli('sync')
        self.assertNotEqual(code, 0, out)
        self.assertEqual(out['code'], 'UNOWNED', out)
        self.assertEqual(inventory(self.skills), before)


if __name__ == '__main__':
    unittest.main()

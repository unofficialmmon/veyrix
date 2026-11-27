"""plain-code pilot: selection boundary, local provenance and real CLI pin behavior."""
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
from veyrix.common import encoded, load_json
from test_stack_additions import copy_repo, inventory, read_json
from test_veyrix import REPO, commit, initialize, write

SKILL = 'plain-code'
PILOT_PROFILE = 'java-spring-maven'


def selected(path: Path) -> set[str]:
    return set().union(*map(set, read_json(path)['roles'].values()))


class PlainCodeCatalogTests(unittest.TestCase):
    def test_only_the_pilot_profile_selects_plain_code(self):
        selecting = {path.stem for folder in ('profiles', 'addons')
                     for path in (REPO / folder).glob('*.json') if SKILL in selected(path)}
        self.assertEqual(selecting, {PILOT_PROFILE})
        self.assertIn(SKILL, read_json(REPO / 'profiles' / (PILOT_PROFILE + '.json'))['roles']['fixer'])

    def test_local_provenance_and_limitations(self):
        entry = read_json(REPO / 'catalog/additions.json')['skills'][SKILL]
        self.assertEqual(entry['origin']['repository'], 'unofficialmmon/veyrix')
        self.assertNotIn('upstream', entry)
        self.assertEqual((entry['status'], entry['host_runtime']), ('available', 'NOT_RUN'))
        self.assertTrue(entry['limitations'])
        self.assertEqual(set(entry['files_git_blob']), {'LICENSE', 'SKILL.md'})

    def test_pilot_conditions_differ_only_by_plain_code(self):
        without = selected(REPO / 'profiles/java-spring.json') | selected(REPO / 'addons/maven.json')
        self.assertEqual(selected(REPO / 'profiles' / (PILOT_PROFILE + '.json')) - without, {SKILL})
        self.assertNotIn(SKILL, without)


class PlainCodePinTests(unittest.TestCase):
    """An existing pin keeps its selection until the user explicitly applies a new ref."""

    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.source = copy_repo(Path(cls.temp.name) / 'source')
        initialize(cls.source)
        cls.remove_pilot(cls.source)
        cls.old_pin = commit(cls.source)
        shutil.copytree(REPO / 'skills' / SKILL, cls.source / 'skills' / SKILL)
        for rel in ('catalog/additions.json', 'profiles/' + PILOT_PROFILE + '.json'):
            write(cls.source, rel, (REPO / rel).read_bytes())
        cls.new_pin = commit(cls.source)

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    @staticmethod
    def remove_pilot(source: Path) -> None:
        shutil.rmtree(source / 'skills' / SKILL)
        additions = load_json((source / 'catalog/additions.json').read_bytes())
        del additions['skills'][SKILL]
        write(source, 'catalog/additions.json', encoded(additions))
        profile = source / 'profiles' / (PILOT_PROFILE + '.json')
        spec = load_json(profile.read_bytes())
        spec['roles']['fixer'].remove(SKILL)
        write(source, profile.relative_to(source).as_posix(), json.dumps(spec, indent=2) + '\n')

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

    def tearDown(self):
        self.environment.stop()
        self.tempdir.cleanup()

    def cli(self, *args):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            code = main(['--project', str(self.project), '--cache-dir', str(self.cache),
                         '--allow-local-source', *args])
        return code, json.loads(out.getvalue())

    def init(self, pin):
        return self.cli('init', '--target', 'pi', '--profile', PILOT_PROFILE,
                        '--repository', self.source.as_uri(), '--ref', pin)

    def deployed(self) -> Path:
        return self.project / '.agents/skills' / SKILL

    def test_new_pin_deploys_exact_bytes_and_stays_noop(self):
        code, out = self.init(self.new_pin)
        self.assertEqual(code, 0, out)
        self.assertIn(SKILL, read_json(self.project / 'veyrix.lock.json')['skills'])
        self.assertEqual(inventory(self.deployed()), inventory(REPO / 'skills' / SKILL))
        before = inventory(self.project)
        for command, result in [('sync', 'NOOP'), ('audit', 'STATIC_MATCH')]:
            code, out = self.cli('--offline', command)
            self.assertEqual((code, out['result']), (0, result), out)
        self.assertEqual(inventory(self.project), before)
        self.assertEqual((self.project / 'AGENTS.md').read_text(), 'User-owned project instructions.\n')

    def test_old_pin_is_unchanged_until_update_apply(self):
        code, out = self.init(self.old_pin)
        self.assertEqual(code, 0, out)
        self.assertFalse(self.deployed().exists())
        before = inventory(self.project)

        code, out = self.cli('sync')
        self.assertEqual((code, out['result'], out['commit']), (0, 'NOOP', self.old_pin), out)
        code, out = self.cli('update', '--ref', self.new_pin)
        self.assertEqual(code, 0, out)
        self.assertTrue(out['preview'])
        self.assertEqual(inventory(self.project), before)

        code, out = self.cli('update', '--ref', self.new_pin, '--apply')
        self.assertEqual(code, 0, out)
        self.assertEqual(read_json(self.project / 'veyrix.lock.json')['commit'], self.new_pin)
        self.assertEqual(inventory(self.deployed()), inventory(REPO / 'skills' / SKILL))
        self.assertEqual((self.project / 'AGENTS.md').read_text(), 'User-owned project instructions.\n')


if __name__ == '__main__':
    unittest.main()

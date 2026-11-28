"""Catalog removal: removed IDs are gone, and existing pins stay safe until the user edits the manifest."""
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
from veyrix.common import encoded, load_json, load_yaml
from test_stack_additions import copy_repo, inventory, read_json
from test_veyrix import REPO, commit, initialize, write

# Owl-Listener/ai-design-skills prompt/AI-product design guides removed on 2026-11-28.
REMOVED = (
    'chain-of-thought-design', 'constraint-specification', 'context-window-design',
    'conversation-patterns', 'emotional-design', 'feedback-loops', 'few-shot-patterns',
    'frustration-detection', 'generative-ui', 'guardrail-design', 'handoff-protocols',
    'output-quality-rubrics', 'persona-architecture', 'progressive-disclosure',
    'system-prompt-structure', 'task-decomposition', 'template-design',
    'tone-calibration', 'transparency-patterns', 'trust-calibration',
)
# A real Skill with no companions or conflict rules, removed only inside the fixture.
VICTIM = 'humanizer'


def selected(path: Path) -> set[str]:
    return set().union(*map(set, read_json(path)['roles'].values()))


class RemovedCatalogTests(unittest.TestCase):
    def test_removed_ids_are_absent_everywhere(self):
        entries = read_json(REPO / 'catalog/additions.json')['skills']
        entries.update(read_json(REPO / 'catalog/skills.json')['skills'])
        for name in REMOVED:
            with self.subTest(name=name):
                self.assertNotIn(name, entries)
                self.assertFalse((REPO / 'skills' / name).exists())
                self.assertFalse((REPO / 'addons' / (name + '.json')).exists())
        for folder in ('profiles', 'addons'):
            for path in (REPO / folder).glob('*.json'):
                self.assertTrue(selected(path).isdisjoint(REMOVED), path.name)
        for rel in ('catalog/conflicts.json', 'catalog/design-selectors.json',
                    'catalog/design-workflows.json'):
            text = (REPO / rel).read_text()
            for name in REMOVED:
                self.assertNotIn('"' + name + '"', text, rel)

    def test_no_other_ai_design_skills_snapshot_remains(self):
        entries = read_json(REPO / 'catalog/additions.json')['skills']
        origins = {e['origin']['repository'] for e in entries.values()}
        self.assertNotIn('Owl-Listener/ai-design-skills', origins)


class RemovalPinTests(unittest.TestCase):
    """A new pin without a selected Skill blocks update without writes; sync keeps the old pin."""

    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.source = copy_repo(Path(cls.temp.name) / 'source')
        initialize(cls.source)
        cls.old_pin = commit(cls.source)
        shutil.rmtree(cls.source / 'skills' / VICTIM)
        (cls.source / 'addons' / (VICTIM + '.json')).unlink()
        additions = load_json((cls.source / 'catalog/additions.json').read_bytes())
        del additions['skills'][VICTIM]
        write(cls.source, 'catalog/additions.json', encoded(additions))
        cls.new_pin = commit(cls.source)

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

    def tearDown(self):
        self.environment.stop()
        self.tempdir.cleanup()

    def cli(self, *args):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            code = main(['--project', str(self.project), '--cache-dir', str(self.cache),
                         '--allow-local-source', *args])
        return code, json.loads(out.getvalue())

    def deployed(self) -> Path:
        return self.project / '.agents/skills' / VICTIM

    def test_update_blocks_until_manifest_drops_the_removed_addon(self):
        code, out = self.cli('init', '--target', 'pi', '--profile', 'python', '--addon', VICTIM,
                             '--repository', self.source.as_uri(), '--ref', self.old_pin)
        self.assertEqual(code, 0, out)
        self.assertTrue(self.deployed().is_dir())
        before = inventory(self.project)

        code, out = self.cli('--offline', 'sync')
        self.assertEqual((code, out['result'], out['commit']), (0, 'NOOP', self.old_pin), out)
        self.assertEqual(inventory(self.project), before)

        for extra in ((), ('--apply',)):
            with self.subTest(update=extra):
                code, out = self.cli('update', '--ref', self.new_pin, *extra)
                self.assertNotEqual(code, 0, out)
                self.assertIn(VICTIM, json.dumps(out))
                self.assertEqual(inventory(self.project), before)
        self.assertEqual(read_json(self.project / 'veyrix.lock.json')['commit'], self.old_pin)

        spec = load_yaml((self.project / 'veyrix.yml').read_bytes())
        spec['addons'].remove(VICTIM)
        write(self.project, 'veyrix.yml', encoded(spec))
        code, out = self.cli('update', '--ref', self.new_pin, '--apply')
        self.assertEqual(code, 0, out)
        self.assertEqual(read_json(self.project / 'veyrix.lock.json')['commit'], self.new_pin)
        self.assertNotIn(VICTIM, read_json(self.project / 'veyrix.lock.json')['skills'])
        # Existing apply behavior deletes owned files and leaves the empty directory.
        self.assertEqual(inventory(self.deployed()) if self.deployed().exists() else {}, {})
        code, out = self.cli('--offline', 'audit')
        self.assertEqual((code, out['result']), (0, 'STATIC_MATCH'), out)
        self.assertEqual((self.project / 'AGENTS.md').read_text(), 'User-owned project instructions.\n')


if __name__ == '__main__':
    unittest.main()

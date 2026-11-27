"""The Worpsense add-ons deploy from an exact Git pin, not from runtime installers."""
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
from test_veyrix import REPO, commit, git, initialize, write

ADDED = (
    'aftereffects-motion', 'algorithmic-art', 'banana', 'blender-motion', 'brandkit',
    'canvas-design', 'chain-of-thought-design', 'component-spec', 'constraint-specification',
    'context-window-design', 'conversation-patterns', 'design-motion-principles',
    'emotional-design', 'feedback-loops', 'few-shot-patterns', 'frustration-detection',
    'generative-ui', 'guardrail-design', 'handoff-protocols', 'nano-banana',
    'output-quality-rubrics', 'persona-architecture', 'progressive-disclosure',
    'remotion-motion-graphics', 'remotion-production', 'system-prompt-structure',
    'task-decomposition', 'template-design', 'theme-factory', 'tone-calibration',
    'transparency-patterns', 'trust-calibration',
)


def read_json(path):
    return json.loads(path.read_bytes())


def inventory(root):
    return {p.relative_to(root).as_posix(): p.read_bytes() for p in root.rglob('*')
            if '.git' not in p.relative_to(root).parts and p.is_file()}


class WorpsenseIntakeTests(unittest.TestCase):
    def test_addons_are_individual_and_opt_in(self):
        entries = read_json(REPO / 'catalog/additions.json')['skills']
        for name in ADDED:
            with self.subTest(name=name):
                addon = read_json(REPO / 'addons' / (name + '.json'))
                self.assertEqual(list(addon['roles'].values()), [[name]])
                self.assertEqual(entries[name]['origin']['commit'], entries[name]['upstream']['revision'])
                self.assertEqual(entries[name]['host_runtime'], 'NOT_RUN')
        for profile in (REPO / 'profiles').glob('*.json'):
            selected = set().union(*read_json(profile)['roles'].values())
            self.assertTrue(selected.isdisjoint(ADDED), profile.name)

    def test_pi_exact_pin_requires_acceptance_then_deploys_complete_trees(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            source = root / 'source'
            shutil.copytree(REPO, source, ignore=shutil.ignore_patterns('.git', '__pycache__', '*.egg-info'))
            initialize(source)
            pin = commit(source)
            git(root, 'clone', '--bare', '--no-local', str(source), str(root / 'remote.git'))
            project = root / 'project'
            initialize(project)
            write(project, 'AGENTS.md', 'User-owned project instructions.\n')
            write(project, '.opencode/oh-my-opencode-slim.jsonc', '{// user-owned\n"mcps": ["manual"]\n}\n')
            home = root / 'home'
            home.mkdir()

            def cli(*args):
                with patch.dict(os.environ, {'HOME': str(home), 'XDG_CONFIG_HOME': str(home / '.config'),
                                              'OPENCODE_CONFIG_DIR': str(home / '.config/opencode')}):
                    with contextlib.redirect_stdout(io.StringIO()) as out:
                        code = main(['--project', str(project), '--cache-dir', str(root / 'cache'),
                                     '--allow-local-source', *args])
                return code, json.loads(out.getvalue())

            args = ('init', '--target', 'pi', '--profile', 'frontend-web', '--repository',
                    (root / 'remote.git').as_uri(), '--ref', pin)
            before = inventory(project)
            code, result = cli(*args, '--addon', 'nano-banana')
            self.assertNotEqual(code, 0)
            self.assertEqual(result['code'], 'LIMITATIONS')
            self.assertEqual(inventory(project), before)

            entries = read_json(source / 'catalog/additions.json')['skills']
            conditional = [name for name in ADDED if entries[name]['status'] == 'conditional']
            options = [arg for name in ADDED for arg in ('--addon', name)]
            options += [arg for name in conditional for arg in ('--accept-limitations', name)]
            code, result = cli(*args, *options)
            self.assertEqual(code, 0, result)
            lock = read_json(project / 'veyrix.lock.json')
            base = read_json(source / 'profiles/frontend-web.json')['roles']
            self.assertEqual(set(lock['skills']), set(ADDED).union(*base.values()))
            self.assertEqual(lock['commit'], pin)
            for name in ADDED:
                with self.subTest(deployed=name):
                    deployed = project / '.agents/skills' / name
                    self.assertEqual(inventory(deployed), inventory(source / 'skills' / name))
                    self.assertFalse(any(path.stat().st_mode & 0o111 for path in deployed.rglob('*') if path.is_file()))
            after = inventory(project)
            self.assertEqual({p: after[p] for p in before}, before)
            self.assertFalse((project / '.claude').exists())
            self.assertEqual(list(home.iterdir()), [])
            self.assertEqual(cli('--offline', 'audit')[0], 0)
            code, result = cli('--offline', 'sync')
            self.assertEqual((code, result['result']), (0, 'NOOP'))
            self.assertEqual(inventory(project), after)

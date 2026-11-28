"""Overlap guidance: conflict rule integrity, warning-only CLI outcomes and lean add-ons."""
from __future__ import annotations

import contextlib
import io
import json
import os
import re
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from veyrix.cli import main
from veyrix.common import Error, encoded
from test_catalog import checker
from test_veyrix import REPO, commit, initialize, write


def read_json(path: Path):
    return json.loads(path.read_bytes())


def inventory(root: Path):
    return {p.relative_to(root).as_posix(): p.read_bytes()
            for p in root.rglob('*') if p.is_file() and '.git' not in p.relative_to(root).parts}


def copy_repo(target: Path) -> Path:
    shutil.copytree(REPO, target, ignore=shutil.ignore_patterns('.git', '__pycache__', '*.egg-info'))
    return target


class ConflictCatalogTests(unittest.TestCase):
    def setUp(self):
        self.tempdir = tempfile.TemporaryDirectory()
        self.root = copy_repo(Path(self.tempdir.name) / 'repo')
        self.path = self.root / 'catalog/conflicts.json'

    def tearDown(self):
        self.tempdir.cleanup()

    def assert_conflict_error(self, message):
        with self.assertRaises(Error) as exc:
            checker.check(self.root)
        self.assertEqual(exc.exception.code, 'CONFLICT')
        self.assertIn(message, str(exc.exception))

    def test_real_rules_pass_and_are_counted(self):
        self.assertEqual(checker.check(REPO)['conflicts'], 7)

    def test_unknown_skill_in_rule_fails(self):
        data = read_json(self.path)
        data['conflicts'][0]['skills_b'] = ['not-a-skill']
        write(self.root, 'catalog/conflicts.json', encoded(data))
        self.assert_conflict_error('Unknown or unsorted conflict Skill')

    def test_overlapping_sides_fail(self):
        data = read_json(self.path)
        data['conflicts'][0]['skills_b'] = ['impeccable']
        write(self.root, 'catalog/conflicts.json', encoded(data))
        self.assert_conflict_error('Overlapping conflict sides')

    def test_definition_that_ships_a_conflict_fails(self):
        write(self.root, 'addons/zz-conflict.json',
              encoded({'roles': {'designer': ['impeccable', 'ui-craft']}, 'schema': 1}))
        self.assert_conflict_error('addons/zz-conflict.json ships conflict impeccable-vs-ui-craft')

    def test_inter_rule_matches_actual_typeui_fonts(self):
        rule = next(r for r in read_json(REPO / 'catalog/conflicts.json')['conflicts']
                    if r['id'] == 'no-ai-slop-vs-inter-defaults')
        actual = sorted(p.parent.name for p in (REPO / 'skills').glob('typeui-*/DESIGN.md')
                        if 'fontFamily: "Inter"' in p.read_text())
        self.assertEqual(sorted(n for n in rule['skills_b'] if n.startswith('typeui-')), actual)

    def test_typeui_family_table_covers_each_style_once(self):
        text = (REPO / 'docs/SKILL_OVERLAP.md').read_text()
        section = text.split('## TypeUI 스타일 계열', 1)[1].split('\n## ', 1)[0]
        table = section.split('| --- | --- |', 1)[1]
        rows = [line for line in table.splitlines() if line.startswith('| ')]
        listed = [m for row in rows for m in re.findall(r'`([a-z-]+)`', row.split('|')[2])]
        actual = sorted(p.stem[len('typeui-'):] for p in (REPO / 'addons').glob('typeui-*.json'))
        self.assertEqual(sorted(listed), actual)
        self.assertEqual(len(listed), len(set(listed)))


class ConflictCLITests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.source = copy_repo(Path(cls.temp.name) / 'source')
        initialize(cls.source)
        cls.pin = commit(cls.source)
        cls.legacy = copy_repo(Path(cls.temp.name) / 'legacy')
        (cls.legacy / 'catalog/conflicts.json').unlink()
        initialize(cls.legacy)
        cls.legacy_pin = commit(cls.legacy)

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def setUp(self):
        self.tempdir = tempfile.TemporaryDirectory()
        self.root = Path(self.tempdir.name)
        self.home = self.root / 'home'
        self.home.mkdir()
        self.cache = self.root / 'cache'
        self.environment = patch.dict(os.environ, {
            'HOME': str(self.home), 'XDG_CONFIG_HOME': str(self.home / '.config'),
            'OPENCODE_CONFIG_DIR': str(self.home / '.config/opencode'),
        })
        self.environment.start()

    def tearDown(self):
        self.environment.stop()
        self.tempdir.cleanup()

    def cli(self, project, *args):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            code = main(['--project', str(project), '--cache-dir', str(self.cache),
                         '--allow-local-source', *args])
        return code, json.loads(out.getvalue())

    def init(self, project, addons, accept=(), source=None, pin=None):
        source = source or self.source
        args = ['init', '--target', 'pi', '--profile', 'frontend-web',
                '--repository', source.as_uri(), '--ref', pin or self.pin]
        for addon in addons:
            args.extend(['--addon', addon])
        for name in accept:
            args.extend(['--accept-limitations', name])
        return self.cli(project, *args)

    def conflict_notes(self, out):
        return [n for n in out['notes'] if n.startswith('Selection conflict ')]

    def test_conflict_warns_but_deploys_and_sync_stays_noop(self):
        project = self.root / 'project'
        initialize(project)
        code, out = self.init(project, ('impeccable', 'ui-craft'), ('impeccable',))
        self.assertEqual(code, 0, out)
        self.assertEqual([c['id'] for c in out['conflicts']], ['impeccable-vs-ui-craft'])
        self.assertEqual((out['conflicts'][0]['skills_a'], out['conflicts'][0]['skills_b']),
                         (['impeccable'], ['ui-craft']))
        self.assertEqual(len(self.conflict_notes(out)), 1)
        self.assertIn('Warning only', self.conflict_notes(out)[0])
        for name in ('impeccable', 'ui-craft'):
            self.assertTrue((project / '.agents/skills' / name / 'SKILL.md').is_file(), name)
        lock = read_json(project / 'veyrix.lock.json')
        self.assertNotIn('conflicts', lock)
        before = inventory(project)
        code, out = self.cli(project, '--offline', 'sync')
        self.assertEqual((code, out['result']), (0, 'NOOP'), out)
        self.assertEqual(len(self.conflict_notes(out)), 1)
        code, out = self.cli(project, '--offline', 'audit')
        self.assertEqual((code, out['result']), (0, 'STATIC_MATCH'), out)
        self.assertEqual([c['id'] for c in out['conflicts']], ['impeccable-vs-ui-craft'])
        code, out = self.cli(project, '--offline', 'info')
        self.assertEqual(code, 0, out)
        self.assertEqual([c['id'] for c in out['conflicts']], ['impeccable-vs-ui-craft'])
        self.assertEqual(inventory(project), before)

    def test_superpowers_snapshots_are_opt_in_and_conflict_only_warns(self):
        entries = read_json(self.source / 'catalog/additions.json')['skills']
        names = sorted(name for name, entry in entries.items()
                       if entry['origin']['repository'] == 'obra/superpowers')
        self.assertEqual(len(names), 14)
        self.assertNotIn('writing-skills', names)
        for name in names:
            addon = read_json(self.source / 'addons' / (name + '.json'))
            self.assertEqual(list(addon['roles'].values()), [[name]])
            self.assertEqual(entries[name]['intake']['kind'], 'preserved')
        for path in (self.source / 'profiles').glob('*.json'):
            self.assertTrue(set(names).isdisjoint(set().union(*read_json(path)['roles'].values())), path.name)

        project = self.root / 'project'
        initialize(project)
        write(project, 'AGENTS.md', 'User-owned project instructions.\n')
        write(project, '.opencode/oh-my-opencode-slim.jsonc', '{// leave untouched\n"mcps": ["manual"]\n}\n')
        initial = inventory(project)
        code, out = self.init(project, ('executing-plans',))
        self.assertEqual((code, out['code']), (2, 'LIMITATIONS'), out)
        self.assertEqual(inventory(project), initial)

        # A user can choose either execution mode alone without a conflict.
        solo = self.root / 'solo'
        initialize(solo)
        code, out = self.init(solo, ('executing-plans',), ('executing-plans',))
        self.assertEqual(code, 0, out)
        self.assertEqual(out['conflicts'], [])
        self.assertFalse((solo / '.agents/skills/subagent-driven-development').exists())

        accept = [name for name in names if entries[name]['status'] == 'conditional']
        code, out = self.init(project, names, accept)
        self.assertEqual(code, 0, out)
        self.assertEqual([c['id'] for c in out['conflicts']], ['superpowers-plan-execution-modes'])
        lock = read_json(project / 'veyrix.lock.json')
        base = read_json(self.source / 'profiles/frontend-web.json')['roles']
        self.assertEqual(set(lock['skills']), set(names).union(*base.values()))
        self.assertEqual(lock['commit'], self.pin)
        self.assertNotIn('conflicts', lock)
        for name in names:
            installed = project / '.agents/skills' / name
            self.assertEqual(inventory(installed), inventory(self.source / 'skills' / name))
            self.assertFalse(any(p.stat().st_mode & 0o111 for p in installed.rglob('*') if p.is_file()))
        after = inventory(project)
        self.assertEqual({name: after[name] for name in initial}, initial)
        self.assertFalse((project / '.pi/extensions').exists())
        self.assertEqual(list(self.home.iterdir()), [])
        code, out = self.cli(project, '--offline', 'sync')
        self.assertEqual((code, out['result']), (0, 'NOOP'), out)
        self.assertEqual([c['id'] for c in out['conflicts']], ['superpowers-plan-execution-modes'])
        code, out = self.cli(project, '--offline', 'audit')
        self.assertEqual((code, out['result']), (0, 'STATIC_MATCH'), out)
        self.assertEqual(inventory(project), after)

    def test_only_selected_members_are_reported(self):
        project = self.root / 'project'
        initialize(project)
        code, out = self.init(project, ('typeui-minimal', 'unslop-ui'))
        self.assertEqual(code, 0, out)
        self.assertEqual(out['conflicts'], [{
            'id': 'no-ai-slop-vs-inter-defaults', 'skills_a': ['no-ai-slop'],
            'skills_b': ['typeui-minimal'], 'reason': out['conflicts'][0]['reason']}])

    def test_non_conflicting_style_reports_nothing(self):
        project = self.root / 'project'
        initialize(project)
        code, out = self.init(project, ('typeui-paper', 'unslop-ui'))
        self.assertEqual(code, 0, out)
        self.assertEqual(out['conflicts'], [])
        self.assertEqual(self.conflict_notes(out), [])

    def test_lean_addons_deploy_one_direction_skill_without_acceptance(self):
        base = {'frontend-design', 'web-design-guidelines'}
        expected = {
            'design-landing-core': {'design-taste-frontend', 'emil-design-eng'},
            'design-portfolio-core': {'emil-design-eng', 'frontend-design'},
        }
        for addon, skills in expected.items():
            with self.subTest(addon=addon):
                project = self.root / addon
                initialize(project)
                code, out = self.init(project, (addon,))
                self.assertEqual(code, 0, out)
                lock = read_json(project / 'veyrix.lock.json')
                self.assertEqual(set(lock['skills']), base | skills)
                self.assertNotIn('impeccable', lock['skills'])
                self.assertEqual(out['conflicts'], [])
                code, out = self.cli(project, '--offline', 'sync')
                self.assertEqual((code, out['result']), (0, 'NOOP'), out)

    def test_pin_without_conflict_rules_reports_nothing(self):
        project = self.root / 'project'
        initialize(project)
        code, out = self.init(project, ('impeccable', 'ui-craft'), ('impeccable',),
                              self.legacy, self.legacy_pin)
        self.assertEqual(code, 0, out)
        self.assertEqual(out['conflicts'], [])
        self.assertEqual(self.conflict_notes(out), [])

    def test_malformed_rules_block_before_writes(self):
        broken = copy_repo(self.root / 'broken')
        write(broken, 'catalog/conflicts.json', encoded({'schema': 1, 'conflicts': 'bad'}))
        initialize(broken)
        pin = commit(broken)
        project = self.root / 'project'
        initialize(project)
        before = inventory(project)
        code, out = self.init(project, ('ui-craft',), source=broken, pin=pin)
        self.assertEqual((code, out['code']), (2, 'CATALOG'), out)
        self.assertEqual(inventory(project), before)


if __name__ == '__main__':
    unittest.main()

"""Independent design add-ons and ownership-safe, exact-pin CLI transitions."""
from __future__ import annotations

import contextlib
import copy
import io
import json
import os
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from veyrix.cli import main
from veyrix.common import Error, encoded
from test_catalog import checker
from test_design_suite import inventory, read_json
from test_veyrix import REPO, commit, initialize, write


def catalog():
    result = read_json(REPO / 'catalog/skills.json')['skills']
    result.update(read_json(REPO / 'catalog/additions.json')['skills'])
    return result


class IndividualDesignCatalogTests(unittest.TestCase):
    def selector_fixture(self, root):
        shutil.copytree(REPO / 'addons', root / 'addons')
        for name in ('design-suite.json', 'design-selectors.json'):
            write(root, 'catalog/' + name, (REPO / 'catalog' / name).read_bytes())

    def test_every_design_skill_has_only_declared_companions(self):
        entries = catalog()
        checker.check_design_selectors(REPO, entries)
        index = read_json(REPO / 'catalog/design-selectors.json')['selectors']
        self.assertEqual(len(index), 132)
        self.assertEqual(index['emil-design-eng'], 'emil-design-eng')
        singleton = 0
        for name, addon in index.items():
            roles = read_json(REPO / 'addons' / (addon + '.json'))['roles']
            selected = set().union(*(set(v) for v in roles.values()))
            self.assertEqual(selected, checker.design_selection(name, entries), name)
            singleton += selected == {name}
        self.assertEqual(singleton, 102)

    def test_missing_index_or_selector_is_rejected(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td); self.selector_fixture(root)
            path = root / 'catalog/design-selectors.json'
            obj = read_json(path)
            path.unlink()
            with self.assertRaises(Error):
                checker.check_design_selectors(root, catalog())
            obj['selectors'].pop('emil-design-eng')
            write(root, 'catalog/design-selectors.json', encoded(obj))
            with self.assertRaises(Error):
                checker.check_design_selectors(root, catalog())

    def test_unrelated_skills_and_missing_companions_are_rejected(self):
        cases = {
            'emil-design-eng': ['design-taste-frontend', 'emil-design-eng'],
            'ui-craft-animate': ['ui-craft-animate'],
            'gstack-design-review-only': ['gstack-design-review', 'gstack-plan-design-review'],
            'stitch-generate-design': ['stitch-generate-design'],
        }
        with tempfile.TemporaryDirectory() as td:
            root = Path(td); self.selector_fixture(root)
            for addon, names in cases.items():
                with self.subTest(addon=addon):
                    path = root / 'addons' / (addon + '.json')
                    original = path.read_bytes()
                    path.write_bytes(encoded({'schema': 1, 'roles': {'designer': names}}))
                    with self.assertRaises(Error) as exc:
                        checker.check_design_selectors(root, catalog())
                    self.assertEqual(exc.exception.code, 'PROFILE')
                    path.write_bytes(original)

    def test_cyclic_or_unknown_companions_are_rejected(self):
        for required in (['emil-design-eng'], ['missing-design-skill']):
            entries = copy.deepcopy(catalog())
            entries['emil-design-eng']['required_skills'] = required
            with self.subTest(required=required), self.assertRaises(Error):
                checker.design_selection('emil-design-eng', entries)

    def test_existing_bundle_and_alias_meanings_remain_distinct(self):
        index = read_json(REPO / 'catalog/design-selectors.json')['selectors']
        self.assertEqual(index['mobile-native'], 'mobile-web')
        self.assertEqual(index['animate-expo'], 'expo-motion')
        self.assertEqual(index['gstack-design-review'], 'gstack-design-review-only')
        self.assertEqual(read_json(REPO / 'addons/gstack-design-review.json')['roles'],
                         {'designer': ['gstack-design-review', 'gstack-plan-design-review']})
        self.assertEqual(read_json(REPO / 'addons/frontend-craft.json')['roles'], {'designer': [
            'animate', 'design-taste-frontend', 'emil-design-eng',
            'redesign-existing-projects', 'review-animations', 'web-design-guidelines',
        ]})


class IndividualDesignCLITests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.source = Path(cls.temp.name) / 'source'
        shutil.copytree(REPO, cls.source, ignore=shutil.ignore_patterns('.git', '__pycache__', '*.egg-info'))
        initialize(cls.source)
        # Model an older pin without the new Emil/motion selectors. Preserve all
        # complete Skill bodies/resources; fixtures do not run imported scripts.
        names = ('emil-design-eng', 'animate', 'review-animations', 'web-design-guidelines')
        saved = {n: (cls.source / 'addons' / (n + '.json')).read_bytes() for n in names}
        for name in names:
            (cls.source / 'addons' / (name + '.json')).unlink()
        cls.old_pin = commit(cls.source)
        for name, content in saved.items():
            write(cls.source, 'addons/' + name + '.json', content)
        cls.pin = commit(cls.source)
        roles = read_json(cls.source / 'profiles/react-vite.json')['roles']
        cls.base = set().union(*(set(v) for v in roles.values()))

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def setUp(self):
        self.tempdir = tempfile.TemporaryDirectory()
        self.addCleanup(self.tempdir.cleanup)
        self.root = Path(self.tempdir.name)
        self.home = self.root / 'home'; self.home.mkdir()
        self.cache = self.root / 'cache'
        env = patch.dict(os.environ, {'HOME': str(self.home),
                         'XDG_CONFIG_HOME': str(self.home / '.config'),
                         'OPENCODE_CONFIG_DIR': str(self.home / '.config/opencode')})
        env.start(); self.addCleanup(env.stop)

    def project(self, name):
        project = self.root / name; initialize(project)
        write(project, 'AGENTS.md', 'Keep user instructions.\n')
        write(project, 'app.txt', 'Keep application code.\n')
        write(project, '.opencode/oh-my-opencode-slim.jsonc',
              '// manual config\n{"agents":{"designer":{"skills_add":["manual"]}},"theme":"keep"}\n')
        return project

    def cli(self, project, *args):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            code = main(['--project', str(project), '--cache-dir', str(self.cache),
                         '--allow-local-source', *args])
        return code, json.loads(out.getvalue())

    def init(self, project, addons, target='pi', pin=None, accept=()):
        args = ['init', '--profile', 'react-vite', '--target', target,
                '--repository', self.source.as_uri(), '--ref', pin or self.pin]
        for addon in addons:
            args.extend(['--addon', addon])
        for name in accept:
            args.extend(['--accept-limitations', name])
        code, out = self.cli(project, *args)
        self.assertEqual(code, 0, out)

    def choose(self, project, addons):
        spec = read_json(project / 'veyrix.yml')
        spec['addons'] = addons
        write(project, 'veyrix.yml', encoded(spec))

    def assert_selection(self, project, extra):
        lock = read_json(project / 'veyrix.lock.json')
        self.assertEqual(set(lock['skills']), self.base | set(extra))
        actual = {p.name for p in (project / '.agents/skills').iterdir() if (p / 'SKILL.md').is_file()}
        self.assertEqual(actual, self.base | set(extra))
        for name in extra:
            self.assertEqual(inventory(project / '.agents/skills' / name),
                             inventory(self.source / 'skills' / name))
        self.assertEqual((project / 'AGENTS.md').read_text(), 'Keep user instructions.\n')
        self.assertEqual((project / 'app.txt').read_text(), 'Keep application code.\n')

    def assert_noop(self, project):
        before = inventory(project)
        code, out = self.cli(project, '--offline', 'sync')
        self.assertEqual((code, out['result']), (0, 'NOOP'), out)
        self.assertEqual(inventory(project), before)
        code, out = self.cli(project, '--offline', 'audit')
        self.assertEqual((code, out['result']), (0, 'STATIC_MATCH'), out)
        self.assertEqual(inventory(project), before)

    def test_emil_alone_both_targets(self):
        for target in ('pi', 'opencode-omo'):
            with self.subTest(target=target):
                project = self.project(target)
                manual = (project / '.opencode/oh-my-opencode-slim.jsonc').read_bytes()
                self.init(project, ['emil-design-eng'], target)
                self.assert_selection(project, ['emil-design-eng'])
                self.assert_noop(project)
                if target == 'pi':
                    self.assertEqual((project / '.opencode/oh-my-opencode-slim.jsonc').read_bytes(), manual)
                else:
                    from veyrix.jsonc import parse
                    omo = parse((project / '.opencode/oh-my-opencode-slim.jsonc').read_text()).value
                    self.assertEqual(omo['agents']['designer']['skills_add'], ['manual', 'emil-design-eng'])

    def test_add_emil_to_existing_motion_without_taste(self):
        for target in ('pi', 'opencode-omo'):
            with self.subTest(target=target):
                project = self.project(target)
                self.init(project, ['animate', 'review-animations'], target)
                before = {n: inventory(project / '.agents/skills' / n)
                          for n in ('animate', 'review-animations')}
                chosen = ['animate', 'emil-design-eng', 'review-animations']
                self.choose(project, chosen)
                code, out = self.cli(project, '--offline', 'sync')
                self.assertEqual(code, 0, out)
                self.assert_selection(project, chosen)
                for name, content in before.items():
                    self.assertEqual(inventory(project / '.agents/skills' / name), content)
                self.assert_noop(project)

    def test_old_bundle_update_never_restores_deleted_taste(self):
        for target in ('pi', 'opencode-omo'):
            with self.subTest(target=target):
                project = self.project(target)
                self.init(project, ['frontend-craft'], target, pin=self.old_pin)
                shutil.rmtree(project / '.agents/skills/design-taste-frontend')
                kept = ['animate', 'emil-design-eng', 'review-animations', 'web-design-guidelines']
                retained = {n: inventory(project / '.agents/skills' / n) for n in kept}
                self.choose(project, kept)
                before = inventory(project)
                # Frozen sync must not silently find a newer source or restore Taste.
                code, out = self.cli(project, '--offline', 'sync', '--dry-run')
                self.assertEqual(code, 2, out)
                self.assertEqual(inventory(project), before)
                code, out = self.cli(project, 'update', '--ref', self.pin)
                self.assertEqual(code, 0, out)
                self.assertNotIn('design-taste-frontend', out['skills'])
                self.assertNotIn('redesign-existing-projects', out['skills'])
                self.assertEqual(inventory(project), before)
                self.assertEqual(read_json(project / 'veyrix.lock.json')['commit'], self.old_pin)
                code, out = self.cli(project, 'update', '--ref', self.pin, '--apply')
                self.assertEqual(code, 0, out)
                self.assert_selection(project, kept)
                self.assertEqual(read_json(project / 'veyrix.lock.json')['commit'], self.pin)
                for name, content in retained.items():
                    self.assertEqual(inventory(project / '.agents/skills' / name), content)
                self.assert_noop(project)

    def test_vendor_selectors_keep_only_required_companions(self):
        entries = catalog()
        index = read_json(REPO / 'catalog/design-selectors.json')['selectors']
        for name in ('fixing-accessibility', 'ui-craft-animate', 'stitch-generate-design',
                     'gstack-design-review', 'gstack-plan-design-review'):
            with self.subTest(skill=name):
                project = self.project(name)
                selected = checker.design_selection(name, entries)
                accept = sorted(n for n in selected if entries[n]['status'] == 'conditional')
                self.init(project, [index[name]], accept=accept)
                self.assert_selection(project, selected)

    def test_conditional_selector_still_requires_acceptance(self):
        project = self.project('conditional'); before = inventory(project)
        code, out = self.cli(project, 'init', '--profile', 'react-vite', '--target', 'pi',
                             '--addon', 'stitch-react-components', '--repository', self.source.as_uri(),
                             '--ref', self.pin)
        self.assertEqual((code, out['code']), (2, 'LIMITATIONS'), out)
        self.assertEqual(inventory(project), before)

    def test_modified_managed_emil_blocks_removal(self):
        project = self.project('modified')
        self.init(project, ['emil-design-eng'])
        write(project, '.agents/skills/emil-design-eng/SKILL.md', 'User-owned edit.\n')
        self.choose(project, [])
        before = inventory(project)
        code, out = self.cli(project, '--offline', 'sync')
        self.assertEqual((code, out['code']), (2, 'MANAGED_MODIFIED'), out)
        self.assertEqual(inventory(project), before)


if __name__ == '__main__':
    unittest.main()

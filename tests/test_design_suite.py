"""Pinned design snapshot provenance and real, isolated CLI deployment coverage."""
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
from test_veyrix import REPO, commit, initialize, write


def read_json(path: Path):
    return json.loads(path.read_bytes())


def inventory(root: Path):
    return {p.relative_to(root).as_posix(): p.read_bytes()
            for p in root.rglob('*') if p.is_file() and '.git' not in p.relative_to(root).parts}


class DesignProvenanceTests(unittest.TestCase):
    def test_requested_inventory_and_namespaces(self):
        suite = read_json(REPO / 'catalog/design-suite.json')
        entries = read_json(REPO / 'catalog/additions.json')['skills']
        self.assertEqual(len(suite['new_skills']), 124)
        self.assertEqual(len(suite['reused_skills']), 9)
        self.assertEqual(len(suite['typeui_styles']), 67)
        self.assertEqual(len(suite['sources']['ibelick/ui-skills']['skills']), 8)
        self.assertEqual(len(suite['sources']['educlopez/ui-craft']['skills']), 29)
        self.assertEqual(len(read_json(REPO / 'catalog/design-workflows.json')['workflows']), 16)
        self.assertEqual(entries['typeui-impeccable']['intake']['upstream_name'], 'impeccable')
        self.assertEqual(entries['typeui-shadcn']['intake']['upstream_name'], 'shadcn')
        self.assertEqual(entries['stitch-react-components']['intake']['upstream_name'], 'stitch::react-components')
        self.assertNotEqual(entries['impeccable']['origin']['repository'], entries['typeui-impeccable']['origin']['repository'])
        self.assertTrue((REPO / 'skills/no-ai-slop/TELLS.md').is_file())
        self.assertIn('TELLS.md', entries['no-ai-slop']['intake']['supplement_sources'])
        self.assertTrue((REPO / 'skills/ui-ux-pro-max/scripts/search.py').is_file())
        self.assertTrue((REPO / 'skills/ui-ux-pro-max/data').is_dir())
        self.assertTrue((REPO / 'skills/ui-craft/references/recipe-dashboard.md').is_file())

    def test_curated_penpot_and_competitive_sources_are_complete(self):
        suite = read_json(REPO / 'catalog/design-suite.json')
        entries = read_json(REPO / 'catalog/additions.json')['skills']
        penpot = ('penpot-foundations', 'penpot-build-screen', 'penpot-anti-slop')
        self.assertEqual(suite['sources']['penpot/penpot-ai-kit']['skills'], sorted(penpot))
        self.assertEqual(suite['sources']['product-on-purpose/pm-skills']['skills'], ['discover-competitive-analysis'])
        for name in (*penpot, 'discover-competitive-analysis'):
            with self.subTest(name=name):
                entry = entries[name]
                checker.check_intake(name, entry)
                self.assertTrue((REPO / entry['path'] / 'LICENSE.source.txt').is_file())
                if name in penpot:
                    self.assertEqual(entry['status'], 'conditional')
                    self.assertIn('shared/penpot-mcp-tool-reference.md', entry['intake']['supplement_sources'])
        recipe = next(x for x in read_json(REPO / 'catalog/design-workflows.json')['workflows'] if x['id'] == 'design-penpot')
        self.assertEqual(recipe['steps'], ['penpot-foundations', 'penpot-anti-slop', 'penpot-build-screen', 'penpot-anti-slop'])

    def test_each_complete_source_tree_and_wrapper_identity(self):
        entries = read_json(REPO / 'catalog/additions.json')['skills']
        suite = read_json(REPO / 'catalog/design-suite.json')
        for name in suite['new_skills']:
            with self.subTest(skill=name):
                entry = entries[name]
                checker.check_intake(name, entry)
                intake = entry['intake']
                self.assertEqual(intake['distribution_mode'], '100644')
                for rel in entry['files_git_blob']:
                    self.assertFalse((REPO / entry['path'] / rel).stat().st_mode & 0o111)
                self.assertEqual(checker.upstream_tree_hash(intake['upstream_files']), intake['upstream_tree'])
                for item in intake['upstream_files'].values():
                    data = (REPO / entry['path'] / item['path']).read_bytes()
                    self.assertEqual(checker.git_blob(data), item['git_blob'])
                self.assertEqual(entry['host_runtime'], 'NOT_RUN')
                if intake['kind'] == 'wrapped':
                    self.assertEqual(intake['upstream_files']['SKILL.md']['path'], 'UPSTREAM_SKILL.md')
                    self.assertEqual(intake['local_files'], ['SKILL.md'])
                    self.assertEqual(entry['upstream']['sourceType'], 'external-wrapped')

    def test_changed_upstream_cannot_be_reblessed_as_original(self):
        entry = copy.deepcopy(read_json(REPO / 'catalog/additions.json')['skills']['typeui-basic'])
        entry['files_git_blob']['UPSTREAM_SKILL.md'] = checker.git_blob(b'changed source')
        with self.assertRaises(Error) as exc:
            checker.check_intake('typeui-basic', entry)
        self.assertEqual(exc.exception.code, 'ORIGIN')

    def test_trimming_reference_and_inventory_still_breaks_original_tree(self):
        entry = copy.deepcopy(read_json(REPO / 'catalog/additions.json')['skills']['typeui-basic'])
        entry['files_git_blob'].pop('DESIGN.md')
        entry['intake']['upstream_files'].pop('DESIGN.md')
        with self.assertRaises(Error) as exc:
            checker.check_intake('typeui-basic', entry)
        self.assertEqual(exc.exception.code, 'ORIGIN')

    def test_wrapper_cannot_be_relabelled_preserved(self):
        entry = copy.deepcopy(read_json(REPO / 'catalog/additions.json')['skills']['typeui-basic'])
        entry['upstream']['sourceType'] = 'external'
        with self.assertRaises(Error):
            checker.check_intake('typeui-basic', entry)

    def test_addition_symlink_rejected(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td) / 'source'
            shutil.copytree(REPO, root, ignore=shutil.ignore_patterns('.git', '__pycache__', '*.egg-info'))
            target = root / 'skills/typeui-basic/DESIGN.md'
            data = target.read_bytes()
            target.unlink()
            (root / 'outside-design.md').write_bytes(data)
            target.symlink_to(root / 'outside-design.md')
            with self.assertRaises(Error) as exc:
                checker.check(root)
            self.assertEqual(exc.exception.code, 'SYMLINK')

    def test_missing_explicit_companion_rejected(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td) / 'source'
            shutil.copytree(REPO, root, ignore=shutil.ignore_patterns('.git', '__pycache__', '*.egg-info'))
            addon = root / 'addons/ui-craft-commands.json'
            obj = read_json(addon)
            obj['roles']['designer'].remove('ui-craft')
            addon.write_bytes(encoded(obj))
            with self.assertRaises(Error) as exc:
                checker.check(root)
            self.assertEqual(exc.exception.code, 'PROFILE')

    def test_byte_count_covers_added_snapshots(self):
        report = checker.check(REPO)
        actual = sum(p.stat().st_size for p in (REPO / 'skills').rglob('*') if p.is_file())
        self.assertEqual(report['bytes'], actual)


class DesignCLIIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.source = Path(cls.temp.name) / 'source'
        shutil.copytree(REPO, cls.source, ignore=shutil.ignore_patterns('.git', '__pycache__', '*.egg-info'))
        initialize(cls.source)
        cls.pin = commit(cls.source)
        cls.recipes = read_json(cls.source / 'catalog/design-workflows.json')['workflows']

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

    def init(self, project, addon, target='pi', accept=(), profile='frontend-web'):
        args = ['init', '--target', target, '--profile', profile, '--addon', addon,
                '--repository', self.source.as_uri(), '--ref', self.pin]
        for name in accept:
            args.extend(['--accept-limitations', name])
        return self.cli(project, *args)

    def test_all_15_recipes_both_targets_materialize_audit_and_noop(self):
        for target in ('pi', 'opencode-omo'):
            for recipe in self.recipes:
                with self.subTest(target=target, recipe=recipe['id']):
                    project = self.root / (target + '-' + recipe['id'])
                    initialize(project)
                    write(project, 'AGENTS.md', 'User-owned project instructions.\n')
                    profile = 'react-native-expo' if recipe['id'] == 'design-react-native' else 'frontend-web'
                    code, out = self.init(project, recipe['addon'], target, recipe['accept_limitations'], profile)
                    self.assertEqual(code, 0, out)
                    lock = read_json(project / 'veyrix.lock.json')
                    profile_roles = read_json(self.source / 'profiles' / (profile + '.json'))['roles']
                    expected = set(recipe['selected_skills']) | set().union(*(set(v) for v in profile_roles.values()))
                    self.assertEqual(set(lock['skills']), expected)
                    self.assertEqual(lock['commit'], self.pin)
                    for name in expected:
                        for source in (self.source / 'skills' / name).rglob('*'):
                            if source.is_file():
                                relative = source.relative_to(self.source / 'skills' / name)
                                self.assertEqual((project / '.agents/skills' / name / relative).read_bytes(), source.read_bytes())
                    before = inventory(project)
                    code, out = self.cli(project, '--offline', 'sync')
                    self.assertEqual((code, out['result']), (0, 'NOOP'))
                    self.assertEqual(inventory(project), before)
                    code, out = self.cli(project, '--offline', 'audit')
                    self.assertEqual(code, 0, out)
                    self.assertEqual(inventory(project), before)
                    self.assertEqual((project / 'AGENTS.md').read_text(), 'User-owned project instructions.\n')
                    if target == 'pi':
                        self.assertTrue((project / '.pi/prompts/veyrix-sync.md').is_file())
                        self.assertFalse((project / '.opencode').exists())
                    else:
                        self.assertTrue((project / '.opencode/commands/veyrix-sync.md').is_file())
                    for forbidden in ('.impeccable', '.superdesign', '.claude', '.codex', '.gstack'):
                        self.assertFalse((project / forbidden).exists(), forbidden)
        self.assertEqual(list(self.home.iterdir()), [])

    def test_writing_and_diagram_addons_select_only_the_requested_skill(self):
        profile = 'frontend-web'
        roles = read_json(self.source / 'profiles/frontend-web.json')['roles']
        base_skills = set().union(*roles.values())
        for target in ('pi', 'opencode-omo'):
            for addon, accept in [('humanizer', ()), ('diagram-design', ('diagram-design',))]:
                with self.subTest(target=target, addon=addon):
                    project = self.root / (target + '-' + addon)
                    initialize(project)
                    code, out = self.init(project, addon, target, accept, profile)
                    self.assertEqual(code, 0, out)
                    lock = read_json(project / 'veyrix.lock.json')
                    self.assertEqual(set(lock['skills']), base_skills | {addon})
                    self.assertEqual(lock['commit'], self.pin)
                    deployed = project / '.agents/skills' / addon
                    self.assertEqual(inventory(deployed), inventory(self.source / 'skills' / addon))
                    before = inventory(project)
                    code, out = self.cli(project, '--offline', 'sync')
                    self.assertEqual((code, out['result']), (0, 'NOOP'), out)
                    code, out = self.cli(project, '--offline', 'audit')
                    self.assertEqual((code, out['result']), (0, 'STATIC_MATCH'), out)
                    self.assertEqual(inventory(project), before)
                    if target == 'pi':
                        self.assertFalse((project / '.opencode').exists())

    def test_diagram_design_without_acceptance_does_not_write(self):
        project = self.root / 'project'
        initialize(project)
        before = inventory(project)
        code, out = self.init(project, 'diagram-design')
        self.assertEqual((code, out['code']), (2, 'LIMITATIONS'), out)
        self.assertEqual(inventory(project), before)

    def test_diagram_design_does_not_overwrite_customized_managed_guide(self):
        project = self.root / 'project'
        initialize(project)
        code, out = self.init(project, 'diagram-design', accept=('diagram-design',))
        self.assertEqual(code, 0, out)
        guide = project / '.agents/skills/diagram-design/references/style-guide.md'
        guide.write_bytes(guide.read_bytes() + b'\nProject change.\n')
        before = inventory(project)
        code, out = self.cli(project, '--offline', 'sync')
        self.assertEqual((code, out['code']), (2, 'MANAGED_MODIFIED'), out)
        self.assertEqual(inventory(project), before)

    def test_missing_limitation_acceptance_has_no_project_writes(self):
        project = self.root / 'project'; initialize(project)
        before = inventory(project)
        code, out = self.init(project, 'design-landing')
        self.assertEqual(code, 2, out)
        self.assertEqual(inventory(project), before)

    def test_unowned_impeccable_is_not_adopted_even_when_identical(self):
        project = self.root / 'project'; initialize(project)
        original = (self.source / 'skills/impeccable/SKILL.md').read_bytes()
        write(project, '.agents/skills/impeccable/SKILL.md', original)
        before = inventory(project)
        code, out = self.init(project, 'design-landing', accept=['impeccable'])
        self.assertEqual(code, 2, out)
        self.assertEqual(inventory(project), before)

    def test_typeui_name_does_not_replace_existing_impeccable(self):
        project = self.root / 'project'; initialize(project)
        original = (self.source / 'skills/impeccable/SKILL.md').read_bytes()
        write(project, '.agents/skills/impeccable/SKILL.md', original)
        code, out = self.init(project, 'typeui-impeccable')
        self.assertEqual(code, 0, out)
        self.assertEqual((project / '.agents/skills/impeccable/SKILL.md').read_bytes(), original)
        self.assertTrue((project / '.agents/skills/typeui-impeccable/UPSTREAM_SKILL.md').is_file())
        self.assertNotIn('impeccable', read_json(project / 'veyrix.lock.json')['skills'])

    def test_pi_preserves_manual_omo_and_blocks_modified_managed_source(self):
        project = self.root / 'project'; initialize(project)
        manual = '// user-owned\n{"agents":{"designer":{"skills_add":["manual"]}},"theme":"keep"}\n'
        write(project, '.opencode/oh-my-opencode-slim.jsonc', manual)
        code, out = self.init(project, 'design-landing', accept=['impeccable'])
        self.assertEqual(code, 0, out)
        self.assertEqual((project / '.opencode/oh-my-opencode-slim.jsonc').read_text(), manual)
        write(project, '.agents/skills/impeccable/UPSTREAM_SKILL.md', 'User modification.\n')
        before = inventory(project)
        code, out = self.cli(project, '--offline', 'sync')
        self.assertEqual(code, 2, out)
        self.assertEqual(inventory(project), before)
        code, out = self.cli(project, '--offline', 'audit')
        self.assertEqual((code, out['result'], out['code']), (2, 'BLOCKED', 'MANAGED_MODIFIED'))
        self.assertEqual(inventory(project), before)


if __name__ == '__main__':
    unittest.main()

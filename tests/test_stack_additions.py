"""Opt-in engineering add-ons: pinned provenance, negative cases and real CLI outcomes."""
from __future__ import annotations

import contextlib
import hashlib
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

STACK = {
    'navigation-3': ('android/skills', 'kotlin-android'),
    'jetpack-compose-performance': ('android/skills', 'kotlin-android'),
    'compose-ui-testing-patterns': ('chrisbanes/skills', 'kotlin-android'),
    'kotlin-backend-jpa-entity-mapping': ('Kotlin/kotlin-agent-skills', 'java-spring'),
    'kotlin-spring-proxy-compatibility': ('Kotlin/kotlin-backend-agent-skills', 'java-spring'),
}


SIMPLICITY = {
    'ponytail': 'fixer', 'ponytail-audit': 'oracle', 'ponytail-review': 'oracle',
    'code-simplification': 'fixer', 'code-simplifier': 'fixer',
    'codebase-design': 'oracle', 'improve-codebase-architecture': 'oracle',
}


def read_json(path: Path):
    return json.loads(path.read_bytes())


def inventory(root: Path):
    return {p.relative_to(root).as_posix(): p.read_bytes()
            for p in root.rglob('*') if p.is_file() and '.git' not in p.relative_to(root).parts}


def git_blob(data: bytes) -> str:
    return hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()


def copy_repo(target: Path) -> Path:
    shutil.copytree(REPO, target, ignore=shutil.ignore_patterns('.git', '__pycache__', '*.egg-info'))
    return target


class StackProvenanceTests(unittest.TestCase):
    def setUp(self):
        self.additions = read_json(REPO / 'catalog/additions.json')['skills']
        self.migration = read_json(REPO / 'catalog/migration.json')['decisions']

    def test_each_addon_selects_only_its_pinned_available_skill(self):
        for name, (repository, _) in STACK.items():
            with self.subTest(name=name):
                self.assertEqual(read_json(REPO / 'addons' / (name + '.json')),
                                 {'roles': {'fixer': [name]}, 'schema': 1})
                entry = self.additions[name]
                self.assertEqual(entry['status'], 'available')
                self.assertEqual(entry['host_runtime'], 'NOT_RUN')
                self.assertEqual(entry['origin']['repository'], repository)
                self.assertEqual(entry['origin']['commit'], entry['upstream']['revision'])
                self.assertEqual(entry['upstream']['sourceType'], 'external')
                self.assertTrue(entry['limitations'])
                folder = REPO / entry['path']
                self.assertTrue((folder / 'LICENSE.source.txt').is_file())
                for rel, expected in entry['files_git_blob'].items():
                    self.assertEqual(git_blob((folder / rel).read_bytes()), expected, rel)

    def test_simplicity_trees_and_agent_adapter(self):
        for name in SIMPLICITY:
            entry = self.additions[name]
            files = entry['files_git_blob'].copy()
            files.pop('LICENSE.source.txt')
            if name == 'code-simplifier':
                self.assertEqual(entry['upstream']['sourceType'], 'external-wrapped')
                self.assertEqual(set(files), {'SKILL.md', 'UPSTREAM_AGENT.md'})
                # The Anthropic agent blob is not the Veyrix-authored Skill entrypoint.
                self.assertEqual(files['UPSTREAM_AGENT.md'], '05e361b4ef1b688203251989707f8a924a9ed266')
                self.assertNotEqual(files['SKILL.md'], files['UPSTREAM_AGENT.md'])
            else:
                self.assertEqual(entry['upstream']['sourceType'], 'external')
                tree = checker.upstream_tree_hash({rel: {'mode': '100644', 'git_blob': sha}
                                                   for rel, sha in files.items()})
                self.assertEqual(tree, entry['origin']['tree'], name)

    def test_base_profiles_do_not_activate_stack_skills(self):
        for path in (REPO / 'profiles').glob('*.json'):
            selected = set().union(*map(set, read_json(path)['roles'].values()))
            self.assertFalse(selected & (set(STACK) | set(SIMPLICITY)), path.name)

    def test_navigation_3_reintroduction_keeps_ledger_and_binds_commit(self):
        self.assertEqual(self.migration['navigation-3']['decision'], 'EXCLUDE')
        entry = self.additions['navigation-3']
        record = entry['reintroduced_from_exclusion']
        self.assertEqual(record['historical_decision'], 'EXCLUDE')
        self.assertEqual(record['source_commit'], entry['origin']['commit'])
        self.assertTrue(record['reason'].strip())

    def test_reviewed_swift_and_coroutine_candidates_stay_out(self):
        self.assertEqual(self.migration['swift-concurrency']['decision'], 'DEFER')
        self.assertEqual(self.migration['kotlin-coroutines-flows']['decision'], 'DEFER')
        self.assertEqual(self.migration['swiftui-expert-skill']['decision'], 'EXCLUDE')
        for name in ('swift-concurrency', 'swiftui-expert-skill', 'kotlin-coroutines-flows',
                     'kotlin-concurrency-and-flow', 'agp-9-upgrade', 'kotlin-tooling-agp9-migration'):
            self.assertNotIn(name, self.additions)
            self.assertFalse((REPO / 'skills' / name).exists(), name)


class StackCatalogNegativeTests(unittest.TestCase):
    def setUp(self):
        self.tempdir = tempfile.TemporaryDirectory()
        self.root = copy_repo(Path(self.tempdir.name) / 'repo')

    def tearDown(self):
        self.tempdir.cleanup()

    def assert_code(self, code, message=None):
        with self.assertRaises(Error) as exc:
            checker.check(self.root)
        self.assertEqual(exc.exception.code, code)
        if message:
            self.assertIn(message, str(exc.exception))

    def test_missing_reintroduction_record_fails(self):
        path = self.root / 'catalog/additions.json'
        data = read_json(path)
        data['skills']['navigation-3'].pop('reintroduced_from_exclusion')
        write(self.root, 'catalog/additions.json', encoded(data))
        self.assert_code('MIGRATION', 'overlaps historical decision')

    def test_changed_snapshot_byte_fails(self):
        skill = self.root / 'skills/jetpack-compose-performance/SKILL.md'
        skill.write_bytes(skill.read_bytes() + b'\n')
        self.assert_code('HASH', 'jetpack-compose-performance/SKILL.md')

    def test_deferred_swift_concurrency_cannot_enter_as_addition(self):
        body = b'---\nname: swift-concurrency\ndescription: fixture\n---\nfixture\n'
        license_data = b'MIT fixture\n'
        write(self.root, 'skills/swift-concurrency/SKILL.md', body)
        write(self.root, 'skills/swift-concurrency/LICENSE.source.txt', license_data)
        write(self.root, 'addons/swift-concurrency.json',
              encoded({'roles': {'fixer': ['swift-concurrency']}, 'schema': 1}))
        path = self.root / 'catalog/additions.json'
        data = read_json(path)
        entry = json.loads(json.dumps(data['skills']['kotlin-backend-jpa-entity-mapping']))
        entry['path'] = 'skills/swift-concurrency'
        entry['files_git_blob'] = {'LICENSE.source.txt': git_blob(license_data), 'SKILL.md': git_blob(body)}
        data['skills']['swift-concurrency'] = entry
        write(self.root, 'catalog/additions.json', encoded(data))
        self.assert_code('MIGRATION', 'overlaps historical decision')


class StackCLIIntegrationTests(unittest.TestCase):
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

    def init(self, project, profile, addons=(), target='pi', accept=()):
        args = ['init', '--target', target, '--profile', profile,
                '--repository', self.source.as_uri(), '--ref', self.pin]
        for addon in addons:
            args.extend(['--addon', addon])
        for skill in accept:
            args.extend(['--accept-limitations', skill])
        return self.cli(project, *args)

    def base(self, profile):
        return set().union(*map(set, read_json(self.source / 'profiles' / (profile + '.json'))['roles'].values()))

    def test_each_stack_addon_deploys_exact_bytes_audits_and_noops(self):
        for target in ('pi', 'opencode-omo'):
            for name, (_, profile) in STACK.items():
                with self.subTest(target=target, addon=name):
                    project = self.root / (target + '-' + name)
                    initialize(project)
                    write(project, 'AGENTS.md', 'User-owned project instructions.\n')
                    code, out = self.init(project, profile, (name,), target)
                    self.assertEqual(code, 0, out)
                    lock = read_json(project / 'veyrix.lock.json')
                    self.assertEqual(set(lock['skills']), self.base(profile) | {name})
                    self.assertEqual(lock['commit'], self.pin)
                    deployed = project / '.agents/skills' / name
                    self.assertEqual(inventory(deployed), inventory(self.source / 'skills' / name))
                    before = inventory(project)
                    code, out = self.cli(project, '--offline', 'sync')
                    self.assertEqual((code, out['result']), (0, 'NOOP'), out)
                    code, out = self.cli(project, '--offline', 'audit')
                    self.assertEqual((code, out['result']), (0, 'STATIC_MATCH'), out)
                    self.assertEqual(inventory(project), before)
                    self.assertEqual((project / 'AGENTS.md').read_text(), 'User-owned project instructions.\n')
                    if target == 'pi':
                        self.assertFalse((project / '.opencode').exists())
        self.assertEqual(list(self.home.iterdir()), [])

    def test_simplicity_addons_deploy_only_the_requested_selection(self):
        architecture = 'improve-codebase-architecture'
        for addon, role in SIMPLICITY.items():
            with self.subTest(addon=addon):
                project = self.root / addon
                initialize(project)
                write(project, 'AGENTS.md', 'User-owned instructions.\n')
                selected = {addon}
                accept = ()
                if addon == architecture:
                    before = inventory(project)
                    code, out = self.init(project, 'node', (addon,))
                    self.assertEqual((code, out['code']), (2, 'LIMITATIONS'), out)
                    self.assertEqual(inventory(project), before)
                    selected.add('codebase-design')
                    accept = (architecture,)
                code, out = self.init(project, 'node', (addon,), accept=accept)
                self.assertEqual(code, 0, out)
                lock = read_json(project / 'veyrix.lock.json')
                self.assertEqual(set(lock['skills']), self.base('node') | selected)
                self.assertEqual(set(lock['routes'][role]) & set(SIMPLICITY), selected)
                for name in selected:
                    self.assertEqual(inventory(project / '.agents/skills' / name),
                                     inventory(self.source / 'skills' / name))
                self.assertEqual((project / 'AGENTS.md').read_text(), 'User-owned instructions.\n')
                self.assertFalse((project / '.opencode').exists())
                self.assertFalse((project / '.claude').exists())
                before = inventory(project)
                for command, result in [('sync', 'NOOP'), ('audit', 'STATIC_MATCH')]:
                    code, out = self.cli(project, '--offline', command)
                    self.assertEqual((code, out['result']), (0, result), out)
                self.assertEqual(inventory(project), before)

    def test_unchanged_profiles_do_not_receive_stack_skills(self):
        for profile in ('kotlin-android', 'java-spring'):
            with self.subTest(profile=profile):
                project = self.root / profile
                initialize(project)
                code, out = self.init(project, profile)
                self.assertEqual(code, 0, out)
                lock = read_json(project / 'veyrix.lock.json')
                self.assertEqual(set(lock['skills']), self.base(profile))
                for name in STACK:
                    self.assertFalse((project / '.agents/skills' / name).exists(), name)


if __name__ == '__main__':
    unittest.main()

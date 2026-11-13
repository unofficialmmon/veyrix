"""Real isolated CLI checks; these do not invoke Claude or other host runtimes."""
from __future__ import annotations

import contextlib
import io
import itertools
import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from veyrix import __version__, deploy
from veyrix.cli import main
from veyrix.common import Error, digest, encoded
from veyrix.deploy import LOCK, MANIFEST, RECEIPT, read_state
from veyrix.hosts import HOSTS
from veyrix.links import Link
from veyrix.source import Cache


def write(root, path, content):
    target = root / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(content if isinstance(content, bytes) else content.encode())


def git(root, *args):
    return subprocess.check_output(
        ['git', '-C', str(root), '-c', 'core.hooksPath=/dev/null', *args],
        stderr=subprocess.DEVNULL).decode().strip()


def initialize(root):
    root.mkdir(parents=True, exist_ok=True)
    git(root, 'init', '-q')
    git(root, 'config', 'user.name', 'Fixture')
    git(root, 'config', 'user.email', 'fixture@localhost')


def commit(root):
    git(root, 'add', '.')
    git(root, 'commit', '-qm', 'fixture')
    return git(root, 'rev-parse', 'HEAD')


def inventory(root):
    result = {}
    for path in root.rglob('*'):
        rel = path.relative_to(root)
        if '.git' in rel.parts:
            continue
        if path.is_symlink():
            result[rel.as_posix()] = ('link', os.readlink(path))
        elif path.is_file():
            result[rel.as_posix()] = path.read_bytes()
    return result


class ClaudeReviewTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.project, self.source = self.root / 'project', self.root / 'source'
        self.home, self.cache = self.root / 'home', self.root / 'cache'
        self.home.mkdir()
        initialize(self.project)
        initialize(self.source)
        self.environment = patch.dict(os.environ, {
            'HOME': str(self.home), 'XDG_CONFIG_HOME': str(self.home / '.config'),
            'OPENCODE_CONFIG_DIR': str(self.home / '.config/opencode'),
            'CLAUDE_CONFIG_DIR': str(self.home / 'custom-claude'),
        })
        self.environment.start()
        self.catalog = {'schema': 1, 'skills': {}}
        for name in ('core', 'feature'):
            files = {'SKILL.md': f'---\nname: {name}\ndescription: Fixture\n---\nRead refs/guide.md\n'.encode(),
                     'refs/guide.md': b'Unchanged reference\n', 'assets/data.bin': b'\0\xff\n'}
            for rel, data in files.items():
                write(self.source, f'skills/{name}/{rel}', data)
            self.catalog['skills'][name] = {
                'path': f'skills/{name}', 'status': 'available',
                'files': {rel: digest(data) for rel, data in files.items()},
                'required_skills': ['core'] if name == 'feature' else [],
            }
        write(self.source, 'catalog/skills.json', encoded(self.catalog))
        for name, selected in (('basic', ['core']), ('broken', ['feature'])):
            write(self.source, f'profiles/{name}.json', encoded({'schema': 1, 'roles': {'fixer': selected}}))
        write(self.source, 'addons/core.json', encoded({'schema': 1, 'roles': {'fixer': ['core']}}))
        write(self.source, 'addons/feature.json', encoded({'schema': 1, 'roles': {'fixer': ['core', 'feature']}}))
        for directory in ('commands', 'pi-prompts'):
            for name in ('setup', 'sync', 'audit'):
                write(self.source, f'{directory}/veyrix-{name}.md', f'---\ndescription: {name}\n---\nFixture\n')
        self.pin = commit(self.source)

    def tearDown(self):
        self.environment.stop()
        self.temp.cleanup()

    def cli(self, *args):
        with contextlib.redirect_stdout(io.StringIO()) as output:
            code = main(['--project', str(self.project), '--cache-dir', str(self.cache),
                         '--allow-local-source', *args])
        return code, json.loads(output.getvalue())

    def init(self, *args):
        return self.cli('init', '--profile', 'basic', '--repository', self.source.as_uri(),
                        '--ref', self.pin, '--target', 'skills-only', '--host', 'claude-code', *args)

    def change(self, **fields):
        spec = json.loads((self.project / MANIFEST).read_bytes())
        spec.update(fields)
        write(self.project, MANIFEST, encoded(spec))
        return spec

    @property
    def link(self):
        return self.project / '.claude/skills/core'

    def blocked(self, invoke, codes):
        before = inventory(self.project)
        status, output = invoke()
        self.assertEqual(status, 2, output)
        self.assertIn(output['code'], codes, output)
        self.assertEqual(inventory(self.project), before)

    def test_preview_apply_resources_noop_audit_and_doctor(self):
        code, output = self.init('--dry-run')
        self.assertEqual(code, 0, output)
        self.assertEqual(inventory(self.project), {})
        self.assertIn('.claude/skills/core', [x['path'] for x in output['changes']])
        self.assertEqual(self.init()[0], 0)
        for rel in ('SKILL.md', 'refs/guide.md', 'assets/data.bin'):
            canonical = self.project / '.agents/skills/core' / rel
            self.assertEqual(canonical.read_bytes(), (self.source / 'skills/core' / rel).read_bytes())
            self.assertTrue((self.link / rel).samefile(canonical))
        self.assertEqual(os.readlink(self.link), '../../.agents/skills/core')
        before = inventory(self.project)
        stamps = self.link.lstat().st_mtime_ns, (self.link / 'SKILL.md').stat().st_mtime_ns
        for args, expected in [(('--offline', 'sync'), 'NOOP'), (('audit',), 'STATIC_MATCH'),
                               (('doctor',), 'HEALTHY')]:
            status, output = self.cli(*args)
            self.assertEqual((status, output['result']), (0, expected), output)
            self.assertEqual(output['host_connections']['claude-code']['skill_root'], '.claude/skills')
            self.assertEqual(output['host_runtime'], 'NOT_RUN')
        self.assertEqual(before, inventory(self.project))
        self.assertEqual(stamps, (self.link.lstat().st_mtime_ns, (self.link / 'SKILL.md').stat().st_mtime_ns))

    def test_every_host_combination_including_all_five(self):
        for count in range(len(HOSTS) + 1):
            for hosts in itertools.combinations(sorted(HOSTS), count):
                with self.subTest(hosts=hosts):
                    self.project = self.root / ('combo-' + '-'.join(hosts))
                    initialize(self.project)
                    flags = [part for host in hosts for part in ('--host', host)]
                    status, output = self.cli('init', '--target', 'skills-only', '--profile', 'basic',
                                             '--repository', self.source.as_uri(), '--ref', self.pin, *flags)
                    self.assertEqual(status, 0, output)
                    self.assertEqual(self.link.is_symlink(), 'claude-code' in hosts)
                    self.assertEqual((self.project / '.zcode/skills/core').is_symlink(), 'zcode' in hosts)
                    self.assertEqual((self.project / '.pi/prompts/veyrix-sync.md').exists(), 'pi' in hosts)
                    self.assertEqual((self.project / deploy.OMO).exists(), 'opencode-omo' in hosts)
                    self.assertEqual(self.cli('--offline', 'sync')[1]['result'], 'NOOP')

    def test_attach_detach_preserves_user_settings_and_other_hosts(self):
        status, output = self.cli('init', '--target', 'skills-only', '--host', 'zcode',
                                 '--profile', 'basic', '--repository', self.source.as_uri(), '--ref', self.pin)
        self.assertEqual(status, 0, output)
        for name in ('CLAUDE.md', '.claude/settings.json', '.mcp.json', '.claude/commands/manual.md',
                     '.claude/skills/manual/SKILL.md'):
            write(self.project, name, 'user-owned\n')
        write(self.home, '.claude/settings.json', '{"user":true}')
        before = inventory(self.project)
        home_before = inventory(self.home)
        self.change(hosts=['zcode', 'claude-code', 'pi'])
        self.assertEqual(self.cli('sync')[0], 0)
        self.assertTrue(self.link.is_symlink())
        self.assertEqual(read_state(self.project)[0]['commit'], self.pin)
        self.change(hosts=['zcode'])
        self.assertEqual(self.cli('sync')[0], 0)
        self.assertFalse(self.link.is_symlink())
        self.assertTrue((self.project / '.zcode/skills/core').is_symlink())
        for path, data in before.items():
            if path not in (MANIFEST, LOCK, RECEIPT):
                self.assertEqual(inventory(self.project)[path], data)
        self.assertEqual(inventory(self.home), home_before)

    def test_existing_pi_schema_converts_without_source_update(self):
        status, output = self.cli('init', '--target', 'pi', '--profile', 'basic',
                                 '--repository', self.source.as_uri(), '--ref', self.pin)
        self.assertEqual(status, 0, output)
        self.assertEqual(read_state(self.project)[0]['schema'], 1)
        self.change(target='skills-only', hosts=['pi', 'claude-code'])
        self.assertEqual(self.cli('sync')[0], 0)
        self.assertEqual(read_state(self.project)[0]['schema'], 2)
        spec = self.change(target='pi')
        spec.pop('hosts')
        write(self.project, MANIFEST, encoded(spec))
        self.assertEqual(self.cli('sync')[0], 0)
        self.assertFalse(self.link.is_symlink())
        self.assertEqual(read_state(self.project)[0]['schema'], 1)
        self.assertEqual(self.cli('sync')[1]['result'], 'NOOP')

    def test_unowned_links_files_and_directories_are_not_adopted(self):
        self.link.parent.mkdir(parents=True)
        for kind in ('matching', 'dangling', 'file', 'directory'):
            with self.subTest(kind=kind):
                if kind in ('matching', 'dangling'):
                    self.link.symlink_to('../../.agents/skills/core' if kind == 'matching' else '../../missing',
                                         target_is_directory=True)
                elif kind == 'file':
                    self.link.write_text('../../.agents/skills/core')
                else:
                    self.link.mkdir()
                self.blocked(self.init, ['UNOWNED', 'LINK_TYPE'])
                self.link.rmdir() if kind == 'directory' else self.link.unlink()

    def test_global_directory_identity_and_custom_config_root_collisions(self):
        bodies = ['Plain body', '---\ndescription: no name\n---\nBody',
                  '---\nname: different-label\n---\nBody', '---\nname: [broken\n---\nBody']
        for root in (self.home / '.claude/skills', self.home / 'custom-claude/skills'):
            for body in bodies:
                with self.subTest(root=root, body=body):
                    write(root, 'core/SKILL.md', body)
                    self.blocked(self.init, ['SKILL_COLLISION'])
                    (root / 'core/SKILL.md').unlink()

    def test_legacy_claude_commands_are_not_silently_shadowed(self):
        for root in (self.project / '.claude/commands', self.home / '.claude/commands',
                     self.home / 'custom-claude/commands'):
            with self.subTest(root=root):
                write(root, 'core.md', 'Manual command without YAML')
                self.blocked(self.init, ['SKILL_COLLISION'])
                (root / 'core.md').unlink()

    def test_parent_symlink_is_not_followed(self):
        outside = self.root / 'outside'
        outside.mkdir()
        (self.project / '.claude').symlink_to(outside, target_is_directory=True)
        self.blocked(self.init, ['SYMLINK'])
        self.assertEqual(list(outside.iterdir()), [])

    def test_missing_alias_repair_and_modified_alias_block(self):
        self.assertEqual(self.init()[0], 0)
        self.link.unlink()
        self.assertEqual(self.cli('audit')[1]['result'], 'DRIFT')
        self.assertEqual(self.cli('sync')[0], 0)
        self.link.unlink()
        self.link.symlink_to('../../not-owned', target_is_directory=True)
        self.blocked(lambda: self.cli('sync'), ['MANAGED_MODIFIED'])
        self.blocked(lambda: self.cli('audit'), ['MANAGED_MODIFIED'])
        self.change(hosts=[])
        self.blocked(lambda: self.cli('sync'), ['MANAGED_MODIFIED'])

    def test_modified_canonical_resource_through_alias_blocks(self):
        self.assertEqual(self.init()[0], 0)
        (self.link / 'refs/guide.md').write_text('user edit')
        self.blocked(lambda: self.cli('sync'), ['MANAGED_MODIFIED'])

    def test_failed_creation_and_detach_roll_back(self):
        original = deploy._replace
        def fail(path, data, mode):
            if path.name == LOCK and data is not None:
                raise OSError('fixture lock failure')
            original(path, data, mode)
        with patch.object(deploy, '_replace', side_effect=fail):
            self.blocked(self.init, ['APPLY_FAILED'])
        self.assertFalse(self.link.is_symlink())
        self.assertEqual(self.init()[0], 0)
        self.change(hosts=[])
        with patch.object(deploy, '_replace', side_effect=fail):
            self.blocked(lambda: self.cli('sync'), ['APPLY_FAILED'])
        self.assertTrue(self.link.is_symlink())

    def test_unsupported_symlink_blocks_before_writes(self):
        with patch.object(Path, 'symlink_to', side_effect=OSError('not permitted')):
            self.assertEqual(self.init('--dry-run')[0], 0)
            self.blocked(self.init, ['LINK_UNAVAILABLE'])
        self.assertFalse((self.project / '.agents').exists())

    def test_forged_link_declaration_is_rejected(self):
        self.assertEqual(self.init()[0], 0)
        lock, receipt = read_state(self.project)
        lock['links']['.claude/skills/core'] = '../../outside'
        receipt['links'] = lock['links']
        receipt['lock_sha256'] = digest(encoded(lock))
        write(self.project, LOCK, encoded(lock))
        write(self.project, RECEIPT, encoded(receipt))
        self.blocked(lambda: self.cli('sync'), ['STATE'])

    def test_same_pin_addon_links_and_project_move(self):
        self.assertEqual(self.init()[0], 0)
        self.change(addons=['feature'])
        self.assertEqual(self.cli('sync')[0], 0)
        feature = self.project / '.claude/skills/feature'
        self.assertTrue(feature.is_symlink())
        self.change(addons=[])
        self.assertEqual(self.cli('sync')[0], 0)
        self.assertFalse(feature.is_symlink())
        moved = self.root / 'moved project'
        self.project.rename(moved)
        self.project = moved
        self.assertTrue((self.link / 'SKILL.md').is_file())
        self.assertEqual(self.cli('--offline', 'sync')[1]['result'], 'NOOP')

    def test_missing_companion_is_blocked_without_automatic_installation(self):
        self.blocked(lambda: self.init('--profile', 'broken'), ['PROFILE'])
        code, output = self.init('--profile', 'broken', '--addon', 'core')
        self.assertEqual(code, 0, output)
        self.assertEqual(output['skills'], ['core', 'feature'])

    def test_native_frontmatter_and_scripts_remain_inert_during_deployment(self):
        data = b'---\nname: core\ndescription: Fixture\nallowed-tools: Bash\ncontext: fork\n---\n!`echo NEVER_EXECUTE`\n'
        write(self.source, 'skills/core/SKILL.md', data)
        self.catalog['skills']['core']['files']['SKILL.md'] = digest(data)
        write(self.source, 'catalog/skills.json', encoded(self.catalog))
        self.pin = commit(self.source)
        self.assertEqual(self.init()[0], 0)
        self.assertEqual((self.link / 'SKILL.md').read_bytes(), data)
        self.assertFalse((self.project / '.claude/settings.json').exists())
        self.assertFalse((self.project / 'CLAUDE.md').exists())

    def test_unselected_addition_corruption_still_blocks(self):
        write(self.source, 'skills/unselected/SKILL.md', 'unselected')
        write(self.source, 'catalog/additions.json', encoded({'schema': 1, 'skills': {
            'unselected': {'path': 'skills/unselected', 'status': 'available',
                           'files_git_blob': {'SKILL.md': '0' * 40}}
        }}))
        self.pin = commit(self.source)
        self.blocked(self.init, ['HASH'])

    def test_invalid_catalog_reports_structured_error(self):
        write(self.source, 'catalog/skills.json', '[]')
        self.pin = commit(self.source)
        self.blocked(self.init, ['CATALOG'])

    def test_hosts_command_needs_no_project_cache_or_network(self):
        absent = self.root / 'absent'
        with patch.object(Cache, 'resolve', side_effect=AssertionError('must not access Git')):
            with contextlib.redirect_stdout(io.StringIO()) as output:
                code = main(['--project', str(absent), '--cache-dir', str(absent / 'cache'), '--offline', 'hosts'])
        result = json.loads(output.getvalue())
        self.assertEqual(code, 0)
        self.assertEqual(result['cli_version'], __version__)
        self.assertEqual(set(result['hosts']), HOSTS)
        self.assertEqual(result['host_runtime'], 'NOT_RUN')
        self.assertFalse(absent.exists())

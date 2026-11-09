"""Shared-host CLI behavior with disposable Git sources, never real host sessions."""
from __future__ import annotations

import itertools
import os
import shutil
import unittest
from pathlib import Path
from unittest.mock import patch

import test_veyrix as fixture
from veyrix import deploy
from veyrix.common import Error, digest, encoded, load_json
from veyrix.deploy import LOCK, MANIFEST, OMO, RECEIPT, Plan, apply, read_state
from veyrix.hosts import HOSTS, skill_links, validate_skill
from veyrix.links import Link, read_link
from veyrix.resolve import manifest


class SharedHostsTests(unittest.TestCase):
    setUpClass = classmethod(fixture.IntegrationTests.setUpClass.__func__)
    tearDownClass = classmethod(fixture.IntegrationTests.tearDownClass.__func__)
    setUp = fixture.IntegrationTests.setUp
    tearDown = fixture.IntegrationTests.tearDown
    cli = fixture.IntegrationTests.cli
    init = fixture.IntegrationTests.init

    def inventory(self):
        result = {}
        for path in self.project.rglob('*'):
            rel = path.relative_to(self.project)
            if '.git' in rel.parts:
                continue
            if path.is_symlink():
                result[rel.as_posix()] = ('link', os.readlink(path))
            elif path.is_file():
                result[rel.as_posix()] = path.read_bytes()
        return result

    def shared(self, *extra):
        return self.init('--target', 'skills-only', '--host', 'zcode',
                         '--host', 'antigravity', *extra)

    def change_spec(self, **values):
        spec = load_json((self.project / MANIFEST).read_bytes())
        spec.update(values)
        fixture.write(self.project, MANIFEST, encoded(spec))
        return spec

    @property
    def link(self):
        return self.project / '.zcode/skills/java-style'

    def blocked_unchanged(self, *args, codes):
        before = self.inventory()
        code, out = self.cli(*args)
        self.assertEqual(code, 2, out)
        self.assertIn(out['code'], codes, out)
        self.assertEqual(before, self.inventory())
        return out

    def test_pair_preview_apply_single_tree_and_noop(self):
        preview = self.shared('--dry-run')
        self.assertEqual(self.inventory(), {})
        links = [p for p in preview['changes'] if p.get('kind') == 'symlink']
        self.assertEqual(links, [{'path': '.zcode/skills/java-style', 'action': 'CREATE',
                                 'kind': 'symlink', 'target': '../../.agents/skills/java-style'}])
        out = self.shared()
        self.assertEqual(out['hosts'], ['antigravity', 'zcode'])
        self.assertTrue(self.link.is_symlink())
        canonical = self.project / '.agents/skills/java-style/SKILL.md'
        self.assertTrue((self.link / 'SKILL.md').samefile(canonical))
        self.assertEqual(canonical.read_bytes(), (self.source / 'skills/java-style/SKILL.md').read_bytes())
        for folder in ('.agent', '.pi', '.opencode'):
            self.assertFalse((self.project / folder).exists())
        lock, receipt = read_state(self.project)
        self.assertEqual(lock['schema'], 2)
        self.assertEqual(receipt['links'], lock['links'])
        self.assertEqual(receipt['routes'], {})
        before = self.inventory()
        stamps = canonical.stat().st_mtime_ns, self.link.lstat().st_mtime_ns
        for _ in range(2):
            code, out = self.cli('sync', offline=True)
            self.assertEqual((code, out['result']), (0, 'NOOP'), out)
        self.assertEqual(stamps, (canonical.stat().st_mtime_ns, self.link.lstat().st_mtime_ns))
        self.assertEqual(before, self.inventory())
        for command, status in [('audit', 'STATIC_MATCH'), ('doctor', 'HEALTHY')]:
            code, out = self.cli(command)
            self.assertEqual((code, out['result']), (0, status), out)
            self.assertEqual(out['host_runtime'], 'NOT_RUN')
            self.assertEqual(out['host_connections']['zcode']['mode'], 'owned-relative-symlinks')
        self.assertEqual(before, self.inventory())

    def test_all_host_combinations_and_neutral_no_wrappers(self):
        for size in range(5):
            for hosts in itertools.combinations(sorted(HOSTS), size):
                with self.subTest(hosts=hosts):
                    self.project = self.root / ('project-' + '-'.join(hosts))
                    fixture.initialize(self.project)
                    args = [flag for host in hosts for flag in ('--host', host)]
                    self.init('--target', 'skills-only', *args)
                    self.assertEqual(self.link.is_symlink(), 'zcode' in hosts)
                    self.assertEqual((self.project / '.pi/prompts/veyrix-sync.md').exists(), 'pi' in hosts)
                    self.assertEqual((self.project / OMO).exists(), 'opencode-omo' in hosts)
                    self.assertEqual(self.cli('sync', offline=True)[1]['result'], 'NOOP')
                    self.assertEqual(self.cli('audit')[1]['result'], 'STATIC_MATCH')

    def test_existing_legacy_schemas_stay_byte_stable(self):
        for target in ('pi', 'opencode-omo'):
            with self.subTest(target=target):
                self.project = self.root / target
                fixture.initialize(self.project)
                self.init('--target', target)
                lock, receipt = read_state(self.project)
                self.assertEqual((lock['schema'], receipt['schema']), (1, 1))
                self.assertNotIn('links', lock)
                self.assertNotIn('links', receipt)
                before = self.inventory()
                self.assertEqual(self.cli('sync')[1]['result'], 'NOOP')
                self.assertEqual(before, self.inventory())

    def test_existing_targets_convert_and_back_preserve_user_files(self):
        for target in ('pi', 'opencode-omo'):
            with self.subTest(target=target):
                self.project = self.root / target
                fixture.initialize(self.project)
                manual = '{// retain\n"agents":{"fixer":{"model":"user", "skills_add":["manual"]}}}'
                fixture.write(self.project, OMO, manual)
                fixture.write(self.project, 'AGENTS.md', 'user contract')
                self.init('--target', target)
                canonical = self.project / '.agents/skills/java-style/SKILL.md'
                stamp = canonical.stat().st_mtime_ns
                self.change_spec(target='skills-only', hosts=['zcode', 'antigravity'])
                before = self.inventory()
                self.assertEqual(self.cli('sync', '--dry-run')[0], 0)
                self.assertEqual(before, self.inventory())
                code, out = self.cli('sync')
                self.assertEqual(code, 0, out)
                self.assertEqual(canonical.stat().st_mtime_ns, stamp)
                self.assertIn('// retain', (self.project / OMO).read_text())
                omo = fixture.jsonc.parse((self.project / OMO).read_text()).value
                self.assertEqual(omo['agents']['fixer']['skills_add'], ['manual'])
                self.assertEqual(omo['agents']['fixer']['model'], 'user')
                spec = self.change_spec(target=target)
                del spec['hosts']
                fixture.write(self.project, MANIFEST, encoded(spec))
                self.assertEqual(self.cli('sync')[0], 0)
                self.assertFalse(self.link.is_symlink())
                self.assertEqual(read_state(self.project)[0]['schema'], 1)
                self.assertEqual((self.project / 'AGENTS.md').read_text(), 'user contract')
                self.assertEqual(canonical.stat().st_mtime_ns, stamp)
                self.assertEqual(self.cli('sync')[1]['result'], 'NOOP')

    def test_native_only_ignores_manual_omo_json_and_jsonc(self):
        fixture.write(self.project, '.opencode/oh-my-opencode-slim.json', '{"mine":true}')
        fixture.write(self.project, OMO, '// user\n{}')
        before = self.inventory()
        self.shared()
        for path, data in before.items():
            self.assertEqual(self.inventory()[path], data)

    def test_explicit_omo_adapter_keeps_json_ambiguity_block(self):
        fixture.write(self.project, '.opencode/oh-my-opencode-slim.json', '{}')
        self.blocked_unchanged('init', '--profile', 'java', '--repository', self.repository,
                               '--ref', self.pin, '--target', 'skills-only', '--host', 'opencode-omo',
                               codes=['LEGACY_OMO_CONFIG'])

    def test_remove_adapter_keeps_canonical_and_unrelated_zcode(self):
        self.shared()
        fixture.write(self.project, '.zcode/skills/manual/SKILL.md', '---\nname: manual\n---\nMine')
        fixture.write(self.project, '.zcode/settings.json', '{"user":true}')
        canonical = (self.project / '.agents/skills/java-style/SKILL.md').read_bytes()
        self.change_spec(hosts=['antigravity'])
        self.assertEqual(self.cli('sync')[0], 0)
        self.assertFalse(self.link.is_symlink())
        self.assertEqual((self.project / '.agents/skills/java-style/SKILL.md').read_bytes(), canonical)
        self.assertTrue((self.project / '.zcode/skills/manual/SKILL.md').exists())
        self.assertEqual((self.project / '.zcode/settings.json').read_text(), '{"user":true}')
        self.assertEqual(self.cli('sync')[1]['result'], 'NOOP')
        self.change_spec(hosts=[])
        self.assertEqual(self.cli('sync')[0], 0)
        self.assertTrue((self.project / '.agents/skills/java-style/SKILL.md').is_file())

    def test_global_settings_are_untouched(self):
        for rel in ('.zcode/cli/config.json', '.gemini/settings.json', '.pi/agent/settings.json'):
            fixture.write(self.home, rel, '{"user-owned":true}')
        before = {p.relative_to(self.home): p.read_bytes() for p in self.home.rglob('*') if p.is_file()}
        self.shared()
        self.cli('sync')
        self.cli('audit')
        self.cli('doctor')
        after = {p.relative_to(self.home): p.read_bytes() for p in self.home.rglob('*') if p.is_file()}
        self.assertEqual(before, after)

    def test_same_pin_addon_add_remove_links(self):
        self.shared()
        self.change_spec(addons=['spring'])
        code, out = self.cli('sync')
        self.assertEqual((code, out['commit']), (0, self.pin), out)
        link = self.project / '.zcode/skills/spring-boot'
        self.assertTrue(link.is_symlink())
        self.change_spec(addons=[])
        self.assertEqual(self.cli('sync')[0], 0)
        self.assertFalse(link.is_symlink())
        self.assertFalse((self.project / '.agents/skills/spring-boot/SKILL.md').exists())
        self.assertEqual(self.cli('sync')[1]['result'], 'NOOP')

    def test_update_preview_exact_apply_and_offline(self):
        self.shared()
        before = self.inventory()
        code, out = self.cli('update', '--ref', self.new_pin)
        self.assertEqual(code, 0, out)
        self.assertEqual(before, self.inventory())
        code, out = self.cli('update', '--ref', self.new_pin, '--apply')
        self.assertEqual(code, 0, out)
        self.assertTrue((self.project / '.zcode/skills/spring-boot').is_symlink())
        self.assertEqual(self.cli('sync', offline=True)[1]['result'], 'NOOP')
        self.assertEqual(self.cli('audit', offline=True)[1]['result'], 'STATIC_MATCH')

    def test_missing_link_audit_doctor_and_repair(self):
        self.shared()
        self.link.unlink()
        before = self.inventory()
        for command in ('audit', 'doctor'):
            code, out = self.cli(command)
            self.assertEqual((code, out['result']), (1, 'DRIFT'), out)
            self.assertEqual(before, self.inventory())
        self.assertEqual(self.cli('sync')[0], 0)
        self.assertTrue(self.link.is_symlink())

    def test_dangling_owned_link_restores_missing_canonical(self):
        self.shared()
        shutil.rmtree(self.project / '.agents/skills/java-style')
        self.assertTrue(self.link.is_symlink())
        self.assertFalse(self.link.exists())
        self.assertEqual(self.cli('audit')[1]['result'], 'DRIFT')
        code, out = self.cli('sync')
        self.assertEqual(code, 0, out)
        self.assertTrue((self.link / 'SKILL.md').is_file())

    def test_retargeted_link_blocks_sync_audit_and_detach(self):
        self.shared()
        self.link.unlink()
        self.link.symlink_to(self.root / 'missing', target_is_directory=True)
        self.blocked_unchanged('sync', codes=['MANAGED_MODIFIED'])
        self.blocked_unchanged('audit', codes=['MANAGED_MODIFIED'])
        self.change_spec(hosts=[])
        self.blocked_unchanged('sync', codes=['MANAGED_MODIFIED'])

    def test_owned_link_replaced_by_directory_blocks(self):
        self.shared()
        self.link.unlink()
        self.link.mkdir()
        fixture.write(self.link, 'user.txt', 'preserve')
        self.blocked_unchanged('sync', codes=['LINK_TYPE'])
        self.assertEqual((self.link / 'user.txt').read_text(), 'preserve')

    def test_modified_body_through_alias_blocks(self):
        self.shared()
        (self.link / 'SKILL.md').write_text('user edit via host')
        self.blocked_unchanged('sync', codes=['MANAGED_MODIFIED'])

    def test_extra_file_in_canonical_blocks_adapter_removal(self):
        self.shared()
        (self.link / 'notes.txt').write_text('user')
        self.change_spec(hosts=[])
        self.blocked_unchanged('sync', codes=['UNOWNED'])

    def test_foreign_link_identical_or_dangling_not_adopted(self):
        self.link.parent.mkdir(parents=True)
        for target in ('../../.agents/skills/java-style', '../../missing'):
            with self.subTest(target=target):
                self.link.symlink_to(target, target_is_directory=True)
                self.blocked_unchanged('init', '--profile', 'java', '--repository', self.repository,
                                       '--ref', self.pin, '--target', 'skills-only', '--host', 'zcode',
                                       codes=['UNOWNED'])
                self.link.unlink()

    def test_foreign_directory_or_git_text_placeholder_not_adopted(self):
        self.link.parent.mkdir(parents=True)
        for kind in ('directory', 'file'):
            with self.subTest(kind=kind):
                if kind == 'directory':
                    self.link.mkdir()
                else:
                    self.link.write_text('../../.agents/skills/java-style')
                self.blocked_unchanged('init', '--profile', 'java', '--repository', self.repository,
                                       '--ref', self.pin, '--target', 'skills-only', '--host', 'zcode',
                                       codes=['LINK_TYPE'])
                if kind == 'directory':
                    self.link.rmdir()
                else:
                    self.link.unlink()

    def test_symlink_parent_blocks_and_preserves_external(self):
        external = self.root / 'external'
        external.mkdir()
        (self.project / '.zcode').symlink_to(external, target_is_directory=True)
        self.blocked_unchanged('init', '--profile', 'java', '--repository', self.repository,
                               '--ref', self.pin, '--target', 'skills-only', '--host', 'zcode',
                               codes=['SYMLINK'])
        self.assertEqual(list(external.iterdir()), [])

    def test_duplicate_host_roots_block(self):
        for host, root in [('zcode', self.home / '.zcode/skills'),
                           ('antigravity', self.home / '.gemini/config/skills'),
                           ('antigravity', self.home / '.gemini/antigravity/skills'),
                           ('antigravity', self.project / '.agent/skills')]:
            with self.subTest(host=host, root=root):
                entry = root / 'java-style/SKILL.md'
                fixture.write(root, 'java-style/SKILL.md', '---\ndescription: duplicate without name\n---\nBody'
                              if host == 'antigravity' else (self.source / 'skills/java-style/SKILL.md').read_bytes())
                self.blocked_unchanged('init', '--profile', 'java', '--repository', self.repository,
                                       '--ref', self.pin, '--target', 'skills-only', '--host', host,
                                       codes=['SKILL_COLLISION'])
                entry.unlink()

    def test_legacy_antigravity_root_alias_not_accepted(self):
        (self.project / '.agent').mkdir()
        (self.project / '.agent/skills').symlink_to('../.agents/skills', target_is_directory=True)
        self.blocked_unchanged('init', '--profile', 'java', '--repository', self.repository,
                               '--ref', self.pin, '--target', 'skills-only', '--host', 'antigravity',
                               codes=['SYMLINK'])

    def test_extra_discovery_alias_does_not_duplicate_owned_links(self):
        self.shared()
        code, out = self.cli('sync', extra=[self.project / '.agents/skills', self.project / '.zcode/skills'])
        self.assertEqual((code, out['result']), (0, 'NOOP'), out)

    def test_forged_receipt_link_blocks(self):
        self.shared()
        receipt = load_json((self.project / RECEIPT).read_bytes())
        receipt['links']['../../external'] = 'danger'
        fixture.write(self.project, RECEIPT, encoded(receipt))
        self.blocked_unchanged('sync', codes=['STATE'])

    def test_forged_lock_and_receipt_link_target_blocks(self):
        self.shared()
        lock, receipt = read_state(self.project)
        lock['links']['.zcode/skills/java-style'] = '../../external'
        receipt['links'] = lock['links']
        receipt['lock_sha256'] = digest(encoded(lock))
        fixture.write(self.project, LOCK, encoded(lock))
        fixture.write(self.project, RECEIPT, encoded(receipt))
        self.blocked_unchanged('sync', codes=['STATE'])

    def test_unsupported_link_creation_blocks_before_project_writes(self):
        before = self.inventory()
        with patch.object(Path, 'symlink_to', side_effect=OSError('permission denied')):
            # Dry-run makes no probe and still previews the requested links.
            self.shared('--dry-run')
            self.blocked_unchanged('init', '--profile', 'java', '--repository', self.repository,
                                   '--ref', self.pin, '--target', 'skills-only', '--host', 'zcode',
                                   codes=['LINK_UNAVAILABLE'])
        self.assertEqual(before, self.inventory())
        self.assertFalse((self.project / '.agents').exists())

    def test_project_link_failure_rolls_back_files(self):
        original = deploy._replace
        def fail(path, data, mode):
            if isinstance(data, Link):
                raise OSError('project filesystem denies links')
            original(path, data, mode)
        with patch.object(deploy, '_replace', side_effect=fail):
            self.blocked_unchanged('init', '--profile', 'java', '--repository', self.repository,
                                   '--ref', self.pin, '--target', 'skills-only', '--host', 'zcode',
                                   codes=['APPLY_FAILED'])
        self.assertEqual(self.inventory(), {})

    def test_failed_detach_restores_link_and_recovery_records_link_text(self):
        self.shared()
        self.change_spec(hosts=[])
        original = deploy._replace
        def fail(path, data, mode):
            if path.name == LOCK and data is not None:
                raise OSError('fixture lock failure')
            original(path, data, mode)
        with patch.object(deploy, '_replace', side_effect=fail):
            self.blocked_unchanged('sync', codes=['APPLY_FAILED'])
        self.assertTrue(self.link.is_symlink())
        records = [load_json(p.read_bytes()) for p in (self.cache / 'recovery').glob('*/recovery.json')]
        self.assertTrue(any(r['files'].get('.zcode/skills/java-style', {}).get('target') ==
                            '../../.agents/skills/java-style' for r in records))
        self.assertEqual(list((self.cache / 'recovery').rglob('SKILL.md')), [])

    def test_link_concurrent_change_blocked(self):
        self.shared()
        change = Plan(self.project, link_paths={'.zcode/skills/java-style'})
        change.put('.zcode/skills/java-style', None)
        self.link.unlink()
        self.link.symlink_to('../../missing', target_is_directory=True)
        with self.assertRaises(Error) as caught:
            apply(change, self.cache)
        self.assertEqual(caught.exception.code, 'CONCURRENT_CHANGE')
        self.assertEqual(os.readlink(self.link), '../../missing')

    def test_link_rollback_preserves_concurrent_retarget(self):
        link_rel = '.zcode/skills/java-style'
        change = Plan(self.project, link_paths={link_rel})
        change.put(link_rel, Link('../../.agents/skills/java-style'))
        change.put('z-fail', b'new')
        original = deploy._replace
        def fail(path, data, mode):
            if path.name == 'z-fail':
                self.link.unlink()
                self.link.symlink_to('../../user-target', target_is_directory=True)
                raise OSError('concurrent writer')
            original(path, data, mode)
        with patch.object(deploy, '_replace', side_effect=fail), self.assertRaises(Error) as caught:
            apply(change, self.cache)
        self.assertIn(link_rel, str(caught.exception))
        self.assertEqual(os.readlink(self.link), '../../user-target')

    def test_project_move_preserves_relative_links(self):
        self.shared()
        moved = self.root / 'moved project with spaces'
        self.project.rename(moved)
        self.project = moved
        self.assertTrue((self.link / 'SKILL.md').samefile(self.project / '.agents/skills/java-style/SKILL.md'))
        self.assertEqual(self.cli('sync')[1]['result'], 'NOOP')

    def test_host_format_block_is_before_apply_and_preserves_source(self):
        source = self.root / 'long-description-source'
        fixture.initialize(source)
        data = ('---\nname: sample\ndescription: ' + 'x' * 1025 + '\n---\nBody\n').encode()
        fixture.write(source, 'skills/sample/SKILL.md', data)
        fixture.write(source, 'catalog/skills.json', encoded({'schema': 1, 'skills': {'sample': {
            'path': 'skills/sample', 'status': 'available', 'files': {'SKILL.md': digest(data)}}}}))
        fixture.write(source, 'profiles/sample.json', encoded({'schema': 1, 'roles': {'fixer': ['sample']}}))
        pin = fixture.commit(source)
        args = ('init', '--target', 'skills-only', '--profile', 'sample',
                '--repository', source.as_uri(), '--ref', pin)
        self.blocked_unchanged(*args, '--host', 'zcode', codes=['HOST_SKILL_FORMAT'])
        self.assertEqual(self.inventory(), {})
        code, out = self.cli(*args, '--host', 'antigravity')
        self.assertEqual(code, 0, out)
        self.assertEqual((self.project / '.agents/skills/sample/SKILL.md').read_bytes(), data)
        self.assertEqual((source / 'skills/sample/SKILL.md').read_bytes(), data)

    def test_real_react_profile_and_quality_addons_share_complete_snapshots(self):
        source = self.root / 'real-selected-source'
        fixture.initialize(source)
        definitions = ['profiles/react-vite.json', 'addons/engineering-quality.json']
        names = set()
        for rel in definitions:
            data = (fixture.REPO / rel).read_bytes()
            fixture.write(source, rel, data)
            names.update(name for group in load_json(data)['roles'].values() for name in group)
        for catalog in ('skills', 'additions'):
            original = load_json((fixture.REPO / f'catalog/{catalog}.json').read_bytes())
            # Bounded local-remote fixture; retain each selected source record unchanged.
            original['skills'] = {name: entry for name, entry in original['skills'].items() if name in names}
            fixture.write(source, f'catalog/{catalog}.json', encoded(original))
        for name in names:
            shutil.copytree(fixture.REPO / 'skills' / name, source / 'skills' / name)
        pin = fixture.commit(source)
        args = ['init', '--target', 'skills-only', '--host', 'zcode', '--host', 'antigravity',
                '--profile', 'react-vite', '--repository', source.as_uri(), '--ref', pin]
        args += ['--addon', 'engineering-quality']
        code, out = self.cli(*args)
        self.assertEqual(code, 0, out)
        self.assertEqual(set(out['skills']), names)
        for name in names:
            original = fixture.REPO / 'skills' / name
            for path in original.rglob('*'):
                if path.is_file():
                    relative = path.relative_to(original)
                    canonical = self.project / '.agents/skills' / name / relative
                    alias = self.project / '.zcode/skills' / name / relative
                    self.assertEqual(canonical.read_bytes(), path.read_bytes())
                    self.assertTrue(alias.samefile(canonical))
        before = self.inventory()
        self.assertEqual(self.cli('sync', offline=True)[1]['result'], 'NOOP')
        self.assertEqual(self.cli('audit', offline=True)[1]['result'], 'STATIC_MATCH')
        self.assertEqual(before, self.inventory())

    def test_resource_tree_shared_without_copy_or_rewrite(self):
        source = self.root / 'resource-source'
        fixture.initialize(source)
        name = 'sample'
        files = {'SKILL.md': b'---\nname: sample\ndescription: Read the reference\n---\nSee refs/guide.md\n',
                 'refs/guide.md': b'Unchanged nested resource\n', 'assets/data.bin': b'\x00\x01\xff'}
        for rel, data in files.items():
            fixture.write(source, 'skills/sample/' + rel, data)
        fixture.write(source, 'catalog/skills.json', encoded({'schema': 1, 'skills': {name: {
            'path': 'skills/sample', 'status': 'available', 'files': {p: digest(b) for p, b in files.items()}}}}))
        fixture.write(source, 'profiles/sample.json', encoded({'schema': 1, 'roles': {'fixer': [name]}}))
        pin = fixture.commit(source)
        code, out = self.cli('init', '--target', 'skills-only', '--host', 'zcode', '--host', 'antigravity',
                             '--profile', 'sample', '--repository', source.as_uri(), '--ref', pin)
        self.assertEqual(code, 0, out)
        for rel, data in files.items():
            canonical = self.project / '.agents/skills/sample' / rel
            alias = self.project / '.zcode/skills/sample' / rel
            self.assertEqual(canonical.read_bytes(), data)
            self.assertTrue(alias.samefile(canonical))
        self.assertEqual(self.cli('sync')[1]['result'], 'NOOP')


class HostSchemaTests(unittest.TestCase):
    def test_invalid_hosts_and_preset_mixing(self):
        base = {'schema': 1, 'repository': 'https://example.com/source.git', 'profile': 'java'}
        for values in ({'hosts': ['zcode']}, {'target': 'pi', 'hosts': []},
                       {'target': 'skills-only', 'hosts': ['zcode', 'zcode']},
                       {'target': 'skills-only', 'hosts': ['unknown']},
                       {'target': 'skills-only', 'hosts': 'zcode'}, {'target': []}):
            with self.subTest(values=values), self.assertRaises(Error):
                manifest(encoded({**base, **values}))

    def test_current_catalog_entrypoints_fit_zcode_limits(self):
        from veyrix.common import load_yaml
        for path in sorted((fixture.REPO / 'skills').glob('*/SKILL.md')):
            text = path.read_text()
            front = load_yaml(text.split('---', 2)[1])
            with self.subTest(skill=path.parent.name):
                validate_skill(['zcode'], path.parent.name, front, text)

    def test_documented_zcode_limits_without_body_changes(self):
        validate_skill(['zcode'], 'sample', {'description': 'x' * 1024}, '---\n---\nbody')
        with self.assertRaises(Error) as caught:
            validate_skill(['zcode'], 'sample', {'description': 'x' * 1025}, '---\n---\nbody')
        self.assertEqual(caught.exception.code, 'HOST_SKILL_FORMAT')
        with self.assertRaises(Error):
            validate_skill(['zcode'], 'sample', {'description': 'ok'}, '---\n---' + 'x' * 100001)
        validate_skill(['antigravity'], 'sample', {'description': 'x' * 1025}, '---\n---' + 'x' * 100001)

    def test_windows_readlink_separator_normalization(self):
        with patch.object(Path, 'is_symlink', return_value=True), patch('veyrix.links.os') as platform:
            platform.name = 'nt'
            platform.readlink.return_value = r'..\..\.agents\skills\sample'
            self.assertEqual(read_link(Path('unused')), Link('../../.agents/skills/sample'))
            platform.name = 'posix'
            self.assertEqual(read_link(Path('unused')), Link(r'..\..\.agents\skills\sample'))

    def test_windows_reparse_parent_guard(self):
        from types import SimpleNamespace
        from veyrix.common import guarded
        with patch.object(Path, 'is_symlink', return_value=False), \
             patch.object(Path, 'lstat', return_value=SimpleNamespace(st_file_attributes=0x400)):
            with self.assertRaises(Error) as caught:
                guarded(Path('/project'), '.zcode/skills/sample')
        self.assertEqual(caught.exception.code, 'SYMLINK')

    def test_link_paths_are_canonical(self):
        self.assertEqual(skill_links({'target': 'skills-only', 'hosts': ['zcode']}, ['sample']),
                         {'.zcode/skills/sample': '../../.agents/skills/sample'})
        self.assertEqual(skill_links({'target': 'pi'}, ['sample']), {})


if __name__ == '__main__':
    unittest.main()

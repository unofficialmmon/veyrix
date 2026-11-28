"""Global instructions (P2): one pinned template plus a user-owned overlay, rendered into owned copies.

Real CLI, fake HOME, disposable Git remote. Negative cases check that HOME stayed byte-identical.
"""
from __future__ import annotations

import os
import shutil
import unittest
from pathlib import Path
from unittest.mock import patch

from veyrix.common import encoded, load_yaml
from test_global_scope import GLOBAL_STATE, GlobalHomeCase
from test_global_scope_baseline import snapshot
from test_stack_additions import inventory
from test_veyrix import REPO, commit

TARGETS = {
    'claude-code': '.claude/rules/veyrix-global.md',
    'zcode': '.zcode/AGENTS.md',
    'pi': '.pi/agent/AGENTS.md',
    'opencode': '.config/opencode/AGENTS.md',
    'antigravity': '.gemini/config/rules/veyrix-global.md',
}
SOURCE = '.agents/AGENTS.md'
OVERLAY = '.agents/AGENTS.local.md'


class GlobalInstructionTests(GlobalHomeCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        # A later pin without instruction templates stands in for an old catalog pin.
        (cls.source / 'catalog/instructions.json').unlink()
        shutil.rmtree(cls.source / 'instructions')
        cls.no_template_pin = commit(cls.source)

    def init_with(self, *hosts, extra=(), ref=None):
        args = [part for host in hosts for part in ('--instruction-host', host)]
        return self.g('init', '--profile', 'global-core', '--repository', self.source.as_uri(),
                      '--ref', ref or self.pin, *args, *extra)

    def template(self) -> str:
        return (REPO / 'instructions/global/AGENTS.md').read_text()

    def edit_manifest(self, **changes):
        path = self.home / GLOBAL_STATE[0]
        spec = load_yaml(path.read_bytes())
        spec.update(changes)
        path.write_bytes(encoded(spec))

    def test_instructions_only_init_renders_owned_copies(self):
        before = snapshot(self.home)
        out = self.assert_ok(self.init_with(*TARGETS))
        self.assertEqual((out['scope'], out['skills']), ('global', []))
        after = snapshot(self.home)
        self.assertEqual(set(after) - set(before), {SOURCE, *TARGETS.values(), *GLOBAL_STATE})
        source = (self.home / SOURCE).read_text()
        self.assertIn(self.template().strip(), source)
        for host, rel in TARGETS.items():
            path = self.home / rel
            self.assertFalse(path.is_symlink(), rel)
            if host == 'antigravity':
                text = path.read_text()
                self.assertTrue(text.startswith('---\ntrigger: always_on\n---\n'), text[:60])
                self.assertEqual(text.split('---\n', 2)[2], source)
            else:
                self.assertEqual(path.read_text(), source, rel)
        for command, expected in (('sync', 'NOOP'), ('audit', 'STATIC_MATCH')):
            self.assertEqual(self.assert_ok(self.g('--offline', command))['result'], expected)
        self.assertEqual(snapshot(self.home), after)

    def test_overlay_is_read_never_written_and_resyncs(self):
        overlay = self.home / OVERLAY
        overlay.parent.mkdir(parents=True)
        overlay.write_text('## Communication\n\n- Respond in Korean.\n')
        self.assert_ok(self.init_with('zcode'))
        self.assertIn('- Respond in Korean.', (self.home / TARGETS['zcode']).read_text())
        overlay.write_text('## Communication\n\n- Respond in English.\n')
        self.assertEqual(self.assert_ok(self.g('--offline', 'sync'))['result'], 'UPDATED')
        rendered = (self.home / TARGETS['zcode']).read_text()
        self.assertIn('- Respond in English.', rendered)
        self.assertNotIn('Korean', rendered)
        self.assertEqual(overlay.read_text(), '## Communication\n\n- Respond in English.\n')
        self.assertEqual(self.assert_ok(self.g('--offline', 'audit'))['result'], 'STATIC_MATCH')

    def test_existing_host_file_blocks_whole_apply(self):
        user_file = self.home / TARGETS['pi']
        user_file.parent.mkdir(parents=True)
        user_file.write_text('my rules\n')
        before = snapshot(self.home)
        out = self.assert_blocked(self.init_with('zcode', 'pi', extra=('--addon', 'humanizer')),
                                  'HOST_INSTRUCTIONS_EXIST')
        self.assertIn(TARGETS['pi'], out['message'])
        self.assertEqual(snapshot(self.home), before)
        self.assert_ok(self.init_with('zcode'))          # excluding the host is a valid choice
        self.assertEqual(user_file.read_text(), 'my rules\n')

    def test_tool_edit_of_owned_copy_is_drift_not_overwritten(self):
        self.assert_ok(self.init_with('opencode'))
        path = self.home / TARGETS['opencode']
        edited = path.read_text() + '\n<!-- CODEGRAPH_START -->\nblock\n<!-- CODEGRAPH_END -->\n'
        path.write_text(edited)
        self.assert_blocked(self.g('--offline', 'sync'), 'MANAGED_MODIFIED')
        self.assertEqual(path.read_text(), edited)

    def test_removing_a_host_deletes_only_its_copy(self):
        self.assert_ok(self.init_with('zcode', 'pi'))
        self.edit_manifest(instruction_hosts=['pi'])
        self.assert_ok(self.g('--offline', 'sync'))
        self.assertFalse((self.home / TARGETS['zcode']).exists())
        self.assertTrue((self.home / TARGETS['pi']).is_file())
        self.assertEqual(self.assert_ok(self.g('--offline', 'audit'))['result'], 'STATIC_MATCH')

    def test_relocated_host_configuration_is_refused(self):
        before = snapshot(self.home)
        with patch.dict(os.environ, {'PI_CODING_AGENT_DIR': str(self.home / 'elsewhere-pi')}):
            self.assert_blocked(self.init_with('pi'), 'SCOPE')
        with patch.dict(os.environ, {'OPENCODE_CONFIG_DIR': str(self.home / 'elsewhere-opencode')}):
            self.assert_blocked(self.init_with('opencode'), 'SCOPE')
        self.assertEqual(snapshot(self.home), before)

    def test_project_cannot_request_instruction_hosts(self):
        project_before = inventory(self.project)
        self.assert_blocked(self.p('init', '--profile', 'python', '--instruction-host', 'zcode',
                                   '--repository', self.source.as_uri(), '--ref', self.pin), 'SCOPE')
        self.assertEqual(inventory(self.project), project_before)

    def test_oversized_render_blocks_before_writes(self):
        overlay = self.home / OVERLAY
        overlay.parent.mkdir(parents=True)
        overlay.write_text('x' * 25_000 + '\n')
        before = snapshot(self.home)
        self.assert_blocked(self.init_with('antigravity'), 'HOST_INSTRUCTION_FORMAT')
        self.assertEqual(snapshot(self.home), before)

    def test_unknown_instruction_host_in_manifest_is_rejected(self):
        self.assert_ok(self.init_with('zcode'))
        self.edit_manifest(instruction_hosts=['codex'])
        self.assert_blocked(self.g('--offline', 'sync'), 'MANIFEST')

    def test_pin_without_template_is_reported(self):
        before = snapshot(self.home)
        self.assert_blocked(self.init_with('zcode', ref=self.no_template_pin), 'SOURCE_MISSING')
        self.assertEqual(snapshot(self.home), before)

    def test_project_receipt_cannot_claim_instruction_paths(self):
        import json
        from veyrix.common import digest
        self.assert_ok(self.project_init('--target', 'pi'))
        lock_path = self.project / 'veyrix.lock.json'
        receipt_path = self.project / '.agents/veyrix/managed.json'
        lock, receipt = json.loads(lock_path.read_bytes()), json.loads(receipt_path.read_bytes())
        lock['files'][TARGETS['zcode']] = receipt['files'][TARGETS['zcode']] = digest(b'forged')
        lock_bytes = encoded(lock)
        lock_path.write_bytes(lock_bytes)
        receipt['lock_sha256'] = digest(lock_bytes)
        receipt_path.write_bytes(encoded(receipt))
        self.assert_blocked(self.p('--offline', 'audit'), 'STATE')

    def test_project_sync_is_unaffected_by_global_instructions(self):
        self.assert_ok(self.project_init('--target', 'pi'))
        self.assert_ok(self.init_with('claude-code', 'zcode', 'pi', 'opencode', extra=('--addon', 'humanizer',
                                                                                         '--host', 'claude-code')))
        self.assertEqual(self.assert_ok(self.p('--offline', 'sync'))['result'], 'NOOP')


class InstructionCatalogTests(unittest.TestCase):
    def setUp(self):
        import tempfile
        from test_stack_additions import copy_repo
        self.tempdir = tempfile.TemporaryDirectory()
        self.root = copy_repo(Path(self.tempdir.name) / 'repo')

    def tearDown(self):
        self.tempdir.cleanup()

    def assert_instruction_error(self):
        from test_catalog import checker
        from veyrix.common import Error
        with self.assertRaises(Error) as caught:
            checker.check(self.root)
        self.assertEqual(caught.exception.code, 'INSTRUCTIONS')

    def test_real_index_passes(self):
        from test_catalog import checker
        self.assertEqual(checker.check(REPO)['instructions'], 1)

    def test_edited_template_without_index_update_fails(self):
        path = self.root / 'instructions/global/AGENTS.md'
        path.write_text(path.read_text() + '\n- An unreviewed rule.\n')
        self.assert_instruction_error()

    def test_unindexed_instruction_file_fails(self):
        (self.root / 'instructions/global/EXTRA.md').write_text('extra\n')
        self.assert_instruction_error()


if __name__ == '__main__':
    unittest.main()

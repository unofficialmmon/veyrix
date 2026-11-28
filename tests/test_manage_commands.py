"""P3 management commands: add/remove edit the selection with preview-first apply; search and outdated are read-only.

Real CLI, fake HOME, disposable Git remote. Previews and refusals check that nothing was written.
"""
from __future__ import annotations

import json
import unittest

from veyrix.common import load_yaml
from test_global_scope import GlobalHomeCase
from test_global_scope_baseline import snapshot
from test_stack_additions import inventory
from test_veyrix import commit, write


class ManageCommandTests(GlobalHomeCase):
    def manifest(self, root=None):
        return load_yaml(((root or self.project) / 'veyrix.yml').read_bytes())

    # --- add / remove ---------------------------------------------------------------------------

    def test_add_previews_then_applies(self):
        self.assert_ok(self.project_init('--target', 'pi'))
        before = inventory(self.project)
        out = self.assert_ok(self.p('add', 'humanizer'))
        self.assertEqual((out['result'], out['preview']), ('CHANGES_PLANNED', True))
        self.assertEqual(out['selection_change'], {'added': 'humanizer'})
        self.assertIn('veyrix.yml', {c['path'] for c in out['changes']})
        self.assertEqual(inventory(self.project), before)
        out = self.assert_ok(self.p('add', 'humanizer', '--apply'))
        self.assertEqual(out['result'], 'UPDATED')
        self.assertEqual(self.manifest()['addons'], ['humanizer'])
        self.assertTrue((self.project / '.agents/skills/humanizer/SKILL.md').is_file())
        for command, expected in (('sync', 'NOOP'), ('audit', 'STATIC_MATCH')):
            self.assertEqual(self.assert_ok(self.p('--offline', command))['result'], expected)

    def test_add_of_selected_addon_is_noop(self):
        self.assert_ok(self.project_init('--target', 'pi', '--addon', 'humanizer'))
        before = inventory(self.project)
        self.assertEqual(self.assert_ok(self.p('add', 'humanizer', '--apply'))['result'], 'NOOP')
        self.assertEqual(inventory(self.project), before)

    def test_add_conditional_requires_explicit_acceptance(self):
        self.assert_ok(self.project_init('--target', 'pi'))
        before = inventory(self.project)
        self.assert_blocked(self.p('add', 'python-testing', '--apply'), 'LIMITATIONS')
        self.assertEqual(inventory(self.project), before)
        self.assert_ok(self.p('add', 'python-testing', '--accept-limitations', 'python-testing-patterns', '--apply'))
        self.assertEqual(self.manifest()['accept_limitations'], ['python-testing-patterns'])

    def test_add_unknown_addon_is_refused(self):
        self.assert_ok(self.project_init('--target', 'pi'))
        before = inventory(self.project)
        self.assert_blocked(self.p('add', 'not-an-addon', '--apply'), 'SOURCE_MISSING')
        self.assertEqual(inventory(self.project), before)

    def test_remove_deletes_files_and_prunes_acceptance(self):
        self.assert_ok(self.project_init('--target', 'pi', '--addon', 'python-testing',
                                         '--accept-limitations', 'python-testing-patterns'))
        out = self.assert_ok(self.p('remove', 'python-testing', '--apply'))
        self.assertEqual(out['selection_change'], {'removed': 'python-testing'})
        spec = self.manifest()
        self.assertEqual((spec['addons'], spec['accept_limitations']), ([], []))
        self.assertFalse((self.project / '.agents/skills/python-testing-patterns').exists())
        self.assertEqual(self.assert_ok(self.p('--offline', 'audit'))['result'], 'STATIC_MATCH')

    def test_remove_of_profile_skill_or_unselected_addon_is_refused(self):
        self.assert_ok(self.project_init('--target', 'pi'))
        before = inventory(self.project)
        out = self.assert_blocked(self.p('remove', 'python-code-style', '--apply'), 'SELECTION')
        self.assertIn('profile', out['message'])
        self.assert_blocked(self.p('remove', 'humanizer', '--apply'), 'SELECTION')
        self.assertEqual(inventory(self.project), before)

    def test_hand_formatted_manifest_is_not_rewritten(self):
        self.assert_ok(self.project_init('--target', 'pi'))
        hand = ('# my notes stay here\n'
                f'schema: 1\nrepository: {self.source.as_uri()}\nprofile: python\ntarget: pi\n'
                'addons: []\naccept_limitations: []\n')
        write(self.project, 'veyrix.yml', hand)
        self.assertEqual(self.assert_ok(self.p('--offline', 'sync'))['result'], 'NOOP')
        self.assert_blocked(self.p('add', 'humanizer', '--apply'), 'MANIFEST_FORMAT')
        self.assertEqual((self.project / 'veyrix.yml').read_text(), hand)

    def test_global_add_and_remove(self):
        self.assert_ok(self.global_init('--addon', 'humanizer', '--host', 'claude-code'))
        self.assert_ok(self.g('add', 'pnpm', '--apply'))
        self.assertTrue((self.home / '.claude/skills/pnpm').is_symlink())
        self.assert_ok(self.g('remove', 'humanizer', '--apply'))
        self.assertFalse((self.home / '.agents/skills/humanizer').exists())
        self.assertFalse((self.home / '.claude/skills/humanizer').is_symlink())
        self.assertEqual(load_yaml((self.home / '.agents/veyrix/veyrix.yml').read_bytes())['addons'], ['pnpm'])
        self.assertEqual(self.assert_ok(self.g('--offline', 'audit'))['result'], 'STATIC_MATCH')

    # --- search ---------------------------------------------------------------------------------

    def test_search_matches_ids_and_descriptions(self):
        common = ('--repository', self.source.as_uri(), '--ref', self.pin)
        out = self.assert_ok(self.p('search', 'AI-sounding', *common))
        self.assertIn('humanizer', [m['addon'] for m in out['matches']])
        out = self.assert_ok(self.p('search', 'strict', 'dependency', *common))
        self.assertIn('pnpm', [m['addon'] for m in out['matches']])
        self.assertNotIn('humanizer', [m['addon'] for m in out['matches']])
        self.assertEqual(self.assert_ok(self.p('search', 'zz-no-such-term', *common))['matches'], [])
        self.assertEqual(snapshot(self.home), {})

    # --- outdated -------------------------------------------------------------------------------

    def test_outdated_reports_each_pin_without_writing(self):
        self.assert_ok(self.project_init('--target', 'pi'))
        self.assert_ok(self.global_init('--addon', 'humanizer'))
        other = self.project.parent / 'not-a-veyrix-project'
        other.mkdir()
        write(self.source, 'docs/outdated-probe.md', 'probe\n')
        newer = commit(self.source)
        project_before, home_before = inventory(self.project), snapshot(self.home)
        out = self.assert_ok(self.run_cli(['--global', 'outdated', str(self.project), str(other), '--ref', newer]))
        rows = {row['path']: row for row in out['projects']}
        self.assertEqual(rows[str(self.project)]['status'], 'DIFFERENT')
        self.assertEqual(rows[str(other)]['status'], 'NOT_INITIALIZED')
        self.assertEqual(rows[str(self.home)]['scope'], 'global')
        out = self.assert_ok(self.run_cli(['outdated', str(self.project), '--ref', self.pin]))
        self.assertEqual(out['projects'][0]['status'], 'CURRENT')
        self.assertEqual((inventory(self.project), snapshot(self.home)), (project_before, home_before))


if __name__ == '__main__':
    unittest.main()

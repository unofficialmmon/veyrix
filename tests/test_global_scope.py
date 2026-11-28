"""Global scope (P1): user-level Skills under HOME with the same pin/lock/ownership rules as projects.

Real CLI, fake HOME and a disposable local Git remote. Every negative case checks that HOME (and the
project, where present) stayed byte-identical.
"""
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

from veyrix import deploy
from veyrix.cli import main
from veyrix.common import encoded, load_yaml
from test_global_scope_baseline import snapshot
from test_stack_additions import copy_repo, inventory
from test_veyrix import REPO, commit, initialize, write

GLOBAL_STATE = ('.agents/veyrix/veyrix.yml', '.agents/veyrix/veyrix.lock.json', '.agents/veyrix/managed.json')


class GlobalHomeCase(unittest.TestCase):
    """Fake HOME, disposable source repository and CLI helpers; defines no tests itself."""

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
        root = Path(self.tempdir.name)
        self.home = root / 'home'
        self.home.mkdir()
        self.cache = root / 'cache'
        self.project = root / 'project'
        initialize(self.project)
        write(self.project, 'AGENTS.md', 'User-owned project instructions.\n')
        self.environment = patch.dict(os.environ, {
            'HOME': str(self.home), 'XDG_CONFIG_HOME': str(self.home / '.config'),
            'OPENCODE_CONFIG_DIR': str(self.home / '.config/opencode'),
        })
        self.environment.start()
        os.environ.pop('CLAUDE_CONFIG_DIR', None)

    def tearDown(self):
        self.environment.stop()
        self.tempdir.cleanup()

    def run_cli(self, argv):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            code = main(['--cache-dir', str(self.cache), '--allow-local-source', *argv])
        return code, json.loads(out.getvalue())

    def g(self, *args):
        return self.run_cli(['--global', *args])

    def p(self, *args, project=None):
        return self.run_cli(['--project', str(project or self.project), *args])

    def global_init(self, *extra):
        return self.g('init', '--profile', 'global-core', '--repository', self.source.as_uri(),
                      '--ref', self.pin, *extra)

    def project_init(self, *extra, project=None):
        return self.p('init', '--profile', 'python', '--repository', self.source.as_uri(),
                      '--ref', self.pin, *extra, project=project)

    def user_skill(self, name='vite'):
        """An unowned Skill installed by another tool."""
        target = self.home / '.agents/skills' / name
        shutil.copytree(REPO / 'skills' / name, target)
        return target

    def assert_ok(self, result):
        code, out = result
        self.assertEqual(code, 0, out)
        return out

    def assert_blocked(self, result, expected):
        code, out = result
        self.assertNotEqual(code, 0, out)
        self.assertEqual(out['code'], expected, out)
        return out


class GlobalScopeTests(GlobalHomeCase):
    # --- deployment and ownership -------------------------------------------------------------

    def test_global_init_writes_only_owned_paths(self):
        self.user_skill('vite')
        before = snapshot(self.home)
        out = self.assert_ok(self.global_init('--addon', 'humanizer', '--host', 'claude-code', '--host', 'zcode'))
        self.assertEqual((out['scope'], out['target'], out['skills']), ('global', 'skills-only', ['humanizer']))
        after = snapshot(self.home)
        added = set(after) - set(before)
        files = {'.agents/skills/humanizer/' + p for p in inventory(REPO / 'skills/humanizer')}
        self.assertEqual(added, files | set(GLOBAL_STATE) | {'.claude/skills/humanizer', '.zcode/skills/humanizer'})
        self.assertEqual({p: after[p] for p in before}, before)
        for link in ('.claude/skills/humanizer', '.zcode/skills/humanizer'):
            self.assertEqual(os.readlink(self.home / link), '../../.agents/skills/humanizer')
        self.assertTrue((self.home / '.claude/skills/humanizer/SKILL.md').samefile(
            self.home / '.agents/skills/humanizer/SKILL.md'))
        self.assertEqual(inventory(self.home / '.agents/skills/humanizer'), inventory(REPO / 'skills/humanizer'))
        self.assertTrue(any('~/.agents/skills' in note for note in out['notes']), out['notes'])
        self.assertTrue(any('older than 0.4.0' in note for note in out['notes']), out['notes'])
        for command, expected in (('sync', 'NOOP'), ('audit', 'STATIC_MATCH')):
            self.assertEqual(self.assert_ok(self.g('--offline', command))['result'], expected)
        self.assertEqual(snapshot(self.home), after)

    def test_global_profiles_are_browsable(self):
        out = self.assert_ok(self.g('profiles', '--repository', self.source.as_uri(), '--ref', self.pin))
        entry = next(e for e in out['profiles'] if e['id'] == 'global-core')
        self.assertEqual(entry['skills'], [])

    def test_global_removal_deletes_owned_files_and_links(self):
        self.assert_ok(self.global_init('--addon', 'humanizer', '--addon', 'pnpm', '--host', 'claude-code'))
        manifest = self.home / GLOBAL_STATE[0]
        spec = load_yaml(manifest.read_bytes())
        spec['addons'].remove('humanizer')
        manifest.write_bytes(encoded(spec))
        out = self.assert_ok(self.g('--offline', 'sync'))
        self.assertEqual(out['skills'], ['pnpm'])
        self.assertFalse((self.home / '.agents/skills/humanizer').exists())
        self.assertFalse((self.home / '.claude/skills/humanizer').is_symlink())
        self.assertTrue((self.home / '.claude/skills/pnpm').is_symlink())
        self.assertEqual(self.assert_ok(self.g('--offline', 'audit'))['result'], 'STATIC_MATCH')

    def test_failed_global_apply_rolls_back_home(self):
        before = snapshot(self.home)
        original = deploy._replace

        def fail(path, data, mode):
            if path.as_posix().endswith('.zcode/skills/humanizer'):
                raise OSError('simulated link failure')
            original(path, data, mode)

        with patch.object(deploy, '_replace', side_effect=fail):
            self.assert_blocked(self.global_init('--addon', 'humanizer', '--host', 'claude-code', '--host', 'zcode'),
                                'APPLY_FAILED')
        self.assertEqual(snapshot(self.home), before)

    def test_unowned_global_skill_with_same_id_blocks_without_adoption(self):
        # ~/.agents/skills/<id> is the global write target itself, so another owner's file there is UNOWNED.
        self.user_skill('pnpm')
        before = snapshot(self.home)
        self.assert_blocked(self.global_init('--addon', 'pnpm'), 'UNOWNED')
        self.assertEqual(snapshot(self.home), before)

    # --- compatibility with existing projects (two HOMEs) --------------------------------------

    def test_projects_stay_noop_before_and_after_global_install(self):
        self.assert_ok(self.project_init('--target', 'pi'))
        self.assertEqual(self.assert_ok(self.p('--offline', 'sync'))['result'], 'NOOP')   # clean HOME (CI)
        self.assert_ok(self.global_init('--addon', 'humanizer', '--host', 'claude-code', '--host', 'zcode'))
        project_before, home_before = inventory(self.project), snapshot(self.home)
        self.assertEqual(self.assert_ok(self.p('--offline', 'sync'))['result'], 'NOOP')   # developer HOME
        self.assertEqual((inventory(self.project), snapshot(self.home)), (project_before, home_before))

    def test_project_selecting_link_hosts_accepts_owned_global_links(self):
        self.assert_ok(self.global_init('--addon', 'humanizer', '--host', 'claude-code', '--host', 'zcode'))
        self.assert_ok(self.project_init('--target', 'skills-only', '--host', 'claude-code', '--host', 'zcode'))
        self.assertEqual(self.assert_ok(self.p('--offline', 'sync'))['result'], 'NOOP')

    def test_retargeted_global_link_is_not_trusted(self):
        self.user_skill('vite')
        self.assert_ok(self.global_init('--addon', 'humanizer', '--host', 'claude-code'))
        self.assert_ok(self.project_init('--target', 'pi'))
        link = self.home / '.claude/skills/humanizer'
        link.unlink()
        link.symlink_to('../../.agents/skills/vite', target_is_directory=True)
        project_before = inventory(self.project)
        self.assert_blocked(self.p('--offline', 'sync'), 'DISCOVERY')
        self.assert_blocked(self.g('--offline', 'audit'), 'MANAGED_MODIFIED')
        self.assertEqual(inventory(self.project), project_before)
        self.assertEqual(os.readlink(link), '../../.agents/skills/vite')

    def test_unowned_link_next_to_global_state_still_blocks(self):
        self.user_skill('vite')
        self.assert_ok(self.global_init('--addon', 'humanizer', '--host', 'claude-code'))
        self.assert_ok(self.project_init('--target', 'pi'))
        (self.home / '.claude/skills/vite').symlink_to('../../.agents/skills/vite', target_is_directory=True)
        self.assert_blocked(self.p('--offline', 'sync'), 'DISCOVERY')

    def test_modified_global_state_fails_closed(self):
        self.assert_ok(self.global_init('--addon', 'humanizer', '--host', 'claude-code'))
        self.assert_ok(self.project_init('--target', 'pi'))
        lock = self.home / GLOBAL_STATE[1]
        lock.write_bytes(lock.read_bytes() + b'\n')
        self.assert_blocked(self.p('--offline', 'sync'), 'DISCOVERY')

    def test_same_id_in_global_and_project_is_diagnosed_not_replaced(self):
        self.assert_ok(self.global_init('--addon', 'humanizer', '--host', 'claude-code'))
        before = snapshot(self.home)
        out = self.assert_blocked(self.project_init('--target', 'pi', '--addon', 'humanizer'), 'SKILL_COLLISION')
        self.assertIn('global', out['message'])
        self.assertFalse((self.project / 'veyrix.yml').exists())
        self.assertEqual(snapshot(self.home), before)

    def test_global_install_after_project_selection_is_diagnosed_on_project_sync(self):
        self.assert_ok(self.project_init('--target', 'pi', '--addon', 'humanizer'))
        self.assert_ok(self.global_init('--addon', 'humanizer'))
        project_before = inventory(self.project)
        out = self.assert_blocked(self.p('--offline', 'sync'), 'SKILL_COLLISION')
        self.assertIn('global', out['message'])
        self.assertEqual(inventory(self.project), project_before)

    # --- scope validation ----------------------------------------------------------------------

    def test_invalid_global_requests_block_before_writes(self):
        before = snapshot(self.home)
        cases = [
            self.global_init('--addon', 'humanizer', '--target', 'pi'),
            self.global_init('--addon', 'humanizer', '--target', 'skills-only', '--host', 'antigravity'),
            self.g('init', '--profile', 'python', '--repository', self.source.as_uri(), '--ref', self.pin),
            self.run_cli(['--global', '--project', str(self.project), 'sync']),
        ]
        with patch.dict(os.environ, {'CLAUDE_CONFIG_DIR': str(self.home / 'relocated-claude')}):
            cases.append(self.global_init('--addon', 'humanizer', '--host', 'claude-code'))
        for result in cases:
            self.assert_blocked(result, 'SCOPE')
        self.assertEqual(snapshot(self.home), before)

    def test_project_cannot_select_global_profile(self):
        project_before = inventory(self.project)
        self.assert_blocked(self.p('init', '--profile', 'global-core', '--addon', 'humanizer',
                                   '--repository', self.source.as_uri(), '--ref', self.pin), 'SCOPE')
        self.assertEqual(inventory(self.project), project_before)

    def test_home_cannot_hold_project_and_global_state(self):
        initialize(self.home)
        self.assert_ok(self.project_init('--target', 'pi', project=self.home))
        before = snapshot(self.home)
        self.assert_blocked(self.global_init('--addon', 'humanizer'), 'SCOPE')
        self.assertEqual(snapshot(self.home), before)

    def test_project_state_at_home_is_not_mistaken_for_global_state(self):
        initialize(self.home)
        self.assert_ok(self.project_init('--target', 'pi', project=self.home))
        # A different profile: the HOME project's python Skills now sit in ~/.agents/skills.
        out = self.assert_ok(self.p('init', '--profile', 'kotlin', '--target', 'pi',
                                    '--repository', self.source.as_uri(), '--ref', self.pin))
        self.assertFalse(any('Global Veyrix state' in note for note in out['notes']), out['notes'])

    def test_project_at_home_is_refused_when_global_state_exists(self):
        self.assert_ok(self.global_init('--addon', 'humanizer'))
        initialize(self.home)
        before = snapshot(self.home)
        self.assert_blocked(self.project_init('--target', 'pi', project=self.home), 'SCOPE')
        self.assertEqual(snapshot(self.home), before)

    def test_hosts_reports_global_adapters(self):
        out = self.assert_ok(self.run_cli(['hosts']))
        self.assertEqual(sorted(out['global']['adapters']), ['claude-code', 'zcode'])
        self.assertIn('pi', out['global']['native_readers'])


if __name__ == '__main__':
    unittest.main()

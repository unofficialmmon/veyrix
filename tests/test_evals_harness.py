"""The T2 runner's offline parts: fixture preparation and Skill-read detection (no model calls)."""
from __future__ import annotations

import importlib.util
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]

spec = importlib.util.spec_from_file_location('run_evals', REPO / 'tools/run_evals.py')
run_evals = importlib.util.module_from_spec(spec)
spec.loader.exec_module(run_evals)

SKILL = 'regression-proof'


class SkillReadDetectionTests(unittest.TestCase):
    def test_codex_counts_only_commands_that_open_the_skill(self):
        events = [
            {'type': 'item.started', 'item': {'type': 'command_execution',
                                              'command': "bash -lc 'rg --files' # lists .agents/skills/x"}},
            {'type': 'item.completed', 'item': {'type': 'command_execution',
                                                'aggregated_output': f'.agents/skills/{SKILL}/SKILL.md'}},
            {'type': 'item.started', 'item': {'type': 'command_execution',
                                              'command': f"bash -lc 'cat .agents/skills/{SKILL}/SKILL.md'"}},
        ]
        self.assertEqual(run_evals.skill_reads('codex', SKILL, events), 1)

    def test_pi_ignores_the_system_prompt_listing(self):
        listing = {'type': 'message_end', 'message': {'role': 'system', 'content': f'/x/{SKILL}/SKILL.md'}}
        read = {'type': 'tool_execution_start', 'toolName': 'read', 'args': {'path': f'/run/.agents/skills/{SKILL}/SKILL.md'}}
        self.assertEqual(run_evals.skill_reads('pi', SKILL, [listing]), 0)
        self.assertEqual(run_evals.skill_reads('pi', SKILL, [listing, read]), 1)


class FixturePreparationTests(unittest.TestCase):
    def test_conditions_differ_only_by_the_skill(self):
        with tempfile.TemporaryDirectory() as temp:
            a, task_a = run_evals.prepare(SKILL, 'S1', 'A', Path(temp) / 'a')
            b, task_b = run_evals.prepare(SKILL, 'S1', 'B', Path(temp) / 'b')
            files = lambda root: sorted(p.relative_to(root).as_posix() for p in root.rglob('*')
                                        if p.is_file() and '.git' not in p.relative_to(root).parts)
            self.assertEqual(task_a, task_b)
            self.assertNotIn('TASK.txt', files(a))
            self.assertFalse(any('__pycache__' in f for f in files(a)))
            extra = sorted(set(files(b)) - set(files(a)))
            self.assertTrue(extra and all(f.startswith(f'.agents/skills/{SKILL}/') for f in extra))
            self.assertEqual(set(files(a)) - set(files(b)), set())

    def test_every_fixture_has_a_task_and_a_post_check(self):
        for skill, scenario in run_evals.CHECKS:
            with self.subTest(skill=skill, scenario=scenario):
                self.assertTrue((REPO / 'evals/fixtures' / skill / scenario / 'TASK.txt').is_file())


if __name__ == '__main__':
    unittest.main()

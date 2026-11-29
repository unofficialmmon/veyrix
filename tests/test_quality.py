"""P4 quality: static Skill checks (catalog/quality.json) and the read-only project instruction audit."""
from __future__ import annotations

import json
import shutil
import tempfile
import unittest
from pathlib import Path

from veyrix.common import Error, encoded
from test_catalog import checker
from test_global_scope import GlobalHomeCase
from test_stack_additions import copy_repo, inventory
from test_veyrix import REPO, write


def make_skill(root: Path, directory: str, *, name=None, description='Does one thing. Use when testing.',
               body='Body.\n', files=None) -> Path:
    skill = root / directory
    skill.mkdir(parents=True)
    front = f'---\nname: {name or directory}\ndescription: {json.dumps(description)}\n---\n'
    (skill / 'SKILL.md').write_text(front + body)
    for rel, text in (files or {}).items():
        (skill / rel).parent.mkdir(parents=True, exist_ok=True)
        (skill / rel).write_text(text)
    return skill


class SkillQualityTests(unittest.TestCase):
    def setUp(self):
        self.tempdir = tempfile.TemporaryDirectory()
        self.root = Path(self.tempdir.name)

    def tearDown(self):
        self.tempdir.cleanup()

    def warnings(self, skill: Path) -> list[str]:
        return checker.skill_quality(skill)['warnings']

    def test_clean_skill_passes(self):
        skill = make_skill(self.root, 'clean-skill', body='See [ref](references/a.md).\n',
                           files={'references/a.md': 'Plain reference.\n'})
        self.assertEqual(checker.skill_quality(skill)['static'], 'PASS')

    def test_each_rule_is_detected(self):
        cases = {
            'NAME': make_skill(self.root, 'dir-name', name='other-name'),
            'DESCRIPTION_LENGTH': make_skill(self.root, 'long-description', description='x' * 1100),
            'BODY_LINES': make_skill(self.root, 'long-body', body='line\n' * 600),
            'BODY_TOKENS': make_skill(self.root, 'wide-body', body='x' * 25_000 + '\n'),
            'OUTSIDE_REFERENCE': make_skill(self.root, 'outside-link', body='[x](../sibling/SKILL.md)\n'),
            'MISSING_REFERENCE': make_skill(self.root, 'missing-link', body='[x](references/none.md)\n'),
            'CHAINED_REFERENCE': make_skill(self.root, 'chained-link', body='[a](references/a.md)\n',
                                            files={'references/a.md': '[b](b.md)\n', 'references/b.md': 'b\n'}),
            'WINDOWS_PATH': make_skill(self.root, 'windows-link', body='[x](references\\a.md)\n'),
        }
        for expected, skill in cases.items():
            with self.subTest(rule=expected):
                self.assertEqual(self.warnings(skill), [expected])


class QualityIndexTests(unittest.TestCase):
    def test_real_index_is_current_and_complete(self):
        out = checker.check(REPO)
        self.assertEqual(out['quality']['pass'] + out['quality']['warn'], out['skills'])
        data = json.loads((REPO / 'catalog/quality.json').read_bytes())
        self.assertEqual(set(data['criteria']), set(checker.QUALITY_CRITERIA))
        summary = json.loads((REPO / 'evals/results/summary.json').read_bytes())['skills']
        for name, q in data['skills'].items():
            self.assertEqual(q['behavior'], summary.get(name, {}).get('behavior', 'NOT_RUN'), name)

    def test_behavior_record_without_evidence_fails(self):
        with tempfile.TemporaryDirectory() as temp:
            root = copy_repo(Path(temp) / 'repo')
            path = root / 'evals/results/summary.json'
            data = json.loads(path.read_bytes())
            data['skills']['humanizer'] = {'behavior': 'IMPROVED', 'evidence': 'evals/results/missing.md'}
            path.write_bytes(encoded(data))
            with self.assertRaises(Error) as caught:
                checker.check(root)
            self.assertEqual(caught.exception.code, 'QUALITY')

    def test_stale_index_fails(self):
        with tempfile.TemporaryDirectory() as temp:
            root = copy_repo(Path(temp) / 'repo')
            path = root / 'catalog/quality.json'
            data = json.loads(path.read_bytes())
            data['skills']['humanizer']['static'] = 'PASS'
            data['skills']['humanizer']['warnings'] = []
            path.write_bytes(encoded(data))
            with self.assertRaises(Error) as caught:
                checker.check(root)
            self.assertEqual(caught.exception.code, 'QUALITY')


class QualityViewAndInstructionAuditTests(GlobalHomeCase):
    def audit(self, project=None):
        return self.run_cli(['--project', str(project or self.project), 'audit', '--instructions'])

    def codes(self, out):
        return sorted({f['code'] for f in out['findings']})

    def test_search_shows_static_quality(self):
        out = self.assert_ok(self.p('search', 'AI-sounding', '--repository', self.source.as_uri(), '--ref', self.pin))
        match = next(m for m in out['matches'] if m['addon'] == 'humanizer')
        self.assertEqual(match['quality']['humanizer']['static'], 'WARN')
        self.assertIn('BODY_TOKENS', match['quality']['humanizer']['warnings'])

    def test_clean_project_passes_without_writes(self):
        before = inventory(self.project)
        code, out = self.audit()
        self.assertEqual((code, out['result']), (0, 'INSTRUCTIONS_OK'), out)
        self.assertEqual(inventory(self.project), before)

    def test_claude_md_without_import_is_reported(self):
        write(self.project, 'CLAUDE.md', 'Read AGENTS.md first.\n')
        code, out = self.audit()
        self.assertEqual((code, self.codes(out)), (1, ['CLAUDE_SKIPS_AGENTS']))
        write(self.project, 'CLAUDE.md', '@AGENTS.md\n\n## Claude Code\n')
        self.assertEqual(self.audit()[1]['result'], 'INSTRUCTIONS_OK')

    def test_override_and_content_patterns_are_reported_with_lines(self):
        write(self.project, 'AGENTS.override.md', 'override\n')
        write(self.project, 'AGENTS.md', '# Project\n\nRun veyrix sync after edits.\nFixed in `abc1234`.\n## Model routing\n')
        code, out = self.audit()
        self.assertEqual(code, 1)
        self.assertEqual(self.codes(out), ['COMMIT_HASH', 'PI_OVERRIDE_SHADOWS', 'ROUTING', 'VEYRIX_COMMANDS'])
        lines = {f['code']: f.get('line') for f in out['findings']}
        self.assertEqual((lines['VEYRIX_COMMANDS'], lines['COMMIT_HASH'], lines['ROUTING']), (3, 4, 5))

    def test_size_and_missing_files_are_reported(self):
        write(self.project, 'AGENTS.md', 'x' * 25_000 + '\n')
        self.assertEqual(self.codes(self.audit()[1]), ['ANTIGRAVITY_SIZE_LIMIT'])
        empty = self.project.parent / 'empty-project'
        empty.mkdir()
        self.assertEqual(self.codes(self.audit(empty)[1]), ['NO_INSTRUCTIONS'])

    def test_global_instruction_audit_is_refused(self):
        self.assert_blocked(self.run_cli(['--global', 'audit', '--instructions']), 'SCOPE')


if __name__ == '__main__':
    unittest.main()

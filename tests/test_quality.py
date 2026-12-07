"""Static Skill checks and the freshness of catalog/quality.json (including recorded behavior verdicts)."""
from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from test_catalog import REPO, Error, checker, copy_repo, encoded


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

    def test_bom_does_not_hide_frontmatter_from_quality_checks(self):
        skill = make_skill(self.root, 'bom-skill')
        entry = skill / 'SKILL.md'
        entry.write_bytes(b'\xef\xbb\xbf' + entry.read_bytes())
        self.assertEqual(self.warnings(skill), [])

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
        # Curated Skills replaced by `veyrix2 library update` are checked against sources/<id>.json instead.
        self.assertEqual(out['quality']['pass'] + out['quality']['warn'], out['skills'] - out['updated'])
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


if __name__ == '__main__':
    unittest.main()

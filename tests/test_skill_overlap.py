"""Overlap guidance: integrity of the recorded conflict rules in catalog/conflicts.json."""
from __future__ import annotations

import re
import tempfile
import unittest
from pathlib import Path

from test_catalog import REPO, Error, checker, copy_repo, encoded, read_json, write


class ConflictCatalogTests(unittest.TestCase):
    def setUp(self):
        self.tempdir = tempfile.TemporaryDirectory()
        self.root = copy_repo(Path(self.tempdir.name) / 'repo')
        self.path = self.root / 'catalog/conflicts.json'

    def tearDown(self):
        self.tempdir.cleanup()

    def assert_conflict_error(self, message):
        with self.assertRaises(Error) as exc:
            checker.check(self.root)
        self.assertEqual(exc.exception.code, 'CONFLICT')
        self.assertIn(message, str(exc.exception))

    def test_real_rules_pass_and_are_counted(self):
        self.assertEqual(checker.check(REPO)['conflicts'], 7)

    def test_unknown_skill_in_rule_fails(self):
        data = read_json(self.path)
        data['conflicts'][0]['skills_b'] = ['not-a-skill']
        write(self.root, 'catalog/conflicts.json', encoded(data))
        self.assert_conflict_error('Unknown or unsorted conflict Skill')

    def test_overlapping_sides_fail(self):
        data = read_json(self.path)
        data['conflicts'][0]['skills_b'] = ['impeccable']
        write(self.root, 'catalog/conflicts.json', encoded(data))
        self.assert_conflict_error('Overlapping conflict sides')

    def test_inter_rule_matches_actual_typeui_fonts(self):
        rule = next(r for r in read_json(REPO / 'catalog/conflicts.json')['conflicts']
                    if r['id'] == 'no-ai-slop-vs-inter-defaults')
        actual = sorted(p.parent.name for p in (REPO / 'skills').glob('typeui-*/DESIGN.md')
                        if 'fontFamily: "Inter"' in p.read_text())
        self.assertEqual(sorted(n for n in rule['skills_b'] if n.startswith('typeui-')), actual)

    def test_typeui_family_table_covers_each_style_once(self):
        text = (REPO / 'docs/SKILL_OVERLAP.md').read_text()
        section = text.split('## TypeUI 스타일 계열', 1)[1].split('\n## ', 1)[0]
        table = section.split('| --- | --- |', 1)[1]
        rows = [line for line in table.splitlines() if line.startswith('| ')]
        listed = [m for row in rows for m in re.findall(r'`([a-z-]+)`', row.split('|')[2])]
        actual = sorted(p.name[len('typeui-'):] for p in (REPO / 'skills').glob('typeui-*') if p.is_dir())
        self.assertEqual(sorted(listed), actual)
        self.assertEqual(len(listed), len(set(listed)))


if __name__ == '__main__':
    unittest.main()

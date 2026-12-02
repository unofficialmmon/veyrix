"""Host-only checks: no VM, private repository, daemon or project command required."""
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path


def load(filename):
    path = Path(__file__).resolve().parents[1] / 'tools' / filename
    spec = importlib.util.spec_from_file_location(path.stem, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class MicroCopyTests(unittest.TestCase):
    def setUp(self):
        self.guest = load('micro-guest.py')
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.log = Path(self.temp.name) / 'log'

    def test_selection_is_not_a_general_copy(self):
        select = load('micro-copy.py').selected
        for path in ('.env', '.claude/settings.json', 'workspace-web/.env.test', 'modules/tmp/src/A.java', 'workspace-api/target/data', 'archive/project/src/A.java', 'workspace-web/node_modules/x.js'):
            self.assertFalse(select(path), path)
        for path in ('.env.example', '.github/workflows/foundation.yml', 'modules/calendar-hub/src/A.java', 'workspace-web/tests/test.ts', 'pom.xml'):
            self.assertTrue(select(path), path)

    def test_vitest_requires_positive_complete_count(self):
        for summary in ('Tests 0 passed (0)', 'Tests 2 passed | 1 skipped (3)', 'Tests 4 passed (5)', 'build success'):
            self.log.write_text(summary)
            with self.assertRaises(AssertionError):
                self.guest.vitest(self.log)
        self.log.write_text('Tests 123 passed (123)')
        self.assertEqual(self.guest.vitest(self.log)['passed'], 123)

    def test_clock_cannot_pass_on_exit_or_short_observation(self):
        for duration, status in ((0.1, 'ACTUAL_PASS'), (40, 'ACTUAL_FAIL')):
            self.log.write_text(json.dumps(dict(observed_seconds=duration, samples=100, status=status)))
            with self.assertRaises(AssertionError):
                self.guest.clock(self.log)

    def test_red_checks_or_missing_lane_cannot_be_labeled_green(self):
        verify = load('micro-copy.py').validate_report
        rows = {k: {'status':'ACTUAL_PASS'} for k in 'layout python-tests web-format web-test web-build clock docker-load maven surefire-shutdown'.split()}
        rows['web-ci'] = {'status':'NOT_RUN'}
        rows['python-tests']['status'] = 'ACTUAL_FAIL'
        report = dict(format='microservice-ci-v1', input='pin', status='ACTUAL_PASS', checks=rows)
        with self.assertRaisesRegex(ValueError, 'STATUS_CONFLICT'):
            verify(report, 'pin')
        del rows['clock']
        with self.assertRaisesRegex(ValueError, 'INCOMPLETE'):
            verify(report, 'pin')
        with self.assertRaisesRegex(ValueError, 'INPUT_MISMATCH'):
            verify(report, 'other')

    def test_historical_replay_refuses_changed_bytes_and_wrong_manifest(self):
        from unittest.mock import patch
        mod = load('micro-copy.py')
        home = Path(self.temp.name)
        prior = home / '.local/state/prior'
        project = prior / 'stage/project'
        item = project / '.github/workflows/foundation.yml'
        item.parent.mkdir(parents=True)
        prior.chmod(0o700)
        item.write_bytes(b'original workflow')
        data = json.dumps({'.github/workflows/foundation.yml':[mod.h(item.read_bytes()),item.stat().st_mode & 0o777]}).encode()
        (prior / 'inputs.json').write_bytes(data)
        with patch.object(Path, 'home', return_value=home), patch.object(mod, 'WORKFLOW', mod.h(item.read_bytes())):
            self.assertEqual(mod.frozen_scan(prior, mod.h(data)), data)
            with self.assertRaisesRegex(ValueError, 'MANIFEST_CHANGED'):
                mod.frozen_scan(prior, 'wrong')
            item.write_bytes(b'another workflow')
            with self.assertRaisesRegex(ValueError, 'BYTES_CHANGED'):
                mod.frozen_scan(prior, mod.h(data))

    def test_java_requires_every_module_and_real_tests(self):
        self.guest.P = Path(self.temp.name)
        for module in self.guest.MODULES:
            directory = self.guest.P / module / 'target/surefire-reports'
            directory.mkdir(parents=True)
            xml = directory / 'TEST-a.xml'
            xml.write_text('<testsuite tests="2" errors="0" failures="0" skipped="0"/>')
        self.assertEqual(len(self.guest.java(self.log)['modules']), 7)
        xml.write_text('<testsuite tests="2" errors="0" failures="0" skipped="2"/>')
        with self.assertRaises(AssertionError):
            self.guest.java(self.log)
        xml.unlink()
        with self.assertRaises(AssertionError):
            self.guest.java(self.log)


if __name__ == '__main__':
    unittest.main()

"""Filesystem finalization tests only; the publisher is a declared adapter.

No fixture in this module accepts a real source, activates a publisher pin or
replaces the independent archive, native, renderer or public-service readers.
"""
import importlib.util
import json
import os
from pathlib import Path
import stat
import tempfile
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location('mouse665_freeze_pin', Path(__file__).with_name('mouse665-freeze-macos-pin.py'))
freezer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(freezer)


class PublisherAdapter:
    def __init__(self, test):
        self.test = test
        self.staging = None
        self.calls = []
        self.fail = None
        self.during_candidate = None

    @staticmethod
    def require(value, message):
        if not value:
            raise ValueError(message)

    def configure(self, path):
        self.calls.append('configure')
        self.staging = Path(path)
        self.test.assertFalse(self.test.output.exists())
        self.test.assertEqual(self.staging.parent, self.test.output.parent)
        self.test.assertNotEqual(self.staging, self.test.output)
        self.test.assertTrue(self.staging.is_file())
        self.test.assertFalse(self.staging.is_symlink())
        if os.name == 'posix':
            self.test.assertEqual(stat.S_IMODE(self.staging.stat().st_mode), 0o600)
        value = json.loads(self.staging.read_text(encoding='utf-8'))
        self.test.assertEqual(value, self.test.pin)
        if self.fail == 'configure':
            raise ValueError('fixture configure refusal')
        return {**value, 'unexpected': True} if self.fail == 'changed' else value

    def verify_candidate(self, kind, candidate, pin):
        self.calls.append('verify_candidate')
        self.test.assertFalse(self.test.output.exists())
        self.test.assertTrue(self.staging.is_file())
        self.test.assertEqual(kind, 'macos')
        self.test.assertEqual(candidate, self.test.candidate)
        self.test.assertEqual(pin, self.test.pin)
        if self.fail == 'candidate':
            raise ValueError('fixture candidate refusal')
        if self.during_candidate:
            self.during_candidate()


class AtomicReviewPinTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix='mouse665-pin-fixture-')
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.output = self.root / 'reviews' / 'review-pin.json'
        self.candidate = self.root / 'owned-candidate'
        self.candidate.mkdir()
        self.pin = {'fixtureOnly': True, 'source': 'not-an-accepted-source',
                    'template': False, 'readiness': 'READY', 'changes': ['Локальная проверка']}
        self.publisher = PublisherAdapter(self)

    def finalize(self):
        freezer.finalize_review_pin(self.publisher, self.output, self.pin, self.candidate)

    def assert_no_staging(self):
        self.assertEqual(list(self.output.parent.glob('.' + self.output.name + '.review-*.json')), [])

    def assert_unpublished(self):
        self.assertFalse(self.output.exists())
        self.assertFalse(self.output.is_symlink())
        self.assert_no_staging()

    def test_success_atomically_finalizes_only_after_both_validators(self):
        replace = os.replace

        def promote(source, target):
            self.assertEqual(self.publisher.calls, ['configure', 'verify_candidate'])
            self.assertEqual(Path(source), self.publisher.staging)
            self.assertEqual(Path(target), self.output)
            self.assertFalse(self.output.exists())
            return replace(source, target)

        with patch.object(freezer.os, 'replace', side_effect=promote) as operation:
            self.finalize()
        self.assertEqual(operation.call_count, 1)
        self.assertEqual(self.output.read_bytes(), (json.dumps(self.pin, ensure_ascii=False, indent=2) + '\n').encode('utf-8'))
        self.assert_no_staging()

    def test_configure_failure_leaves_no_ready_output_or_staging(self):
        self.publisher.fail = 'configure'
        with self.assertRaisesRegex(ValueError, 'fixture configure refusal'):
            self.finalize()
        self.assertEqual(self.publisher.calls, ['configure'])
        self.assert_unpublished()

    def test_configured_pin_changes_are_rejected_without_promotion(self):
        self.publisher.fail = 'changed'
        with self.assertRaisesRegex(ValueError, 'Configured pin changed'):
            self.finalize()
        self.assertEqual(self.publisher.calls, ['configure'])
        self.assert_unpublished()

    def test_candidate_failure_leaves_no_ready_output_or_staging(self):
        self.publisher.fail = 'candidate'
        with self.assertRaisesRegex(ValueError, 'fixture candidate refusal'):
            self.finalize()
        self.assertEqual(self.publisher.calls, ['configure', 'verify_candidate'])
        self.assert_unpublished()

    def test_staged_bytes_changed_during_validation_cannot_be_promoted(self):
        self.publisher.during_candidate = lambda: self.publisher.staging.write_bytes(b'changed')
        with self.assertRaisesRegex(ValueError, 'Staged pin bytes changed'):
            self.finalize()
        self.assert_unpublished()

    def test_existing_output_is_preserved(self):
        self.output.parent.mkdir()
        self.output.write_bytes(b'owned existing output')
        with self.assertRaisesRegex(ValueError, 'Review output already exists'):
            self.finalize()
        self.assertEqual(self.output.read_bytes(), b'owned existing output')
        self.assertEqual(self.publisher.calls, [])
        self.assert_no_staging()

    def test_output_created_during_validation_is_preserved(self):
        self.publisher.during_candidate = lambda: self.output.write_bytes(b'owned concurrent output')
        with self.assertRaisesRegex(ValueError, 'Review output appeared during validation'):
            self.finalize()
        self.assertEqual(self.output.read_bytes(), b'owned concurrent output')
        self.assert_no_staging()

    def test_atomic_replace_failure_cleans_up_without_ready_output(self):
        with patch.object(freezer.os, 'replace', side_effect=OSError('fixture rename refusal')):
            with self.assertRaisesRegex(OSError, 'fixture rename refusal'):
                self.finalize()
        self.assert_unpublished()

    def test_fsync_failure_cleans_up_before_validation(self):
        with patch.object(freezer.os, 'fsync', side_effect=OSError('fixture write refusal')):
            with self.assertRaisesRegex(OSError, 'fixture write refusal'):
                self.finalize()
        self.assertEqual(self.publisher.calls, [])
        self.assert_unpublished()

    def test_serialization_failure_creates_no_staging_file(self):
        self.pin['unserializable'] = object()
        with self.assertRaises(TypeError):
            self.finalize()
        self.assertEqual(self.publisher.calls, [])
        self.assert_unpublished()


if __name__ == '__main__':
    unittest.main()

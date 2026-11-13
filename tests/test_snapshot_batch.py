"""Bounded Git object batching, cache identity and malformed-response checks."""
from __future__ import annotations

import hashlib
import unittest
from unittest.mock import patch

from veyrix.common import Error
from veyrix.source import Snapshot


def blob(data):
    return hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()


class ObjectCache:
    """A byte-protocol fixture, not a substitute for the real-Git CLI tests."""
    def __init__(self, files):
        self.files = {path: ('100644', blob(data)) for path, data in files.items()}
        self.objects = {blob(data): data for data in files.values()}
        self.calls = []
        self.outputs = []

    def git(self, *args, input_data=None):
        self.calls.append((args, input_data))
        if args[0] == 'ls-tree':
            return b''.join(f'{mode} blob {sha}\t{path}\0'.encode()
                            for path, (mode, sha) in self.files.items())
        hashes = input_data.decode().splitlines()
        headers = [f'{sha} blob {len(self.objects[sha])}\n'.encode() for sha in hashes]
        if args == ('cat-file', '--batch-check'):
            return b''.join(headers)
        if args == ('cat-file', '--batch'):
            result = b''.join(header + self.objects[sha] + b'\n' for sha, header in zip(hashes, headers))
            self.outputs.append(result)
            return result
        raise AssertionError(args)


class SnapshotBatchTests(unittest.TestCase):
    def make(self, files):
        cache = ObjectCache(files)
        return Snapshot(cache, '1' * 40), cache

    def test_many_files_use_bounded_batches_then_no_extra_processes(self):
        files = {f'files/{i}.bin': f'content {i}\n'.encode() for i in range(300)}
        snapshot, cache = self.make(files)
        snapshot.prefetch(files)
        self.assertEqual(len(cache.calls), 7)  # ls-tree + three size/data pairs
        for name, data in files.items():
            self.assertEqual(snapshot.read(name), data)
        self.assertEqual(len(cache.calls), 7)
        self.assertLessEqual(snapshot._blob_bytes, snapshot.MAX_CACHE_BYTES)

    def test_duplicate_blobs_binary_content_and_empty_file(self):
        binary = bytes(range(256)) + b'\nheader-looking blob 9\n\0'
        files = {'first.bin': binary, 'second.bin': binary, 'empty': b''}
        snapshot, cache = self.make(files)
        snapshot.prefetch(files)
        self.assertEqual(len(snapshot._blobs), 2)
        for name, expected in files.items():
            self.assertEqual(snapshot.read(name), expected)
        request = cache.calls[-1][1].splitlines()
        self.assertEqual(len(request), 2)

    def test_cached_blob_does_not_bypass_path_mode_or_kind_checks(self):
        snapshot, _ = self.make({'good': b'body'})
        snapshot.read('good')
        sha = blob(b'body')
        for mode, kind in [('100755', 'blob'), ('120000', 'blob'), ('160000', 'commit')]:
            snapshot.files['bad'] = (mode, kind, sha)
            with self.subTest(mode=mode), self.assertRaises(Error) as caught:
                snapshot.read('bad')
            self.assertEqual(caught.exception.code, 'SOURCE_TYPE')

    def test_unsafe_missing_and_bad_object_identity(self):
        snapshot, _ = self.make({'good': b'body'})
        for name, code in [('../good', 'UNSAFE_PATH'), ('absent', 'SOURCE_MISSING')]:
            with self.subTest(name=name), self.assertRaises(Error) as caught:
                snapshot.read(name)
            self.assertEqual(caught.exception.code, code)
        snapshot.files['invalid'] = ('100644', 'blob', 'not-a-sha')
        with self.assertRaises(Error) as caught:
            snapshot.read('invalid')
        self.assertEqual(caught.exception.code, 'SOURCE')

    def test_size_checked_before_content_request(self):
        snapshot, cache = self.make({'large': b'12345'})
        snapshot.MAX_FILE_BYTES = 4
        with self.assertRaises(Error) as caught:
            snapshot.read('large')
        self.assertEqual(caught.exception.code, 'SIZE_LIMIT')
        self.assertFalse(cache.outputs)

    def test_lfs_pointer_is_not_cached(self):
        snapshot, _ = self.make({'pointer': b'version https://git-lfs.github.com/spec/v1\n'})
        with self.assertRaises(Error) as caught:
            snapshot.read('pointer')
        self.assertEqual(caught.exception.code, 'LFS')
        self.assertEqual(snapshot._blobs, {})

    def test_content_hash_mismatch_is_rejected(self):
        snapshot, cache = self.make({'file': b'good'})
        cache.objects[blob(b'good')] = b'evil'
        with self.assertRaises(Error) as caught:
            snapshot.read('file')
        self.assertEqual(caught.exception.code, 'HASH')
        self.assertEqual(snapshot._blobs, {})

    def test_output_batch_size_and_lru_eviction(self):
        files = {f'f{i}': bytes([i]) * 8 for i in range(10)}
        snapshot, cache = self.make(files)
        snapshot.MAX_BATCH_BYTES = 100
        snapshot.MAX_CACHE_BYTES = 24
        snapshot.prefetch(files)
        self.assertEqual(snapshot._blob_bytes, 24)
        self.assertEqual(len(snapshot._blobs), 3)
        self.assertTrue(all(len(data) <= 100 for data in cache.outputs))
        for name, expected in files.items():
            self.assertEqual(snapshot.read(name), expected)
            self.assertLessEqual(snapshot._blob_bytes, 24)

    def test_malformed_batch_metadata_and_content_fail_closed(self):
        for mode in ('missing-size', 'wrong-sha', 'wrong-type', 'bad-size',
                     'wrong-header', 'truncated', 'trailing'):
            with self.subTest(mode=mode):
                snapshot, cache = self.make({'file': b'good'})
                original = cache.git
                def corrupt(*args, input_data=None):
                    result = original(*args, input_data=input_data)
                    if args == ('cat-file', '--batch-check'):
                        if mode == 'missing-size': return b''
                        if mode == 'wrong-sha': return b'0' * 40 + result[40:]
                        if mode == 'wrong-type': return result.replace(b' blob ', b' tree ')
                        if mode == 'bad-size': return result.replace(b' 4\n', b' -1\n')
                    if args == ('cat-file', '--batch'):
                        if mode == 'wrong-header': return b'0' * 40 + result[40:]
                        if mode == 'truncated': return result[:-1]
                        if mode == 'trailing': return result + b'extra'
                    return result
                with patch.object(cache, 'git', side_effect=corrupt), self.assertRaises(Error) as caught:
                    snapshot.read('file')
                self.assertEqual(caught.exception.code, 'SOURCE')

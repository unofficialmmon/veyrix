#!/usr/bin/env python3
"""Offline, single UTF-8 file candidate review. Never opens a path supplied by a host or modifies a task."""
import hashlib
import json
import os
import re
import stat
import sys

MAX_BYTES = 64 * 1024
FORMAT = 'vh-file-candidate-v1'


def require(ok, code):
    if not ok:
        raise ValueError(code)


def private_input(fd, limit):
    st = os.fstat(fd)
    require(stat.S_ISREG(st.st_mode) and st.st_uid == os.getuid() and st.st_nlink == 1
            and not st.st_mode & 0o077, 'PRIVATE_REGULAR_FILE_REQUIRED')
    require(0 < st.st_size <= limit, 'INVALID_FILE_SIZE')
    data = bytearray()
    while len(data) <= st.st_size:
        chunk = os.pread(fd, st.st_size + 1 - len(data), len(data))
        if not chunk:
            break
        data.extend(chunk)
    after = os.fstat(fd)
    require(len(data) == st.st_size and (after.st_mtime_ns, after.st_ctime_ns, after.st_size) ==
            (st.st_mtime_ns, st.st_ctime_ns, st.st_size), 'INPUT_CHANGED')
    return bytes(data)


def sha(data): return 'sha256:' + hashlib.sha256(data).hexdigest()


def pin(value):
    require(isinstance(value, str) and re.fullmatch(r'sha256:[0-9a-f]{64}', value), 'INVALID_DIGEST')
    return value


def label(value):
    require(isinstance(value, str) and len(value) <= 256 and
            re.fullmatch(r'[A-Za-z0-9_-][A-Za-z0-9_.-]*(/[A-Za-z0-9_-][A-Za-z0-9_.-]*)*', value), 'INVALID_LABEL')
    return value  # Display only. Must never be resolved as a filesystem path.


def text_file(fd):
    data = private_input(fd, MAX_BYTES)
    try: data.decode('utf-8')
    except UnicodeDecodeError: raise ValueError('INVALID_TEXT') from None
    require(b'\0' not in data, 'INVALID_TEXT')
    return data


def wire(obj): return (json.dumps(obj, ensure_ascii=True, sort_keys=True, separators=(',', ':')) + '\n').encode('ascii')


def run(args):
    require(len(args) == 7 and args[0] in ('capture', 'inspect') and args[1::2] ==
            ['--contract', '--file', '--base' if args[0] == 'capture' else '--expect'], 'INVALID_ARGUMENTS')
    contract, path, expected = pin(args[2]), label(args[4]), pin(args[6])
    if args[0] == 'capture':
        # All identity and scope arguments are supplied by the operator, not by the candidate process.
        data = text_file(0); base = expected
    else:
        raw = private_input(0, 2048)
        require(sha(raw) == expected, 'CANDIDATE_RECEIPT_PIN_MISMATCH')
        try: receipt = json.loads(raw)
        except (ValueError, UnicodeError, RecursionError): raise ValueError('INVALID_RECEIPT') from None
        require(type(receipt) is dict and set(receipt) == {'format', 'contractDigest', 'file', 'baseDigest', 'candidateDigest'}
                and raw == wire(receipt) and receipt['format'] == FORMAT, 'INVALID_RECEIPT')
        require(receipt['contractDigest'] == contract and receipt['file'] == path, 'CANDIDATE_BINDING_MISMATCH')
        base = pin(receipt['baseDigest']); target = pin(receipt['candidateDigest'])
        require(sha(text_file(3)) == base, 'BASE_CHANGED_OR_ALREADY_APPLIED')
        data = text_file(4)
        require(sha(data) == target, 'CANDIDATE_CHANGED')
    target = sha(data)
    require(target != base, 'UNCHANGED_CANDIDATE')
    metadata = dict(format=FORMAT, contractDigest=contract, file=path, baseDigest=base, candidateDigest=target)
    if args[0] == 'capture':
        raw = wire(metadata);sys.stdout.buffer.write(raw);print(sha(raw), file=sys.stderr)
    else:
        print(json.dumps(dict(method='compared-supplied-file-copies', receiptPin=expected, candidate=metadata,
                              origin='NOT_AUTHENTICATED', executionAuthority='NONE', gates='NOT_RUN', completion='UNAVAILABLE')))


if __name__ == '__main__':
    try: run(sys.argv[1:])
    except (ValueError, OSError, RecursionError) as error:
        msg = str(error)
        print(json.dumps({'error':msg if re.fullmatch(r'[A-Z_]{1,64}',msg) else 'INVALID_CANDIDATE_INPUT'}), file=sys.stderr)
        sys.exit(2)

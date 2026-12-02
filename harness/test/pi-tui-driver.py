"""Test-owned PTY bridge for the real Harness -> execve -> Pi TUI path."""
import errno
import json
import os
import pty
import select
import signal
import struct
import subprocess
import sys
import termios
import time
import fcntl

master, slave = pty.openpty()
fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack('HHHH', 32, 120, 0, 0))
child = subprocess.Popen(sys.argv[1:], stdin=slave, stdout=slave, stderr=slave, start_new_session=True)
os.close(slave)
def stop(_signal, _frame):
    raise SystemExit(128 + _signal)


signal.signal(signal.SIGTERM, stop)
stdin_open = True
started = time.monotonic()
try:
    while True:
        ready, _, _ = select.select([master] + ([sys.stdin] if stdin_open else []), [], [], 0.05)
        if sys.stdin in ready:
            line = sys.stdin.readline()
            if line:
                os.write(master, json.loads(line)['input'].encode())
            else:
                stdin_open = False
        if master in ready:
            try:
                data = os.read(master, 65536)
            except OSError as error:
                if error.errno != errno.EIO:
                    raise
                data = b''
            if not data:
                break
            print(json.dumps({'type': 'terminal_output', 'text': data.decode('utf-8', 'replace')}), flush=True)
        if child.poll() is not None and not ready:
            break
        if time.monotonic() - started > 70:
            raise TimeoutError('test-owned Pi TUI exceeded fixture observation window')
    code = child.wait(timeout=5)
    print(json.dumps({'type': 'terminal_exit', 'code': code}), flush=True)
finally:
    if child.poll() is None:
        child.terminate()
        try:
            child.wait(timeout=5)
        except subprocess.TimeoutExpired:
            child.kill()
            child.wait()
    os.close(master)

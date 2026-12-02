"""Test-only PTY driver. JSONL stdin controls; JSONL stdout events. No shell."""
import codecs
import errno
import fcntl
import json
import os
import pty
import select
import signal
import subprocess
import sys
import termios
import time

master, slave = pty.openpty()

def setup():
    os.setsid()
    fcntl.ioctl(0, termios.TIOCSCTTY, 0)

def emit(value):
    print(json.dumps(value, ensure_ascii=True), flush=True)

args = sys.argv[1:]
mode = args.pop(0) if args[0].startswith('--redirect-') else None
proc = subprocess.Popen(args, stdin=subprocess.PIPE if mode == '--redirect-input' else slave,
                        stdout=subprocess.PIPE if mode == '--redirect-output' else slave,
                        stderr=slave, preexec_fn=setup if mode != '--redirect-input' else os.setsid)
os.close(slave)
output_pipe = proc.stdout
if mode == '--redirect-input':
    proc.stdin.write(b'y\n')
    proc.stdin.close()
decoder = codecs.getincrementaldecoder('utf8')(errors='replace')
deadline = time.monotonic() + 25
open_master = True
try:
    while True:
        if time.monotonic() > deadline:
            raise TimeoutError('PTY fixture exceeded 25 seconds')
        readers = [sys.stdin] + ([master] if open_master else []) + ([output_pipe] if output_pipe else [])
        ready, _, _ = select.select(readers, [], [], 0.05)
        if open_master and master in ready:
            try:
                data = os.read(master, 65536)
            except OSError as error:
                if error.errno != errno.EIO:
                    raise
                data = b''
            if data:
                emit({'type': 'output', 'text': decoder.decode(data)})
            else:
                open_master = False
        if output_pipe and output_pipe in ready:
            data = os.read(output_pipe.fileno(), 65536)
            if data:
                emit({'type': 'output', 'text': decoder.decode(data)})
            else:
                output_pipe.close()
                output_pipe = None
        if sys.stdin in ready:
            line = sys.stdin.readline()
            if not line:
                break
            message = json.loads(line)
            if 'input' in message:
                os.write(master, message['input'].encode())
            if 'signal' in message:
                proc.send_signal(getattr(signal, message['signal']))
        if proc.poll() is not None and not open_master and not output_pipe:
            emit({'type': 'exit', 'code': proc.returncode})
            break
finally:
    if proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()
    os.close(master)

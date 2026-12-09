"""Exercise operator typing after the prompt on a real terminal, not prefilled stdin. POSIX only."""
import json
import os
from pathlib import Path
import pty
import select
import subprocess
import sys
import tempfile
import time

if not __debug__ or not sys.argv[1:]: raise RuntimeError('expected a logger command, with assertions enabled')
cmd = sys.argv[1:]
with tempfile.TemporaryDirectory(prefix='vx-log-tty-') as temp:
    root = Path(temp); project = root/'project'; home = root/'home'
    project.mkdir(mode=0o700); home.mkdir(mode=0o700)
    ctx = dict(cwd=project, env={'HOME':str(home),'PATH':os.environ['PATH'],'LANG':'C','TERM':'xterm'})
    sid = subprocess.check_output([*cmd,'begin','pi'], **ctx, text=True, timeout=10).strip()
    subprocess.run([*cmd,'end',sid,'0'], **ctx, check=True, timeout=10)
    master, slave = pty.openpty()
    try:
        with subprocess.Popen([*cmd,'feedback',sid,'useful','--note'], stdin=slave, stdout=subprocess.PIPE, stderr=subprocess.PIPE, **ctx) as proc:
            try:
                prompt=b''; deadline=time.monotonic()+10
                while b': ' not in prompt:
                    assert select.select([proc.stderr],[],[],max(0,deadline-time.monotonic()))[0], 'no prompt'
                    chunk=os.read(proc.stderr.fileno(),1024); assert chunk, 'terminated before prompt'; prompt+=chunk
                assert '개선 메모'.encode() in prompt, prompt
                try: code=proc.wait(timeout=0.3)
                except subprocess.TimeoutExpired: pass # still waiting, no keystrokes supplied yet
                else: raise AssertionError(('exited before operator typed',code,prompt+proc.stderr.read()))
                os.write(master,'빈 입력부터 검사\n'.encode()); out,err=proc.communicate(timeout=10)
                assert proc.returncode==0 and sid.encode() in out, (proc.returncode,err)
            finally:
                if proc.poll() is None: proc.kill(); proc.wait(timeout=5)
    finally:
        os.close(slave); os.close(master)
    h=json.loads(subprocess.check_output([*cmd,'history','--json'],**ctx,timeout=10)); row,=h['rows']
    assert row['id']==sid and row['exitCode']==0 and row['finding']=='useful' and row['note']=='빈 입력부터 검사'
    assert h['verification']=='NOT_RUN' and not any(project.iterdir())
print('PTY delayed UTF-8 note: stored for original session; Gate NOT_RUN')

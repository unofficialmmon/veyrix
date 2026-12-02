"""Run the existing read-only Veyrix installation against a tiny local Git fixture.
All writes/commit/cache/deployment targets are children of the supplied test root.
"""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

root, project, target = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
assert root.name.startswith('vh-test-') and root.parent == Path(os.environ.get('TMPDIR', '/tmp')) and project == root / 'workspace'
source = root / 'veyrix-source'
source.mkdir()
home = root / 'veyrix-home'
home.mkdir(mode=0o700)
os.environ.update(HOME=str(home), XDG_CONFIG_HOME=str(home / '.config'), GIT_CONFIG_NOSYSTEM='1', GIT_CONFIG_GLOBAL='/dev/null', PYTHONDONTWRITEBYTECODE='1')

def write(rel, data):
    p = source / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(data)


def encoded(value):
    return json.dumps(value, sort_keys=True, indent=2) + '\n'


def git(*args):
    return subprocess.check_output(['/usr/bin/git', '-C', str(source), '-c', 'core.hooksPath=/dev/null', *args], stderr=subprocess.DEVNULL).decode().strip()

body = '---\nname: demo\ndescription: Synthetic local fixture only\n---\nNo execution.\n'
write('skills/demo/SKILL.md', body)
write('catalog/skills.json', encoded({'schema': 1, 'skills': {'demo': {'path': 'skills/demo', 'files': {'SKILL.md': hashlib.sha256(body.encode()).hexdigest()}, 'status': 'available', 'limitations': []}}}))
write('profiles/fixture.json', encoded({'schema': 1, 'roles': {'fixer': ['demo']}}))
for folder in ['commands', 'pi-prompts']:
    for cmd in ['setup', 'sync', 'audit']:
        write(f'{folder}/veyrix-{cmd}.md', 'Synthetic wrapper; not invoked.\n')
git('init', '-q', '--object-format=sha1', '--template=')
git('config', 'user.name', 'Fixture')
git('config', 'user.email', 'fixture@localhost')
git('add', '--', '.')
git('commit', '-qm', 'synthetic fixture')
pin = git('rev-parse', 'HEAD')
# The sibling repository is imported, not modified or installed. Fail rather
# than silently using another installed Veyrix if the selected source is absent.
expected_cli = Path(os.environ['PYTHONPATH']) / 'veyrix/cli.py'
assert expected_cli.is_file()
from veyrix import cli as selected_cli
assert Path(selected_cli.__file__).resolve() == expected_cli.resolve()
main = selected_cli.main
args = ['--project', str(project), '--cache-dir', str(root / 'veyrix-cache'), '--allow-local-source', 'init', '--profile', 'fixture', '--repository', source.as_uri(), '--ref', pin, '--target', target]
if target == 'skills-only':
    for host in ['pi', 'opencode-omo', 'claude-code', 'zcode', 'antigravity']:
        args += ['--host', host]
raise SystemExit(main(args))

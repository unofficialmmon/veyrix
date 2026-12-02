# Captured v1 ownership metadata

These are synthetic, byte-for-byte producer outputs, not project data. Captured
using `test/veyrix-fixture.py` with Python Veyrix at
`9402904a6b5f4b50be712c0cd63d093c22f22f02`. No producer is needed during CI.
The reader needs only the manifest (presence), lock and receipt. Tests require
the expected schema and reject even a whitespace change to the bound lock.

To reproduce **each** of `pi`, `opencode-omo`, `skills-only`, use a fresh
disposable Linux filesystem with Python 3, PyYAML, Git and no user Git config.
Export the pinned commit's `src/veyrix` under a temporary `src/` and set
`PYTHONPATH` to that `src`. Start with an empty `/tmp`, then:

```sh
export TMPDIR=/tmp GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_DATE=2000-01-01T00:00:00Z GIT_COMMITTER_DATE=2000-01-01T00:00:00Z
r=/tmp/vh-test-capture
mkdir -p "$r/workspace" && git -C "$r/workspace" init -q --template=
python3 test/veyrix-fixture.py "$r" "$r/workspace" "$target"  # exit 0, UPDATED
for file in veyrix.yml veyrix.lock.json .agents/veyrix/managed.json; do
  cmp "$r/workspace/$file" "test/fixtures/veyrix-v1/$target/$file" || exit 1
done
```

The fixed path and date keep the local source URI, commit and receipt digest reproducible.

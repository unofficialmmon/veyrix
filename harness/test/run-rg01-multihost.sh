#!/bin/bash
# Fixed offline conformance cases; selector is not a task, project, host path or model.
set -euo pipefail
[[ $# -le 1 && $(id -u) != 0 ]] || exit 2
producer=${1-opencode}; case "$producer" in opencode|claude|codex|codex-regression|claude-interrupted|codex-interrupted);; *) echo 'Unknown RG-01 fixture case'  >&2; exit 2;; esac
umask 077
repo=$(cd "$(dirname "$0")/.." && pwd -P)
nodebin=/home/lunardev/.nvm/versions/node/v24.15.0/bin
path=$nodebin:/usr/sbin:/usr/bin:/bin
pi=$nodebin/../lib/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js
cd "$repo"
release=evidence/holdout-bind-nKwuKvOU/veyrix-harness-0.1.0.tgz
public=evidence/room-gaps-zxZPMZnL/RG-01-public.tar
check(){ printf '%s  %s\n' "$1" "$2" | sha256sum -c --quiet; }
if [[ $producer == opencode ]]; then
  check ba631b829520ee3b5bbc53471824f31def5c31629ebc8ddf6bb40032f8620907 "$release"
else
  release=evidence/host-link-7JC7i7Lq/veyrix-harness-0.1.0.tgz
  check 77f7c3428932fbf83b9ddb83609ab26b79d2e9387ba0452645cda6c7428914d0 "$release"
fi
check 5ef9163e4540805ee7653b57dc0f112a71f1f4e40044ca2904fda53c7d65914c "$public"
check e79626f2dd6f94aa45d30f3fa63cd84319a6eefcd150b353cfaf274366926774 "$pi"
if [[ $producer == opencode ]]; then check a233de331f4438336e604d8e006fdab18e5911c4ece16de8e502eb61394c3586 /home/lunardev/.opencode/bin/opencode; fi
check 3f5a9125d0b14676a2fd1f000d8aa75c478544062e1c313fe80b129cfa43e82e studies/room-gaps/operator/harness-config.local.json
check 384d87a9b478a87d93b3f7602dc3aea788dc557838378507541e45db1433f43e studies/room-gaps/operator/grid.test.mjs
R=$(mktemp -d /tmp/vh-rg01-multihost-XXXXXXXX); echo "Disposable rehearsal (preserved on success or failure): $R"
mkdir "$R"/{home,tmp,logs,agent,release,state,drivers,copy-run,receiver,examiner}
tar -xf "$release" -C "$R/release"; tar -xf "$public" -C "$R"; cp "$public" "$R/public.tar"
mkdir "$R/release/package/node_modules"; cp -R node_modules/{ajv,fast-deep-equal,fast-uri,json-schema-traverse,require-from-string} "$R/release/package/node_modules/"
cp test/{opencode-review-jail.sh,opencode-copy.integration.py,rg01-candidate-receive.integration.py,pty-driver.py,pi-tui-driver.py} tools/file-candidate.py "$R/drivers/"
cp studies/room-gaps/operator/harness-config.local.json "$R/"
if [[ $producer != opencode ]]; then
  host=${producer%%-*}; bin=$(realpath "/home/lunardev/.local/bin/$host"); mkdir -p "$R/host/bin"; cp "$bin" "$R/host/bin/$host"
  if [[ $host == codex ]]; then mkdir "$R/host/codex-resources"; cp "$(dirname "$bin")/../codex-resources/bwrap" "$R/host/codex-resources/"; fi
  cp test/{rg01-editor-root.sh,rg01-editor-copy.integration.py} "$R/drivers/"; cp "$R/release/package/tools/file-candidate.py" "$R/drivers/"
fi
printf '%s\n' "$producer" > "$R/producer"
# Do not copy the examiner into the stage before the edit session has ended.
env -i PATH="$path" R="$R" unshare --user --map-root-user --mount --net --pid --mount-proc --fork /bin/bash -s <<'INSIDE'
set -euo pipefail; umask 077
mount --make-rprivate /; mount --bind /home/lunardev /home/lunardev; mount -o remount,bind,ro /home/lunardev
for p in /home/lunardev/{development,.pi,.config}; do mount -t tmpfs -o mode=700,nosuid,nodev tmpfs "$p"; done
cd /; mount --bind "$R" /mnt; mount -t tmpfs -o mode=1777,nosuid,nodev tmpfs /tmp
mkdir -m700 "$R"; mount --bind /mnt "$R"; umount /mnt; ip link set lo up
export HOME="$R/home" TMPDIR="$R/tmp" XDG_CONFIG_HOME="$R/home/config" XDG_STATE_HOME="$R/home/state" XDG_CACHE_HOME="$R/home/cache" GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null PI_OFFLINE=1 TERM=xterm-256color PYTHONDONTWRITEBYTECODE=1
[[ $(node --version) == v24.15.0 ]]; d=(/home/lunardev/bin/docker --host unix:///run/user/1000/docker.sock)
[[ $("${d[@]}" info --format '{{.ID}}') == 0efdea95-2506-4231-bb39-af9ede79d0ac ]]
image=sha256:4e6b70dd6cbfc88c8157ba19aa3d9f9cce6ba4703576d55459e45efcbc9c5f5d; [[ $("${d[@]}" image inspect --format '{{.Id}}' "$image") == "$image" ]]
cd "$R/workspace"; mkdir -m700 .veyrix-harness; cp "$R/harness-config.local.json" .veyrix-harness/config.json
git -c core.hooksPath=/dev/null init -q --object-format=sha1 --template=; git -c core.hooksPath=/dev/null add -- TASK.md src/free-slots.mjs test/free-slots.test.mjs
file=src/free-slots.mjs; base=sha256:$(sha256sum "$file" | cut -d' ' -f1)
[[ $base == sha256:4744224812babe82a482070e5a8f3794ee83e9ab8ceb4d5302e64c173aac8263 ]]; vh="$R/release/package/dist/src/cli.js"
node "$vh" task create --workspace "$PWD" --state-dir "$R/state" --id rg-01 --goal 'Inspect one RG-01 candidate and revalidate the merged source' --coding-scope "$file" --gates public-slots --trust-profile local-operator-v1 --max-mutations 1 --max-attempts 2 --max-verification-ms 60000 --attempt-window-ms 30000 --run-binding task-gate-run-v1 --acceptance-json '{"profile":"test-gate-claims-v1","criteria":[{"id":"availability","claim":"Check room availability on the merged input","gateIds":["public-slots"]}]}' --json > "$R/logs/draft.json"
c=$(python3 -c 'import json,sys;print(json.load(sys.stdin)["contractDigest"])' < "$R/logs/draft.json"); cd "$R"
read -r PRODUCER < producer; export PRODUCER
if [[ $PRODUCER == opencode ]]; then
  python3 -I -B drivers/opencode-copy.integration.py /home/lunardev/.opencode/bin/opencode public.tar copy-run </dev/null > logs/copy.json
else
  python3 -I -B drivers/rg01-editor-copy.integration.py "$PRODUCER" "host/bin/${PRODUCER%%-*}" public.tar copy-run </dev/null > logs/copy.json
fi
if [[ $PRODUCER == *-interrupted ]]; then
  [[ ! -e copy-run/candidate.mjs && $(sha256sum "workspace/$file" | cut -d' ' -f1) == "${base#sha256:}" && ! -e receiver/receipt.json ]]
  node "$vh" task status --workspace "$R/workspace" --id rg-01 --state-dir "$R/state" --json > logs/interrupted.json
  python3 -c 'import json; s=json.load(open("logs/interrupted.json")); assert s["phase"]=="DRAFT" and not s["approved"] and not s["operationPending"] and s["attemptsUsed"]==s["coding"]["mutationsUsed"]==0'
  exit 0
fi
cd receiver; install -m600 "$R/workspace/$file" current.mjs; install -m600 "$R/copy-run/candidate.mjs" candidate.mjs; tool=(python3 -I -B "$R/drivers/file-candidate.py")
"${tool[@]}" capture --contract "$c" --file "$file" --base "$base" < candidate.mjs > receipt.json 2> receipt.pin
read -r pin < receipt.pin
# Drift must not trigger a new base pin or an attempt on the parent.
printf 'changed base\n' > changed.mjs; rc=0
"${tool[@]}" inspect --contract "$c" --file "$file" --expect "$pin" < receipt.json 3<changed.mjs 4<candidate.mjs > conflict.out 2> conflict.json || rc=$?
[[ $rc == 2 && ! -s conflict.out ]]; python3 -c 'import json;assert json.load(open("conflict.json"))=={"error":"BASE_CHANGED_OR_ALREADY_APPLIED"}'
"${tool[@]}" inspect --contract "$c" --file "$file" --expect "$pin" < receipt.json 3<current.mjs 4<candidate.mjs > inspection.json
cd "$R"; python3 -I -B drivers/rg01-candidate-receive.integration.py </dev/null
INSIDE
if [[ $producer == *-interrupted ]]; then
  test -s "$R/logs/interrupted.json" && test ! -e "$R/copy-run/candidate.mjs" || exit 2
  echo "Interrupted after native edit; candidate not published, parent unchanged. $R/logs"; exit 0
fi
mkdir -p "$R/examiner/workspace/src" "$R/examiner/operator"; cp "$R/workspace/src/free-slots.mjs" "$R/examiner/workspace/src/"; cp studies/room-gaps/operator/grid.test.mjs "$R/examiner/operator/"
env -i PATH="$path" R="$R" PRODUCER="$producer" unshare --user --map-root-user --mount --net --pid --mount-proc --fork /bin/bash -s > "$R/logs/grid.tap" <<'CHECK'
set -euo pipefail; mount --make-rprivate /; cd /; mount --bind "$R/examiner" /mnt; mount -o remount,bind,ro /mnt
mount --bind /home/lunardev /home/lunardev; mount -o remount,bind,ro /home/lunardev
for p in /tmp /home/lunardev/{development,.pi,.config} /run/user/1000; do mount -t tmpfs -o mode=700,nosuid,nodev tmpfs "$p"; done
export HOME=/tmp/home TMPDIR=/tmp; mkdir "$HOME"; cd /mnt
digest=fd9454cbfd0cf0f4adf4fade55751ac767a1f99da08516a7658c1acc9a495e25; [[ $PRODUCER != codex-regression ]] || digest=e322cdc3bec6c04666493568c28d021e76ab721f06cc09287843d22b2b7dfd5b
printf '%s  %s\n' "$digest" workspace/src/free-slots.mjs 384d87a9b478a87d93b3f7602dc3aea788dc557838378507541e45db1433f43e operator/grid.test.mjs | sha256sum -c --quiet
code=0; node --test --test-reporter=tap operator/grid.test.mjs || code=$?
if [[ $PRODUCER == codex-regression ]]; then [[ $code == 1 ]]; else [[ $code == 0 ]]; fi
CHECK
test -s "$R/logs/workflow.json"
if [[ $producer == codex-regression ]]; then
  grep -q '^not ok 1 - minute occupancy' "$R/logs/grid.tap"; grep -q '134 of 2315 valid inputs disagreed' "$R/logs/grid.tap"; echo "Negative control: candidate Gate ACTUAL_FAIL; grid failed; handoff INCOMPLETE. $R/logs"
else
  grep -q '^ok 1 - minute occupancy' "$R/logs/grid.tap"; echo "ACTUAL_PASS (fixture only): $producer scratch edit -> inspected candidate -> Pi TUI edit -> merged Gate and grid. $R/logs"
fi

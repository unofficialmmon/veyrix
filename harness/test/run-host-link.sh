#!/bin/bash
# Pinned local CLI integration; no model accounts or original task/project settings.
set -euo pipefail; umask 077
[[ $# == 0 && $(id -u) != 0 ]] || exit 2
cd "$(dirname "$0")/.."
R=$(mktemp -d /tmp/vh-host-link-XXXXXXXX); echo "Disposable host-link probe: $R"
mkdir -p "$R"/{bin,home,logs,link/{tools,node_modules},project/{.veyrix-harness,test}}
for t in node claude codex opencode; do cp -L "$(command -v "$t")" "$R/bin/$t"; done
P=$(dirname "$(realpath "$(command -v pi)")")/../..; cp -R "$P" "$R/pi-pkg"
(cd "$R"; printf '%s  %s\n' cbb5466c580f0d0dbff671571eba215867736d43af8e7b894446fd4393aac5b4 bin/claude ad83b94c093f0cdd8176a6bc8005a461bdf23a759863e157d40f562b8a9d664d bin/codex a233de331f4438336e604d8e006fdab18e5911c4ece16de8e502eb61394c3586 bin/opencode e79626f2dd6f94aa45d30f3fa63cd84319a6eefcd150b353cfaf274366926774 pi-pkg/dist/bundle/cli.js | sha256sum -c --quiet)
cp -R dist package.json "$R/link/"; cp -R node_modules/{ajv,fast-deep-equal,fast-uri,json-schema-traverse,require-from-string} "$R/link/node_modules/"
cp tools/host-link.mjs "$R/link/tools"; cp test/host-link-{clients,protocol}.integration.py "$R/"; cp examples/verifier-config.json "$R/project/.veyrix-harness/config.json"; touch "$R/project/test/unit.test.mjs"
env -i R="$R" PATH="$R/bin:/usr/sbin:/usr/bin:/bin" unshare -Urmpnf --mount-proc bash -s <<'NS'
set -euo pipefail; umask 077; cd /; mount --make-rprivate /; mount --bind "$R" /mnt; mount -t tmpfs -o mode=1777,nosuid,nodev tmpfs /tmp; mkdir -m700 "$R"; mount --bind /mnt "$R"; umount /mnt
for d in /home /root /run; do mount -t tmpfs -o mode=700,nosuid,nodev tmpfs "$d"; done; ip link set lo up; cd "$R"
export HOME="$R/home" TMPDIR=/tmp CODEX_HOME="$R/home/codex" CLAUDE_CONFIG_DIR="$R/home/claude" PI_OFFLINE=1
[[ $(node --version) == v24.15.0 ]]; mkdir "$CODEX_HOME"; vh="$R/link/dist/src/cli.js"; tool="$R/link/tools/host-link.mjs"
node "$vh" task create --workspace "$R/project" --state-dir "$R/state" --id link-test --goal 'Withheld free text' --gates node-unit --json > draft.json
pin=$(python3 -c 'import json;print(json.load(open("draft.json"))["contractDigest"])'); node "$tool" room "$R/room" "$R/project" "$R/state" link-test "$pin"; cd room
snapshot(){ find "$R/state" "$R/project" -type f -print0 | sort -z | xargs -0 sha256sum; }; snapshot > "$R/logs/before"
# Test declined vs selected project trust only in a new disposable host home.
node "$R/pi-pkg/dist/bundle/cli.js" mcp list --json > "$R/logs/pi-untrusted.json"; mkdir -p "$HOME/.pi/agent"; printf '{"%s":true}\n' "$PWD" > "$HOME/.pi/agent/trust.json"; node "$R/pi-pkg/dist/bundle/cli.js" mcp list --json > "$R/logs/pi.json"
python3 -c 'import json,sys; rd=lambda n:json.load(open(sys.argv[1]+"/logs/"+n+".json")); assert rd("pi-untrusted")["servers"]==[]; s,=rd("pi")["servers"];assert s["state"]=="connected" and s["scope"]=="project" and s["tools"]==["vh_task_status"]' "$R"
printf '[projects."%s"]\ntrust_level = "trusted"\n' "$PWD" > "$CODEX_HOME/config.toml"
claude mcp list </dev/null > "$R/logs/claude-pending"; grep -q 'veyrix_harness:.*Pending approval' "$R/logs/claude-pending"
python3 -I -B "$R/host-link-clients.integration.py" codex claude opencode </dev/null | tee "$R/logs/clients.txt"; snapshot > "$R/logs/after"; cmp "$R/logs/before" "$R/logs/after"
python3 -I -B "$R/host-link-protocol.integration.py" | tee "$R/logs/protocol.txt"
NS
grep -q '^Protocol: ' "$R/logs/protocol.txt"; echo 'ACTUAL_PASS: host probes and protocol refusals completed.'

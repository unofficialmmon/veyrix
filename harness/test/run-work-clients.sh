#!/bin/bash
# Offline fixed RG-01 test; this scaffolding is not the production launcher.
set -euo pipefail; umask 077
mode=work; if [[ ${1:-} == --auto-new-pi && $# == 1 ]]; then mode=new-pi; set -- pi; fi; if [[ ${1:-} == --auto ]]; then mode=auto; shift; fi
[[ $(id -u) != 0 && $# -le 1 ]] || exit 2
cases=(claude codex opencode pi); if [[ $# == 1 ]]; then case $1 in claude|codex|opencode|pi) cases=("$1");; *) exit 2;; esac; fi
cd "$(dirname "$0")/.."; d=$(mktemp -d /tmp/vh-work-live-XXXXXXXX); mkdir "$d"/{home,tmp}; echo "Disposable work clients: $d" >&2
# Copy only the pinned Codex executable and its bundled sandbox, not ~/.codex settings/auth.
real=$(realpath /home/lunardev/.local/bin/codex); mkdir -p "$d/host/bin" "$d/host/codex-resources"; cp "$real" "$d/host/bin/codex"; cp "$(dirname "$real")/../codex-resources/bwrap" "$d/host/codex-resources/"
env -i HOME="$d/home" TMPDIR="$d/tmp" PATH="$(dirname "$(command -v node)"):/usr/sbin:/usr/bin:/bin" GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 VH_LIVE="$d" VH_CLIENT_MODE="$mode" VH_CLAUDE_BINARY="$(realpath /home/lunardev/.local/bin/claude)" VH_CODEX_BINARY="$d/host/bin/codex" VH_OPENCODE_BINARY=/home/lunardev/.opencode/bin/opencode unshare -Urmpnf --mount-proc bash -ecu '
mount --make-rprivate /; mount --bind /home/lunardev /home/lunardev; mount -o remount,bind,ro /home/lunardev; for p in /home/lunardev/{.pi,.codex,.claude,.config,.ssh}; do [[ ! -d $p ]] || mount -t tmpfs -o mode=700 tmpfs "$p"; done
ip link set lo up; docker=(/home/lunardev/bin/docker --host unix:///run/user/1000/docker.sock); [[ $("${docker[@]}" info --format "{{.ID}}") == 0efdea95-2506-4231-bb39-af9ede79d0ac ]]; img=sha256:4e6b70dd6cbfc88c8157ba19aa3d9f9cce6ba4703576d55459e45efcbc9c5f5d; [[ $("${docker[@]}" image inspect --format "{{.Id}}" "$img") == "$img" ]]; exec python3 -I -B test/work-clients.integration.py "$@"' -- "${cases[@]}"

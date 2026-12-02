#!/bin/bash
# Local fixture only: no account, network, original project writes or image pulls.
set -euo pipefail; umask 077
[[ $# == 0 && $(id -u) != 0 ]] || exit 2
repo=$(cd "$(dirname "$0")/.." && pwd -P); cd "$repo"; d=$(mktemp -d /tmp/vh-work-test-XXXXXXXX); h=$(mktemp -d /tmp/vh-work-home-XXXXXXXX); echo "Disposable work-session fixture: $d" >&2
env -i PATH="$(dirname "$(command -v node)"):/usr/sbin:/usr/bin:/bin" HOME="$h" VH_WORK_TEST="$d" GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 unshare -Urmpnf --mount-proc bash -ecu '
 mount --make-rprivate /; mount --bind /home/lunardev /home/lunardev; mount -o remount,bind,ro /home/lunardev
 for p in /home/lunardev/{.pi,.codex,.config,.claude,.ssh}; do [[ ! -d $p ]] || mount -t tmpfs -o mode=700 tmpfs "$p"; done
 ip link set lo up; docker=(/home/lunardev/bin/docker --host unix:///run/user/1000/docker.sock); [[ $("${docker[@]}" info --format "{{.ID}}") == 0efdea95-2506-4231-bb39-af9ede79d0ac ]]; img=sha256:4e6b70dd6cbfc88c8157ba19aa3d9f9cce6ba4703576d55459e45efcbc9c5f5d; [[ $("${docker[@]}" image inspect --format "{{.Id}}" "$img") == "$img" ]]; exec python3 -I -B test/work-session.integration.py "$PWD/dist/src/cli.js"'

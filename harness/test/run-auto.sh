#!/bin/bash
# Current build or extracted package (--package DIR); no real host, home or external service.
set -euo pipefail; umask 077; [[ $(id -u) != 0 ]] || exit 2
cd "$(dirname "$0")/.."; auto=$PWD/tools/auto.mjs; if [[ $# != 0 ]]; then [[ $# == 2 && $1 == --package ]] || exit 2; auto=$(realpath "$2/tools/auto.mjs"); fi
r=$(mktemp -d /tmp/vh-auto-test-XXXXXXXX); mkdir "$r/home" "$r/tmp"; echo "Private fixture: $r" >&2
env -i HOME="$r/home" TMPDIR="$r/tmp" PATH="$(dirname "$(command -v node)"):/usr/sbin:/usr/bin:/bin" GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 VH_AUTO_TEST="$r" unshare -Urmpnf --mount-proc bash -ecu '
mount --make-rprivate /; mount --bind /home/lunardev /home/lunardev; mount -o remount,bind,ro /home/lunardev; for p in /home/lunardev/{.pi,.codex,.claude,.config,.ssh}; do [[ ! -d $p ]] || mount -t tmpfs -o mode=700 tmpfs "$p"; done; ip link set lo up
client=(/home/lunardev/bin/docker --host unix:///run/user/1000/docker.sock); img=sha256:4e6b70dd6cbfc88c8157ba19aa3d9f9cce6ba4703576d55459e45efcbc9c5f5d; [[ $("${client[@]}" info --format "{{.ID}}") == 0efdea95-2506-4231-bb39-af9ede79d0ac && $("${client[@]}" image inspect --format "{{.Id}}" "$img") == "$img" ]]; exec python3 -I -B test/auto.integration.py "$1"' -- "$auto"

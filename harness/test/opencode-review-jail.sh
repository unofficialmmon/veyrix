#!/bin/bash
# Fixture only; caller creates isolated user/network namespaces and a disposable root.
# Launch in an additional private mount + PID namespace; mount proc *after* entering it.
set -eu
root=$1; shift
read -r inside outside count </proc/self/uid_map
[[ $inside == 0 && $outside != 0 && $count == 1 && $root == /tmp/*/jail ]] || exit 2
mount --make-rprivate /
mount --bind "$root" "$root"
if [[ -n ${VH_RELAY_FIXTURE:-} ]]; then source "$(dirname "$0")/rg01-relay-mount.sh"; fi
# Explicit separate fixture only: keep the parent read-only, expose one existing
# disposable copy for in-place edits (no writable project directory).
if [[ ${1:-} == --rg01-copy ]]; then
  shift
  file=$root/work/src/free-slots.mjs
  [[ $(realpath -e "$file") == "$file" && -f $file && $(stat -c %h "$file") == 1 ]] || exit 2
  mount --bind "$file" "$file"
  mount -o remount,bind,rw,nosuid,nodev,noexec "$file"
fi
for d in home tmp; do mount -t tmpfs -o mode=700,nosuid,nodev tmpfs "$root/$d"; done
for dev in null urandom; do mount --bind "/dev/$dev" "$root/dev/$dev"; done
mount -t proc -o ro,nosuid,nodev,noexec proc "$root/proc"
mount -o remount,bind,ro,nosuid,nodev "$root"
cd "$root/work"
exec chroot "$root" /bin/setpriv --bounding-set=-all --inh-caps=-all --ambient-caps=-all --no-new-privs /bin/sh -c 'cd /work && exec "$@"' sh "$@"

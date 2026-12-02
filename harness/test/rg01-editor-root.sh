#!/bin/bash
# Fixture-only mount/PID namespace (caller supplies private user + loopback namespace).
# pivot_root, not chroot: allow Codex's own nested workspace-write sandbox to initialize.
set -euo pipefail
root=$1; shift; read -r inside outside count </proc/self/uid_map
[[ $inside == 0 && $outside != 0 && $count == 1 && $root == /tmp/*/copy-run/jail && $(realpath -e "$root") == "$root" ]] || exit 2
mount --make-rprivate /; mount --bind "$root" "$root"
if [[ -n ${VH_RELAY_FIXTURE:-} ]]; then source "$(dirname "$0")/rg01-relay-mount.sh"; fi
f=$root/work/src/free-slots.mjs; [[ $(realpath -e "$f") == "$f" && -f $f && $(stat -c %h "$f") == 1 ]] || exit 2
# Claude Edit creates a sibling temporary file and renames it. Only this scratch
# directory (initially just the selected file) is writable; the receiver checks inventory.
writable=$f; [[ ! -f $root/bin/claude ]] || writable=$root/work/src
mount --bind "$writable" "$writable"; mount -o remount,bind,rw,nosuid,nodev,noexec "$writable"
for d in home tmp; do mount -t tmpfs -o mode=700,nosuid,nodev tmpfs "$root/$d"; done
for d in null urandom zero random full tty; do mount --bind "/dev/$d" "$root/dev/$d"; done
proc_opts=ro,nosuid,nodev,noexec; [[ ! -f $root/bin/codex ]] || proc_opts=nosuid,nodev,noexec
mount -t proc -o "$proc_opts" proc "$root/proc"; mount --bind "$root/proc/sys" "$root/proc/sys"; mount -o remount,bind,ro "$root/proc/sys"; mount -o remount,bind,ro,nosuid,nodev "$root"
cd "$root"; pivot_root . .previous; /bin/umount -l /.previous
cd /work
# A single non-root mapping inside the already-private namespace lets bwrap map the
# current uid without asking a capability-dropped process to map parent UID 0.
prefix=(); [[ ! -f /bin/codex ]] || prefix=(/bin/unshare --user --map-user=1000 --map-group=1000 --keep-caps)
exec "${prefix[@]}" /bin/setpriv --bounding-set=-all --inh-caps=-all --ambient-caps=-all --no-new-privs "$@"

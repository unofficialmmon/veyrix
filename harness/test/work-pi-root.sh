#!/bin/bash
# A test-only real bare Pi. Keep the host HOME, original workspace, state and daemon out of its root.
set -euo pipefail
root=$1; room=$PWD; [[ $room =~ ^(/tmp/vh-work-live-[A-Za-z0-9]{8})/(profile-pi|hub-pi/projects/[a-f0-9]{64}/work)/[a-f0-9-]{36}$ && $root == "${BASH_REMATCH[1]}/pi-root" ]] || exit 2
mount --make-rprivate /; mount --bind "$root" "$root"; mount --bind "$room" "$root/work"; mount -t proc -o ro,nosuid,nodev,noexec proc "$root/proc"; mount -t tmpfs -o mode=700,nosuid,nodev tmpfs "$root/home"; cp -R "$root/settings/." "$root/home/"; mount -t tmpfs -o mode=700,nosuid,nodev tmpfs "$root/tmp"; for d in null urandom; do mount --bind "/dev/$d" "$root/dev/$d"; done; mount -o remount,bind,ro,nosuid,nodev "$root"
cd "$root/work"; exec env -i PATH=/bin HOME=/home TMPDIR=/tmp LANG=C.UTF-8 TERM=xterm-256color PI_OFFLINE=1 /usr/sbin/chroot "$root" /bin/setpriv --bounding-set=-all --inh-caps=-all --ambient-caps=-all --no-new-privs /bin/sh -ec 'cd /work; exec /bin/node /pi/dist/bundle/cli.js'

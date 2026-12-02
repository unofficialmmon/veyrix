#!/bin/sh
# PID 1 of the disposable test VM, never a host entry point.
[ "$$" = 1 ] || exit 125
export PATH=/usr/bin:/bin HOME=/root LC_ALL=C LANG=C.UTF-8
mount -t devtmpfs devtmpfs /dev
mount -t proc proc /proc && mount -t sysfs sysfs /sys && mount -t tmpfs tmpfs /run && mkdir -p /dev/pts /dev/shm && mount -t devpts devpts /dev/pts && mount -t tmpfs tmpfs /dev/shm && mount -t cgroup2 cgroup2 /sys/fs/cgroup && mount -o remount,rw / && mount -o nosuid,nodev /dev/vdb /job && ip link set lo up && /usr/bin/python3 -I /opt/micro-guest.py
sync
/usr/bin/python3 -I -c 'import ctypes; ctypes.CDLL(None).reboot(0x4321fedc)'
exit 125

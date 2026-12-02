# Sourced only by isolated fixture launchers, after their private root bind is established.
# Bind *scratch to scratch*; never accept an arbitrary operator workspace.
[[ $VH_RELAY_FIXTURE =~ ^/tmp/vh-work-live-[A-Za-z0-9]{8}/profile-[a-z]+/[a-f0-9-]{36}$ && $(realpath -e "$VH_RELAY_FIXTURE") == "$VH_RELAY_FIXTURE" ]] || exit 2
file=$VH_RELAY_FIXTURE/src/free-slots.mjs
[[ $(realpath -e "$file") == "$file" && $(stat -c %h "$file") == 1 ]] || exit 2
printf '%s  %s\n' 4744224812babe82a482070e5a8f3794ee83e9ab8ceb4d5302e64c173aac8263 "$file" | sha256sum -c --quiet
mount --bind "$VH_RELAY_FIXTURE/src" "$root/work/src"; mount -o remount,bind,ro,nosuid,nodev,noexec "$root/work/src"
unset VH_RELAY_FIXTURE

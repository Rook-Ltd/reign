# shellcheck shell=sh
# Installed as /etc/profile.d/reign.sh. Debian's /etc/profile resets PATH for
# every login shell (`bash -l`, `docker exec <c> bash -l`, ssh, the terminal
# tool's background `bash -lic`), dropping the image's ENV PATH dirs, so bare
# `reign` exits 127 there. Put them back in the ENV PATH order; dirs a login
# PATH already lists keep their position.
__reign_dirs="/opt/reign/.venv/bin /opt/reign/bin"
# The reign user's ~/.local/bin (profile wrappers, pip --user, uv tool) lives on
# the reign-writable data volume: only non-root shells get it, after the venv bin.
[ "$(/usr/bin/id -u)" = 0 ] || __reign_dirs="/opt/data/.local/bin $__reign_dirs"
for __reign_p in $__reign_dirs; do
    case ":$PATH:" in
        *":$__reign_p:"*) ;;
        *) PATH="$__reign_p:$PATH" ;;
    esac
done
unset __reign_p __reign_dirs
export PATH

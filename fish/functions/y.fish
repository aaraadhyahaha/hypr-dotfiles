function y --description "Yazi; the shell follows to the folder you quit in (Q to stay put)"
    set -l tmp (mktemp -t yazi-cwd.XXXXXX)
    command yazi $argv --cwd-file=$tmp
    set -l dir (command cat -- $tmp)
    command rm -f -- $tmp
    if test -n "$dir" -a "$dir" != "$PWD"
        cd -- $dir
    end
end

#!/bin/sh
# frames.sh LABEL [N]: N press + N/2 split animations on the clock pill; prints the real frame
# metric, wp_presentation intervals from `glass stats` › presented (not tick timestamps).
# Steady = mean 16.70, no late (>20 ms), no short (<13 ms).
lbl="${1:-run}"; n="${2:-10}"; all=""
get() { ags request glass stats | python3 -c 'import json,sys;print(" ".join(map(str,json.load(sys.stdin)["presented"]["intervals"])))'; }
for i in $(seq "$n"); do ags request glass press clock >/dev/null; sleep 0.9; all="$all $(get)"; done
for i in $(seq $((n / 2))); do ags request glass split clock >/dev/null; sleep 2.2; all="$all $(get)"; done
echo "$all" | python3 -c "
import sys;v=[float(x) for x in sys.stdin.read().split()]
print('$lbl','frames',len(v),'mean %.2f'%(sum(v)/len(v)),'late',[x for x in v if x>20],'short',[x for x in v if x<13])"

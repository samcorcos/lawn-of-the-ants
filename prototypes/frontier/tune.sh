#!/bin/sh
# Tune on the designated 32 maps only. Never read a test map file here.
set -eu
cd "$(dirname "$0")"
jobs=${1:-4}
case "$jobs" in [1-9]|1[0-6]) ;; *) echo 'Use 1 to 16 local jobs.' >&2; exit 1;; esac
out=$(mktemp -d target/tune.XXXXXX)
echo "$out"
cp target/runner "$out/runner"
run_shards(){
    stage=$1
    shift
    pids=''
    i=0
    while [ "$i" -lt "$jobs" ]; do
        "$out/runner" "$@" "$i/$jobs" > "$out/$stage.$i" &
        pids="$pids $!"
        i=$((i+1))
    done
    rc=0
    for pid in $pids; do wait "$pid" || rc=1; done
    test "$rc" = 0
    awk 'NR==1 || FNR>1' "$out/$stage".[0-9]* > "$out/$stage.csv"
}
run_shards totals tune
run_shards pairs run tune "$out/totals.csv"
wc -l "$out"/*.csv

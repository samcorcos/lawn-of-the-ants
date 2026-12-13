#!/bin/sh
# Run from a trusted checkout with the same pinned geometry as the parent.
set -eu
cd "$(dirname "$0")"
sh ../build.sh
mkdir -p target
for bin in study timing branch; do
    rustc -D warnings --edition=2024 -O "$bin.rs" --extern frontier=../target/libfrontier.rlib -o "target/$bin"
done
target/study > target/results.csv
target/study --champions > target/champions.csv
target/branch > target/branch.csv
python3 compare.py

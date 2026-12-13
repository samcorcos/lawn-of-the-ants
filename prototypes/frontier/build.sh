#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p target
# Only the generator and its data types are shared with the Yard draft.
# Require the reviewed local git objects, never execute a remote branch tip.
pin=92a26ddda8de31936ba94e93ecce03efce3c8f70
materialize() {
  git show "$pin:prototypes/yard/$1.rs" > "target/$1.rs.tmp"
  test "$(git hash-object "target/$1.rs.tmp")" = "$2"
  mv "target/$1.rs.tmp" "target/$1.rs"
}
materialize layout 79ac94a907d2a342e22304ecf37cefd1b0907e4a
materialize roaming db6d5383427f9d66e32a53a435e2142c782dd316
rustc --edition=2024 -D warnings --cfg skirmish --test lib.rs -o target/components
target/components
rustc --edition=2024 -D warnings --cfg skirmish -O --crate-type lib --crate-name frontier lib.rs -o target/libfrontier.rlib
rustc --edition=2024 -D warnings --test main.rs --extern frontier=target/libfrontier.rlib -o target/runner-tests
target/runner-tests
rustc --edition=2024 -D warnings -O main.rs --extern frontier=target/libfrontier.rlib -o target/runner

# A fork that still loses to two orders

In this isolated [design experiment](https://github.com/samcorcos/lawn-of-the-ants/issues/65#issuecomment-7677822189), the scout sees a red column turn at a fork. Should the player reassign a crew at home, set a waypoint ahead or personally lead an escort?

**Keep the escort out of play.** In the waypoint version, direct three empty workers to the crack immediately and select three for the rim two seconds later. Do this even when red changes direction. This wins all 24 matched starts and still wins all 24 without turnbacks. A reliable script defeats the point of reading an opponent. That is a failure of this encounter, with no verdict on whether leading a group feels good to a human.

Use the [comparison design](https://github.com/samcorcos/lawn-of-the-ants/issues/65#issuecomment-7677624532) and [timing amendment](https://github.com/samcorcos/lawn-of-the-ants/issues/65#issuecomment-7677800424). Each side has its own clover. The two finite sources compete for the same pickup slots across sides. The standing brood request only starts after a nurse is physically available and supplies cover the cost. Both seats use the same control scheme. The opponent starts with a visible move, then holds or answers the first observed diversion. It has no private view of the player's choices.

Two orders per side, at least 60 ticks apart, include a count and destination. The group waypoint waits without a scout. Escort reserves the scout during assembly and outbound travel. On release, it walks back before another escort is possible. An otherwise idle scout provides vision but earns no independent income in this test. The snapshot is an in-memory copy. It does not test disk saves, the live engine, network play or species biology.

Run from this directory with stable Rust. The default output includes a few sample runs. Add `--rows` for all cases.

```sh
mkdir -p ../../target/fork
rustc --edition 2024 -D warnings --test study.rs -o ../../target/fork/test
../../target/fork/test
rustc --edition 2024 -D warnings -O study.rs -o ../../target/fork/study
../../target/fork/study
../../target/fork/study --rows > ../../target/fork/rows
```

The regression `fixed_split_wins_even_if_passage_contention_is_removed` records this failure. Keep it as a control when a genuinely different scenario is ready. Never tune these inputs until escort happens to win.

See the [full comparison and removal results](results.md).

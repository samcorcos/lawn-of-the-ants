# Three shelters

This is the isolated [two-seat experiment](https://github.com/samcorcos/lawn-of-the-ants/issues/81#issuecomment-7680468615). It tests whether discovering a rival changes where to send a reserve. The strongest counterexample is a blind split across all three shelters with no scouting decision after deployment. If it wins just as often, cut the complexity. No campaign rules or saves change.

The [four conditions](https://github.com/samcorcos/lawn-of-the-ants/issues/81#issuecomment-7680751898) separate the code into independently testable parts. Worker assignments reserve labor while existing cargo returns. A separate order pays once at an occupied site. A nurse and at least one helper can progress for 360 ticks when helpers outnumber opposing guards. Ties pause progress. A nurse leaving the chamber frees a guard but loses local progress for that tick. Either side can earn a permanent point here, once. Two distinct successes win. Six workers must also feed themselves and their scout. These nursery rules are game abstractions.

Use stable Rust with edition 2024. Run from this directory.

```sh
mkdir -p ../../target/frontier
rustc --edition=2024 --test -D warnings lib.rs -o ../../target/frontier/checks
../../target/frontier/checks
```

The component tests exercise assignment and movement, simultaneous progress, release, sight masks and private contacts. [Paired analysis](https://github.com/samcorcos/lawn-of-the-ants/issues/82) is separate. No evidence yet that the mechanic improves decisions. Keep the 128 held-out maps sealed until the policies are frozen on 32 tuning maps.

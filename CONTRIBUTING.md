# Contributing

The most useful contribution right now is a reproducible decision the colony gets wrong. Include the revision, rules version, seed, orders, expected result and what actually happened. For gameplay ideas, describe one situation where you would take the opposite action and what the player would notice. For science claims, link evidence for the specific species and distinguish observation from the proposed mechanic.

Start with [the roadmap](docs/roadmap.md) and check open issues before starting work. Use a fork and a focused pull request against the default branch. Explain the tradeoff, include a regression test, and record what remains unverified. Update [the evidence](docs/evidence.md) when outcomes change. Do not add art, personal information, third-party game content or material you lack permission to share.

Run these checks with stable Rust and Python 3 from the repository root.

```sh
cargo fmt --all --check
cargo clippy --workspace --locked --all-targets -- -D warnings
cargo test --workspace --locked --release
python3 -m unittest discover -s tools/gates
cargo run --release --locked -p lawn-sim -- 10000 1
cargo run --release --locked -p lawn-sim -- 10000 4
```

The two simulations must agree on deliveries. Timing will vary. Human reports and surprising failures are welcome even without a patch.

## Rights and review

Read [LICENSE](LICENSE) and [LICENSE-ART](LICENSE-ART) first. The source is available for noncommercial use. Public access does not grant unrestricted commercial reuse. Outside changes require maintainer review. Before accepting third-party work, the maintainer must establish that the project has the permissions needed for its intended distribution, including commercial releases and any future relicensing. Discuss that with the maintainer before preparing a substantial contribution. No copyright assignment is implied by opening an issue.

Public issues, pull requests, comments, CI logs and artifacts can be read by anyone. For sensitive reports use [the security policy](SECURITY.md).

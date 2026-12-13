# Lawn of the Ants

Lead one ant to a melting popsicle. Come back hours later, zoom out, and find that same trail holding together an empire.

An original, biologically grounded strategy game in early development. The only executable today is a headless Rust experiment. The campaign, graphics, multiplayer and species unlocks are design targets.

- [Roadmap](docs/roadmap.md) · from a single worker to competitive campaigns
- [Design and campaign](docs/design.md) · decisions, victory, evolution and science
- [Architecture](ARCHITECTURE.md) · deterministic simulation, multiplayer, cameras and AI
- [Evidence](docs/evidence.md) · reproduced results and what remains untested
- [Development queue](docs/queue.md) · the next playable slice
- [Ant specimen atlas](catalog/README.md) · compare real worker castes, queens and males in 3D
- [Rendering quality test](docs/rendering.md) · macro realism, camera continuity and RTS readability
- [Coordination](docs/ops/heartbeat.md) · peer merge and [specialist handoffs](docs/ops/routing.md)
- [Agent instructions](AGENTS.md) · review, continuity and ownership

With stable Rust supporting edition 2024, run from this directory.

```sh
cargo test --workspace --release
cargo run --release -p lawn-sim -- 250000 4
```

Arguments are seed count and CPU worker count. Each seed runs four 120-tick trials. No GPU or external dependencies required.

## License and contributions

This game is **source-available**. Code, simulation, AI and project documentation are under [PolyForm Noncommercial 1.0.0](LICENSE). Original creative assets, writing and branding are [reserved separately](LICENSE-ART). See [third-party notices](THIRD_PARTY_NOTICES.md) for other material.

[Report a simulation problem or contribute](CONTRIBUTING.md) · [Report a security issue privately](SECURITY.md)

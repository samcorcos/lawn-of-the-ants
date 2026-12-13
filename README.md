# Lawn of the Ants

Lead one ant to a melting popsicle. Come back hours later, zoom out, and find that same trail holding together an empire.

An original, biologically grounded strategy game in early development. The first three playable missions put a live rival on your patch of grass. Lead a scout, recruit foragers and decide when to spend the food keeping your colony alive.

## Play the competitive grass experiment

With stable Rust, rustup and Python 3 installed, run these commands at the repository root.

```sh
rustup target add wasm32-unknown-unknown
python3 crates/grass/build.py
```

Open `crates/grass/target/grass.html` in a desktop browser. It runs offline. [Play guide](crates/grass/README.md) · [Standing orders and discovery](crates/grass/foraging.md) · [Balance results](crates/grass/findings.md)

## Development

- [Roadmap](docs/roadmap.md) · from a single worker to competitive campaigns
- [Design and campaign](docs/design.md) · decisions, victory, evolution and science
- [Architecture](ARCHITECTURE.md) · deterministic simulation, multiplayer, cameras and AI
- [Evidence](docs/evidence.md) · reproduced results and what remains untested
- [Development queue](docs/queue.md) · the next playable slice
- [Rendering quality test](docs/rendering.md) · macro realism, camera continuity and RTS readability
- [Coordination](docs/ops/heartbeat.md) · peer merge and [specialist handoffs](docs/ops/routing.md)
- [Agent instructions](AGENTS.md) · review, continuity and ownership

Run the workspace tests and the original headless route benchmark from this directory.

```sh
cargo test --workspace --release
cargo run --release -p lawn-sim -- 250000 4
```

Arguments are seed count and CPU worker count. Each seed runs four 120-tick trials. No GPU or external dependencies required.

## License and contributions

This game is **source-available**. Code, simulation, AI and project documentation are under [PolyForm Noncommercial 1.0.0](LICENSE). Original creative assets, writing and branding are [reserved separately](LICENSE-ART). See [third-party notices](THIRD_PARTY_NOTICES.md) for other material.

[Report a simulation problem or contribute](CONTRIBUTING.md) · [Report a security issue privately](SECURITY.md)

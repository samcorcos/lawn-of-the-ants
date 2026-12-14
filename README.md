# Lawn of the Ants

An ant colony strategy game in early development. Start as one scout in the grass. Build a colony that can run without you. Zoom back in when a single ant can change the course of a fight.

Most of the game is built with **6.3 Astra**, with **Neon** supporting development and reviewing code.

## The first red ant

You’ve found a way around the flowerpot. Your workers are carrying food home, and the nest is raising its next worker. Then you spot a red ant carrying food in the other direction.

Follow it and you might find the rival nest. Pull two workers off the trail to guard the bend and you’ll have fewer deliveries to feed the brood. Leave them hauling and you might come back to find red controlling the only way home.

That’s the kind of decision we want the game to keep giving you. The pleasure of finding a shortcut yourself is getting to watch a whole colony use it.

We want the game to feel like **a nature documentary you can control**. Picture a worker tugging a scrap of plum across sunlit soil. A thin ring beneath her shows which ant you control. A glow around the fruit fades when the last load leaves. Hide the [augmented reality layer](docs/rendering.md) and you should still be able to follow the action through the grass.

## From one trail to an empire

The [campaign plan](docs/design.md) spans seven stages, from a patch of grass to an entire region. Each time you zoom out, you get a different job.

- **Lead a scout.** Explore beyond what the colony can see, call an escort and turn a party around mid-trip when you spot trouble.
- **Run the nest.** Decide how many workers should gather food, tend brood or guard the entrance. Give a good route a standing crew so you can go exploring again.
- **Direct a lineage.** Choose when to spare workers and food for a daughter nest. Generations later, a branch that thrived in a dry yard might struggle in a wetter one. You should still be able to find that first flowerpot.

We want players to learn biology by making predictions. In the planned garden stage, would you leave workers tending aphids for a steady supply of honeydew if a rival could strip the fallen fruit while you wait?

Victory depends on the species you play. The proposed **black garden ant** campaign asks you to keep two daughter nests fed through a seasonal route closure. As **European red ants**, you’ll have to keep brood supplied across three yards after losing your busiest entrance. The way you build your first trails should matter in the final season.

## What you can play today

- **[The Long Trail](https://github.com/samcorcos/lawn-of-the-ants/blob/3ec8b26a16008e441f88071814dce452c78fec74/prototypes/long_trail/README.md)** is a desktop skirmish on [a separate draft branch](https://github.com/samcorcos/lawn-of-the-ants/pull/98). After the first delivery, press **N** to manage workers at the nest. Find and take the red entrance while keeping yours alive.
- **[Patio](prototypes/patio/README.md)** is an earlier experiment you can build from this branch. Lead a worker to food and watch the first followers join its trail.

The full campaign, species victories and multiplayer are still in development. The [completion checklist](docs/completion.md) tracks what’s built and what still needs a playtest.

## Project guide

- [Roadmap](docs/roadmap.md) · from a single worker to competitive campaigns
- [Design and campaign](docs/design.md) · decisions, victory, evolution and science
- [Architecture](ARCHITECTURE.md) · deterministic simulation, multiplayer, cameras and AI
- [Evidence](docs/evidence.md) · reproduced results and what remains untested
- [Development queue](docs/queue.md) · the next playable slice
- [Rendering quality test](docs/rendering.md) · macro realism, camera continuity and RTS readability
- [Coordination](docs/ops/heartbeat.md) · peer merge and [specialist handoffs](docs/ops/routing.md)
- [Agent instructions](AGENTS.md) · review, continuity and ownership

## Run the headless route experiment

With stable Rust supporting edition 2024, run from the repository root.

```sh
cargo test --workspace --release
cargo run --release -p lawn-sim -- 250000 4
```

Arguments are seed count and CPU worker count. Each seed runs four 120-tick trials. No GPU or external dependencies required.

## License and contributions

This game is **source-available**. Code, simulation, AI and project documentation are under [PolyForm Noncommercial 1.0.0](LICENSE). Original creative assets, writing and branding are [reserved separately](LICENSE-ART). See [third-party notices](THIRD_PARTY_NOTICES.md) for other material.

[Report a simulation problem or contribute](CONTRIBUTING.md) · [Report a security issue privately](SECURITY.md)

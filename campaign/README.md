# The founding season

Open **lawn.html** in a desktop browser. The entire [five-mission playtest](https://github.com/samcorcos/lawn-of-the-ants/issues/23) runs offline. Name your colony, choose a pace and select **Start mission**. The first order starts the clock.

- **First light.** Click food or press **1–4** to steer your scout. The first delivery recruits followers. Use **+** and **−** to change party sizes. Gather sugar for upkeep and protein for brood. Press **B** to raise a brood and **Z** to follow the scout.
- **The rush.** Both nests get your chosen advantage. Race the reds to the plum or take protein while their workers are busy.
- **Nightfall.** Meet all targets at dusk. If both sides qualify, combined food reserves decide the winner. Extra workers eat into those reserves.
- **Into the backyard.** Click or use **WASD** to explore. **F** follows the scout. **Shift-click** discovered food to send a worker while you keep searching. A remembered food count can be out of date.
- **The planters.** Scout for terracotta pots. If nearby supplies justify a shorter route, send three workers, ten sugar and four protein to establish one daughter nest. Keep at least six sugar in reserve. **G** finds your expedition, **H** finds home. Both nests share one pantry. Race to three broods, 70 sugar and 12 protein. You can win from home alone.

**Space** pauses play. Choose **Colony** to save and leave a race. Select **Resume** and press **Space** to continue a paused race. **Retry** replaces that mission’s current attempt. The journal keeps your colony name, unlocked missions and first wins. Use the same browser profile and file location. If storage is unavailable, keep the tab open.

**Play in one tab at a time.** If another tab updates the journal, the older tab switches to session-only play. Reload it to read the latest save. Unsaved changes in that tab will be lost. If a stored attempt cannot be replayed, the game offers an earlier matching checkpoint when available. Otherwise it resets that attempt alone, keeping the journal and other missions intact.

**Each mission starts a fresh world.** The journal connects the races. Workers, trails, food and terrain reset between missions. Both nests live in the same world during the fifth mission. Founding time and daughter deliveries stay in the journal. Continuing that world into the garden and winning a species campaign remain future work.

## Build from source

Use stable Rust with edition 2024 support, rustup and Python 3. Run from the repository root.

```sh
rustup target add wasm32-unknown-unknown
python3 campaign/build.py
```

The builder expects campaign-compatible clients from [grass #18](https://github.com/samcorcos/lawn-of-the-ants/pull/18) in `crates/grass` and [backyard #20](https://github.com/samcorcos/lawn-of-the-ants/pull/20) in `prototypes/yard`. The tested revisions are `48d92db` for grass and `78b59f2` for the backyard. While these changes are separate, point it to trusted local source directories containing the `window.expedition` integration.

```sh
python3 campaign/build.py --grass /path/to/crates/grass --yard /path/to/prototypes/yard
```

The builder runs both local build scripts, embeds the shared backdrop once and writes `campaign/target/lawn.html`. It never downloads branches or assets.

## Saves and checks

`host.js` opens one embedded scene at a time. Each scene uses its own Rust simulation compiled to WebAssembly. `tape.js` records non-idle inputs and elapsed ticks. Resume reconstructs the race from starting conditions at 30 ticks per second, then restores the client view. The host validates local checkpoints and can recover a previous valid copy. The journal upgrades older four-mission saves in place. Further rule changes require separate compatibility checks.

Run the following with Node.js. The browser checks also require separately installed Playwright and Chromium.

```sh
node --test campaign/tape.test.cjs
node campaign/recovery.cjs
node campaign/resume.cjs
node campaign/journey.cjs
```

When building across checkouts, set `YARD_DIR` to the same directory passed to `--yard` for the journey test. The recovery check uses isolated Chromium storage to test damaged saves, incompatible replays and stale tabs. The other checks cover command bounds and replay, restored versus uninterrupted grass play, and five scripted wins with three mid-race reloads, including a paused order during an expedition. The playthroughs use a controlled frame clock. Human difficulty and the conditions in [#13](https://github.com/samcorcos/lawn-of-the-ants/issues/13) and [#17](https://github.com/samcorcos/lawn-of-the-ants/issues/17) remain separate checks before adopting these rules in the shared simulation.

The [title illustration](../assets/references/grass/README.md) is Gemini’s Nano Banana 3 concept art. The scenes use an OpenAI ImageGen field backdrop with Canvas animation and synthesized sound. See the [source license](../LICENSE), [creative asset terms](../LICENSE-ART) and [notices](../THIRD_PARTY_NOTICES.md).

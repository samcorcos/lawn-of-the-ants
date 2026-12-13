# Patio playtest

This is a disposable design experiment for #9, isolated from the deterministic benchmark and multiplayer rules. A small Rust world compiled to WebAssembly controls the workers. Canvas draws it. It uses continuous coordinates, a 30 Hz tick and a limited food supply. Do not compare this experiment's scores with the aggregate route benchmark or use these rules for competitive play.

From this folder with Rust 2024 support and Python 3:

```sh
rustup target add wasm32-unknown-unknown
python3 build.py
rustc --edition=2024 --test bridge.rs -o target/test && target/test
```

Open the printed HTML file in a desktop browser. No server, downloads during play, accounts, tracking or GPU service required.

Click food to lead the ringed worker. Delivering a load recruits followers. The colony needs both sources to reach 40. After the second discovery, the buttons choose which trail new foragers prefer. In-flight trips stay committed. The sprinkler washes carried loads back to the popsicle. Press Z for the worker view, Space to pause, R to restart. Use the speed button for 2× time.

Play twice with different openings. Can you beat 60 seconds? When did you realize you could influence the next wave? Did the sprinkler change what you planned to do? After discovering both sources, was there a reason to override Auto?

The art is a legibility sketch. There is no multiplayer, biological rig, rival, campaign or permanent map yet. Auto can win on its own after two discoveries. Use the answers to decide which orders are worth keeping. Keep the full game on one simulation and retire this experiment once its feedback is captured.

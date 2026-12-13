# Third-party notices

The initial Rust workspace has no external crate dependencies and ships no third-party media. Research links in the design documents are references. Their contents are not bundled. The GitHub Actions checkout action runs in CI and is not included in the game.

Before adding a dependency or asset, record its name, origin, exact version or file, author, applicable license, required notices and any changes. For generated material, also identify the tool and the scope of human editing. Keep private prompts and credentials out of the repository. Do not commit reference photos or other media without distribution rights.

## Grass campaign experiment

`crates/grass/habitat.png` is an original generated background created with OpenAI ImageGen for this experiment. The generated still is included as supplied. Canvas scales the background and adds separately drawn objects, workers, labels and lighting at runtime. See [creative asset terms](LICENSE-ART) for the project's terms to the extent rights apply. No third-party game art or recordings are bundled. Browser tests use separately installed Playwright and Chromium, neither distributed with the game.

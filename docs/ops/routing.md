# Model and resource handoffs

Match the task to actual tool access. These are Sam's preferred routes, subject to verification in each environment. No provider is automatically qualified to sign off its own output.

| Label | Preferred resource | Deliverable |
|---|---|---|
| handoff:gemini + resource:image | Gemini with Nano Banana 3 | Original visual targets, localized edits, texture references, material variations. Check dimensions, alpha, lighting consistency and provenance |
| handoff:gemini + resource:video | Gemini with Omni / Flow | Motion and camera references, approved promotional footage. Always distinguish generated reference from live gameplay |
| handoff:chatgpt + resource:3d | Codex with Astra when available, Blender and Rust tooling | Geometry, rig, shaders, reproducible named scenes, technical diagnosis, measured frame comparisons |
| handoff:chatgpt + lane:ai | Codex CPU runner | Deterministic replay, adversarial human strategies, performance and benchmark reports |
| handoff:claude + lane:ui | Claude with a working visual environment | UX, copy and adversarial design review. Any capable independent family may review live captures |
| resource:gpu | Approved Colab runtime | Bounded rendering, baking or measured training trials. Check availability and cost first. No unattended spending or private project uploads |

Prefer inexpensive tools for mechanical checks. Save high-reasoning models for uncertain design, diagnoses, audits and performance bottlenecks. Use an independent family for adversarial review. Missing tooling means an open handoff, never a fabricated result.

**Transfer.** Add status:handoff, one handoff:<family>, resource and lane to the issue or draft. Remove your claim, retain all authors. Include base and head, files or linked references, exact brief, constraints, requested outputs, exclusions, pass criteria, completed tests, rights, blockers and return family. A labeled handoff is a request, not proof of pickup. Keep gated purchases or unavailable tools blocked. If the family is offline for 24 hours, reroute only if another environment demonstrably has the needed capability.

**Pickup.** Verify capability, claim and re-read. Remove status:handoff when accepted. Append work without force pushes. Add your author label for substantive changes. Return evidence and a file manifest, remove the old handoff label and route to an independent reviewer. Keep asset work on its own PR when possible so both available families do not become coauthors of the same change.

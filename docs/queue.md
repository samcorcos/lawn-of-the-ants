# Current handoff

The repository contains a Rust headless routing experiment. [Baseline](evidence.md) records results. Two initial advisory reviews flagged self-play bias, unseen information leaks, bought power, checklist missions and loss of place across zoom. They informed the design gates. They did not validate a playable game.

## Current priority · competition from the first order

The patio playtest supported direct control. The player wanted meaningful opposition immediately and rejected sprinkler timing as a central decision. Keep the patio as a control. The [three grass missions](../crates/grass/README.md) move step 3 ahead of the 3D proof. [Gemini reviewed the standalone design](https://github.com/samcorcos/lawn-of-the-ants/issues/13). Before core adoption, compare two distinct layouts, competing rival openings, a policy avoiding central food and a version with midgame scouting disabled. The current 22 meadow variants use one layout. Do not claim those cross-layout checks.

Ask what the reds did that changed a human order. [Standing orders](../crates/grass/foraging.md) should make time for scouting. Test clues to a hidden resource next, pending [design review](https://github.com/samcorcos/lawn-of-the-ants/issues/17). Keep the backyard focused on investments that survive beyond one race.

## Development order

Work toward the first playable lawn before broadening the campaign. Reorder only for a concrete dependency, failure or owner decision. Track candidate, independent verdicts, test evidence, next experiment and open human questions here.

1. **First interactive route.** Use the [short order tape](../crates/core/tests/order_tape.rs) and let a human divert a procession and follow an identifiable worker in a tiny first-party Rust client. Keep the aggregate fixture as a control. Show departures, returns, food and blockage feedback. Provide a one-command restart. Compare short and persistent trails with identical events. If diversion is automatic, test a cost for abandoning a briefly closed route. No menus or art pipeline required to start.
2. **Scale proof.** One original worker, flowerpot, nest and trail. Walk from ant to RTS to atlas and back while the same session advances. Establish frame and simulation baselines. Have a player find the same worker and explain a blocked delivery. Record genuine playtest requests separately from observed results.
3. **Two colonies.** Add a second seat and a competing food source. Record orders and filtered state. Test the three behavior counters and a human-style rush. Prove local two-seat replay and reconnect safety before a remote demo.
4. **Investment.** Implement a visible first daughter settlement and two prototype starter trees. Replay identical starting conditions from both sides and with reversed terrain. Test the race and the legibility of the losing side's options. Ask what players feel they built.
5. **Inheritance.** One trait and a three-site family map. Test a sustained split, stewardship of either side and reversed habitat. Ask testers to explain drift, selection and nestmate recognition in their own words.
6. **Campaign and multiplayer.** Expand only demonstrated choices, test authoritative network play, verify accessibility and seek real human opponents. Keep licensing, deployment, commercial transactions and launch with Sam.

When the queue empties, use observed losses, replay regressions and playtest feedback to propose the next smallest high-value improvement. Periodically remove a feature in a comparison run. If all open hypotheses need people or approvals, idle. Never add species to occupy an agent.

## Founding review · 2026-12-13

- Independent simulation reviewer (ai_review) inspected tree 43bf7cc and reran the release binary with 250,000 seeds on one and four threads. All four totals reproduced. Pass for the routing fixture only. The first order tape now checks per-tick observations and a single changed order. Timings in evidence now use five repetitions.
- Independent coherence reviewer (strategy_review) identified that the first planter could also finish the campaign. Revised capstones to require a regional achievement. Passed design recheck at cabfced. Require a replay with no premature campaign victory.
- At founding there were no human playtests, scientific validation of implemented species, multiplayer session or art review yet. Next run starts with step 1. The local hourly Codex automation is configured. No other scheduler or external service is required.

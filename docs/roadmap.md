# From one trip to an empire

The player who found the popsicle should still recognize that first route hours later. The colony can grow beyond direct control while the player retains the ability to step into a procession and change its course. The [completion checklist](completion.md) separates playable drafts from validated outcomes. First make controlling a worker and reading a living rival fun. Next prove colony automation and the 4X campaign. The following milestones are proposals.

**Desktop only for now.** Test the RTS with mouse and keyboard on desktop displays. Defer mobile design, controls and optimization until the platform decision changes.

**Current status · first trail unproven.** The [desktop playtest](research/first-encounter.md) rejected Three Shelters as the campaign opening. First make it satisfying to lead one ant, redirect a group around a real obstacle and respond to an unknown rival. Give the player room to make a mistake and recover on the same trail. Prove that in one yard before resuming broader development.

| Milestone | Playable decision | What earns the next milestone |
| --- | --- | --- |
| The first trail | Lead a worker to food or redirect traffic after an empty return | A new player can explain recruitment and a delay, replay the same event and intentionally reverse a choice |
| The flowerpot | Follow one worker, coordinate a crowd and survey the lawn | Real-time captures preserve the worker and landmark through macro 3D, tactical 3D and the 2D atlas. Test the [rendering targets](rendering.md) before scaling art production |
| The rival | Concentrate, disperse or intercept | Two seats obey the same visibility rules. A giant rush can win, but leaves an opportunity an informed opponent can exploit |
| The backyard | Choose between protecting home and provisioning a daughter | The planter advances the campaign. A player can find the original nest, read the rival's next objective and explain what they risk losing |
| The lineage | Choose a founder. Test taking over a diverging branch only if a lasting sacrifice across seasons defeats automatic selection | Both choices succeed under different pressures. Players can distinguish recognition, drift and selection. No automatic speciation from hostility |
| The region | Complete one of several paths to a species-specific ecological achievement | Each starter has a credible comeback, a visible late-game objective and a viable route against expansion species |
| Multiplayer | Race for different objectives in the same world | Replays, reconnects, hidden information and simultaneous finishes agree. No entitlement changes simulation rules |

## Later possibilities beyond ants

Use the [insect viewing notes](research/learning-through-play.md) to test ecological interactions before investing in new campaigns. Tending aphids belongs in the Garden or later. Termites are a candidate for a future campaign if reshaping the map changes how a player plans a transport network. Keep these experiments out of the first worker encounter.

## Later option · from your backyard to a shared world

After the RTS, 4X and small multiplayer games work, consider a [real-world map and persistent MMO](shared-world.md). Choose a personal backyard or roll a random one. Master it against AI in a private sanctuary. Then optionally send a founder to a shared region, competing for resources and outposts against humans and AI. Test limited raids, delegation and recovery in one district before expanding coverage. Protect the starting location and the offline campaign at all times. No MMO infrastructure belongs on the current critical path.

## The hardest test is a human opponent

[The simulation plan](../ARCHITECTURE.md) separates rules from policies and graphics. Capture failures against experienced humans as soon as there is a playable build. Ask permission before keeping replays. Remove identifiers, preserve the decisive observation and order, and add a minimal regression scenario. Keep unseen player cases separate from tuning data. A stronger score against a weaker version of the same policy cannot close a human exploit.

Use local smoke tests first. Plan bounded, manually triggered GitHub Actions batches on standard Linux runners for game-specific regression and balance tests. Fix the seed range, swap seats, record the rules and revision, set a timeout and cap parallelism. Publish compact aggregate results and a few reproducible failures. Never rely on unbounded runs or publish raw player histories. The initial CI runs correctness checks only. GPU rendering and training require separate authorization.

## Release decisions

The intended free pair is black garden ants and European red ants. Optional species purchases would unlock selection while allowing everyone to face those opponents. Keep the complete starter campaigns competitive. No store, prices, paid unlocks or commercial release date are committed.

The repository is publicly readable under [PolyForm Noncommercial](../LICENSE) with [separate asset terms](../LICENSE-ART). A later permissive or copyleft release remains a separate decision. Track contributions and provenance so future licensing options stay clear.

Read the [design and species research](design.md), [current work queue](queue.md), [measurements](evidence.md), [review criteria](review.md) and [specialist routing](ops/routing.md). Before adding a mechanic, show what interesting decision would disappear if it were removed.

# Development roadmap · from one trip to an empire

**First prove the desktop RTS.** Give the player a rival from the first trip. Let them turn a group around a real obstacle, follow a sighting and recover from a wrong call in the same yard. Test the first handoff from direct control to colony management in that same yard before the 3D scale demonstration and the wider campaign. Use mouse and keyboard. Defer mobile work.

[The Long Trail](https://github.com/samcorcos/lawn-of-the-ants/pull/98) is the isolated desktop playtest. [Review #96](https://github.com/samcorcos/lawn-of-the-ants/issues/96#issuecomment-7683536341) returned **REVISE** at `1c98092`. Test whether safe food rewards waiting for one mass raid and whether small raids stall. The [first encounter assessment](research/first-encounter.md) explains why Three Shelters failed and what to observe next. The [completion checklist](completion.md) tracks the evidence. The first milestone remains open.

<details>
<summary>Earlier prototype brief for comparison only</summary>

The player who found the popsicle should still recognize that first route hours later. The colony can grow beyond direct control while the player retains the ability to step into a procession and change its course. The current build is a headless two-route simulation. The following milestones are proposals, not shipping features.

</details>

## When colony management begins

**Stage 1, A patch of grass, includes colony management.** The first scout finds food and leads a trip. Once workers can repeat it, the player decides what those deliveries build and where to spend attention. Keep the scout available throughout. This belongs in development phase 1. The [public skirmish draft](https://github.com/samcorcos/lawn-of-the-ants/pull/98) lets players assign gatherers and guards. It still hatches workers automatically. The [isolated colony trials](research/first-encounter.md#local-colony-trials) explore the next decisions.

**Who does the work today?** Try a standing order at the home nest. With a safe trail and food piling up, move two of eight workers from hauling to tending brood. Show the change in return trips and time to the next worker before committing. A red scout appears where the trail narrows. Pull those same two workers away to guard the bend, or leave them caring for brood and reroute the carriers? A change costs walking time. The player can take any one ant back under direct control, then release it to the colony. Preserve manual orders. Show the assigned and actual crews if a worker is still on the way.

**What should the colony raise next?** In Stage 2, The backyard, connect development phase 4, Investment, to the first daughter nest. Spend the next available brood budget on workers to keep home productive or on a future founder. Show which deliveries the parent nest will lose, when the commitment takes effect and what can still be canceled. The [founding review](https://github.com/samcorcos/lawn-of-the-ants/issues/104#issuecomment-7688146974) calls for separate trials. For black garden ants, let the new queen raise her first workers independently. For the red starter, first compare a second entrance with a separate nursery. Future specialized castes need species-specific evidence and a distinct job. A worker guarding a path is still a worker. Avoid giving every species a generic soldier option.

**Test before integration.** Compare the same yard with and without the standing order. A player should be able to predict what the next delivery buys, change priorities after a sighting and see a different outcome at home while still steering the scout. Reject a fixed split that works equally well against both a safe route and a threatened one. If the only benefit is fewer clicks, simplify the controls and drop the extra rule. Keep the first trail playable without opening a management screen. The [staffing review](https://github.com/samcorcos/lawn-of-the-ants/issues/96#issuecomment-7688146319) requested changes. Keep the revised trial separate until reviewed.

## Milestones

The first trail includes a rival. The later rivalry milestone asks whether both seats have credible counters. The player should still recognize the original route hours later.

| Milestone | Playable decision | What earns the next milestone |
| --- | --- | --- |
| The first trail | Lead the first trip, then decide how many workers keep hauling, tend brood or guard | A new player can explain what food buys, redirect a crew after spotting red and recover in the same yard |
| The flowerpot | Follow one worker, coordinate a crowd and survey the lawn | Follow the same worker and landmark from a photorealistic close-up through the tactical view to the 2D atlas and back. Compare [live play with and without the AR overlay](rendering.md#the-world-and-the-overlay) before scaling art production |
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

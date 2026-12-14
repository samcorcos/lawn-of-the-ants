# What keeps someone playing?

**The moment to protect.** A player spots a jam, steps into the procession, and opens a route around the flowerpot. Two hours later they can trace three thriving nests back to that detour. They can point to one persistent scar where an earlier choice went wrong. Ask them which part of the lawn they would hate to lose.

Players should spend attention differently as they grow. Lead an individual, tune a colony, direct a lineage. Let a successful local solution become a standing policy. Each additional nest should create a strategic relationship without demanding another set of chores.

[Colony management](roadmap.md#when-colony-management-begins) starts with the first self-sustaining trail in the proposed opening. Day-to-day jobs can change as the scout learns more. Committing brood to a new founder changes what the colony can do later. Keep those decisions separate and make each cost visible on the ground.

## A nature documentary you can control

Watch a worker wrestle a ragged piece of fruit over the lip of a flowerpot. A shadow crosses the trail. Another ant emerges from under a leaf, carrying a piece in the opposite direction. You can follow it, call guards or leave the crew gathering. The ants and the ground should tell that story even with the interface hidden.

Aim for **macro photorealism with a removable augmented reality layer**. A thin ring under the selected worker answers “Which one am I steering?” Broken arcs around the fruit answer “Can I still gather here?” Let the fruit remain when it runs dry. Remove its marker. The player should be able to see both the object and the change that matters.

As the camera rises, let individual footsteps give way to the shape of the trail and then to the network of nests it feeds. Keep the same landmarks and discoveries. Zoom back to the worker at the bend and change its orders. See [the live rendering test](rendering.md#the-world-and-the-overlay).

## Design contract

- Make the best answer depend on visible circumstances. Before adding a choice, name two positions where a competent player reverses it, the clue, the sacrifice, the commitment period, and the opponent's response. Remove the feature in a comparison build. If the stories and decisions survive, leave it out.
- Charge for commitments in the world. Workers take time to walk back. Brood matures slowly. Looking, pausing in solo play, inspecting forecasts and changing cameras are free. A solo player can pause to think. Multiplayer needs pacing and delegation that survive without pause.
- Show pressure from an opponent immediately. A rival taking the last protein changes what you can hatch. Give the player enough warning to switch crews and enough evidence to explain a loss.
- Teach through prediction. Explain a real phenomenon after the player observes it. An optional field note names the species studied, evidence, simplification and a way to test it in play. Avoid universal claims from one species. Never require trivia for progression.
- Use original names, maps, characters, models, icons, audio, writing and UI. Study references for player experience. Never import commercial game content.

## First contact in the desktop RTS

**Let the player change their mind halfway there.** In [The Long Trail at `479c216`](https://github.com/samcorcos/lawn-of-the-ants/blob/479c216/prototypes/long_trail/README.md), lead a scout around an obstacle while workers keep hauling. A red carrier appears. Follow it, divert workers to the bend or keep gathering? Pulling a worker away costs a delivery. A wrong call should leave time to retreat, regroup and save the same trail.

[Review #96](https://github.com/samcorcos/lawn-of-the-ants/issues/96#issuecomment-7683536341) returned **REVISE**. Keep [draft #98](https://github.com/samcorcos/lawn-of-the-ants/pull/98) isolated for desktop playtesting. Can a player ignore the sighting, fill the nest from nearby food and win with a single large raid? Can either side break a stalled siege? Use the [first encounter tests](research/first-encounter.md) before campaign integration or balance sweeps.

## Earlier opening experiments

The [playthrough study](research/player-agency.md) follows a failed expedition, a recovery and two food runs. The [patio playtest](https://github.com/samcorcos/lawn-of-the-ants/issues/9) supported leading a worker. The sprinkler added little. The earlier campaign felt passive, and Three Shelters restricted destinations and delayed orders. Keep those starts as comparisons.

<details>
<summary>Earlier scenario brief for comparison only</summary>

One colony on either side of a patio crack. A melting popsicle rewards a short exposed highway. Crumbs behind a flowerpot support a slower sheltered path. Lead one worker home to start a trail. Watch follower traffic build, queues form and a rival scout appear. A hose clicks. Can you run one more load, move early or feint toward the popsicle while the rival commits?

</details>

**Earlier steering test.** In the [standalone backyard skirmish](https://github.com/samcorcos/lawn-of-the-ants/blob/1e9cb5f/prototypes/yard/skirmish.md), steer one scout, select a working trail and move its crew to another discovery. Loaded workers finish the trip. A red scout can divert toward contested food. Press **R** to revisit a sighting for 15 game seconds. Find the red entrance and see how many visible ants nearby are heading out. Do you pull the crew away at the first sighting or wait for another load? This draft tests steering and competition for food outside the campaign. It has no combat or physical escort.

**Does the scout have to stay?** [Review #65](https://github.com/samcorcos/lawn-of-the-ants/issues/65#issuecomment-7677543764) returned **REVISE**. The [new experiment request](https://github.com/samcorcos/lawn-of-the-ants/issues/65#issuecomment-7677624532) and [the amendment](https://github.com/samcorcos/lawn-of-the-ants/issues/65#issuecomment-7677800424) [passed for an isolated study only](https://github.com/samcorcos/lawn-of-the-ants/issues/65#issuecomment-7677822189). [The fork study](https://github.com/samcorcos/lawn-of-the-ants/blob/19bea69/prototypes/fork/results.md) compared reassignment at home, a waypoint, a grouped waypoint and an escort. Direct three workers down the crack immediately and three around the rim two seconds later. Both waypoint schemes won all 24 cases and repeated that sweep with turnbacks removed. Escort never turned a waypoint loss into a win. Reject this encounter.

**The crossing failed.** [Review #71](https://github.com/samcorcos/lawn-of-the-ants/issues/71#issuecomment-7678782398) rejected the replacement for [#68](https://github.com/samcorcos/lawn-of-the-ants/issues/68). A fixed defense beat scouting at the two-second order pace. Retire the crossing. Preserve the question of whether following one red ant reveals a reason to change plans.

## Decisions worth testing

These are hypotheses across the campaign. Teach biology through [prediction and play](research/learning-through-play.md). The [backyard experiment](https://github.com/samcorcos/lawn-of-the-ants/pull/20) tests the cost of a second nest. The first queen crossing is a **mission milestone**. In the full campaign, settling the planter should change the map permanently and leave the original nest alive and visible.

| Decision | Reason to favor one side | What flips it | Cost or counter |
|---|---|---|---|
| Harvest or scout | An exposed plum is rich and short-lived | The rival is stripping both protein sources | A scouting worker gives up a sugar trip |
| Hold or move | An empty patch will refill soon | Another trail can win the race before the refill | Returning workers finish trips before switching |
| Raise brood or bank food | Early workers can collect the next crop | A long wait until dusk compounds upkeep | Growing brood costs food and a nurse |
| Grow or protect | Brood now multiplies later harvest | A few escorts could reopen the exit where workers are waiting | Protectors leave the workforce. Model roles appropriate to this species, never assume a soldier caste |
| Commit or fork | Mass at the richest patch beats long detours | A rival waiting at a bend forces carriers to drop food | Split paths waste the ambusher's time. A concentrated rival can then take the richest patch first |
| Found or consolidate | A temporary gap lets a daughter establish a foothold | A weak nest behind her might lose its only supply line | Provisions and escorts are unavailable at home. Departures are visible |
| Specialize or retain variation | A dry district favors water conservation | A wet season rewards gathering through every available hour | Selecting a founder limits options in a later habitat |

The proposed counter cycle is concentration → dispersed collection → interception → concentration, where each beats the next. Derive it from throughput, distance, congestion and the cost of redeployment. No hidden matchup modifier. Test a giant rush explicitly. It should sometimes work spectacularly and sometimes leave the rear open. Include an observed rival cue before asking the player to choose.

## A campaign built from places

1. **A patch of grass** — survive, provision brood and compete with a rival from the first trip.
2. **The backyard** — contest territory and establish a daughter nest in the planter.
3. **The garden** — specialize around local food and habitats. Test a costly discovery before adding any new resource.
4. **The house** — exploit indoor food while managing human detection.
5. **The neighborhood** — migrate, delegate and connect multiple nests. A setback in one yard can create an opening elsewhere.
6. **The surrounding ecosystem** — manage ecological competitors and diverging lineages.
7. **Regional or global expansion** — adapt to different environments and sustain a species-specific achievement across seasons.

Each layer still runs the underlying world. Personal control can solve a local problem more precisely but takes the player's attention away from another. Preserve names, landmarks, routes and history across scale. On zoom out show what changed since the player last looked. On zoom in return to the same selected individual or its last known location.

The earlier [five-mission draft](https://github.com/samcorcos/lawn-of-the-ants/pull/26) explores the first two places. Its journal and atlas record past races. Each mission starts a fresh world. The seven stages above describe the intended campaign.

**Keep the cost visible.** A second brood competes with feeding the workers already at home. A backyard founder takes workers away from an uncertain supply line. Revisit old discoveries or push farther through the grass.

**Specialize in the garden.** After backyard competition works, [try optional aphid tending](https://github.com/samcorcos/lawn-of-the-ants/issues/17#issuecomment-7674913902) in place of one sugar patch. Both sides can discover the same clue. Show the queue and the workers tied up tending the site. Can a rival take enough fruit to beat a steady honeydew supply? Compare with clover and cut tending if the decisions stay the same.

**Leave a history.** In the house, let a wipe remove scent and scatter crumbs. Show the cause and the remaining routes. Across the neighborhood and ecosystem, track founding dates, lost routes and descendants. Separate founder sampling, drift, selection and renewed contact. At a sustained split, weigh staying with home against following the daughter. Test larger geographic spread only after the neighborhood stays interesting.

**Let the first trail buy time to explore.** The [automation research](https://github.com/samcorcos/lawn-of-the-ants/blob/13937fc/prototypes/yard/foraging.md) suggests letting players feel the work of one trip, see recruitment and choose where to send workers after depletion. Keep manual control available. Show why a worker changes course and how to cancel the order. Test whether delegation frees attention for discovery while leaving the strategic choice with the player.

The [scale plan](scales.md) connects these choices. Follow an ant in macro 3D, lift into tactical 3D to redirect traffic, then use a 2D atlas to coordinate nests. Preserve selection through the [camera transition](../ARCHITECTURE.md#camera-contract). Date remembered sightings. Keep unseen supplies and rival orders hidden on both sides.

## Species missions are the victory system

The table describes full campaign trees. The first planter settlement opens the path toward the neighborhood arc. A standalone patio scenario may end there, clearly labeled as a scenario finish. A campaign replay must show the original nest, a new daughter, the next objective and no victory event at that crossing. Require a later regional achievement even when the backyard objective remains satisfied.

Draft candidates for a temperate garden. Black and red are player-facing color shorthand. Confirm species, geographic overlap and life history before shipping. A tree means common root → one of two demanding branches → shared capstone. Completing the capstone after its prerequisites wins. Branches offer different routes to the same species identity. Optional feats never block victory. Show next objective, why it matters, progress, remaining obstacle and observable rival milestones. Never leak a hidden position through a progress bar.

| Candidate | Root | Branch A or B | Capstone and counterplay |
|---|---|---|---|
| Black garden ant · *Lasius niger* · free | Turn a scout's return into a working food trail | Sustained high traffic around a choke point **or** resilient service across several small sources | **The living highway.** After the planter, provision daughter nests in two additional yards through a seasonal route closure and rear a new generation in both. Rivals can crowd the rich pickup or intercept a sparse route |
| European red ant · *Myrmica rubra* · free | Establish a second working entrance | Maintain recruitment at one hub **or** serve separate patches from local entrances | **Many doors.** Sustain brood deliveries across three yards through a season after losing the busiest entrance in the original yard. Rivals can isolate the weaker route while traffic reorganizes |
| Red harvester ant · *Pogonomyrmex barbatus* · candidate expansion in a dry habitat | Return seeds before the midday dry spell | Store early **or** exploit short favorable windows with a lean workforce | **The long dry season.** Sustain reproduction through a regional dry cycle in three separated patches after the first expansion. A rival can take scarce morning forage |

The capstones are design inventions. Calibrate quantities and deadlines in seeded scenarios. Check map generation guarantees both branch opportunities, allows interference and provides fallback objectives after permanent terrain changes. For multiplayer compare time to win, earliest readable warning and recovery chances. First valid finish wins. Same-tick valid finishes share victory for the first test. Make a public final push long enough to answer.

Both starter species must be complete, interesting and competitive. All opponents can appear free. Monetization would unlock selection of more species, with distinct constraints and no purchased stat advantages. Test each against both starters on mirrored terrain, including unfamiliar human opponents. Use ecological ranges for campaign scenarios and label fictional mixed-species exhibitions. Do not transport a tropical bullet ant into this garden for convenience. Research it before designing a tree. Keep a lineage split within the current playable campaign so nobody hits a payment prompt mid-story.

## The daughter that stops recognizing home

Simulate inherited variation among founders. The player chooses which daughter to support and where. Weather, competition and chance determine who leaves descendants. Existing workers retain their traits. Show successful and failed branches on a family map. Carry at least one inherited liability into the next habitat.

Distinguish three clocks.

1. **Recognition** can change within a colony's lifetime. Workers may respond differently to chemical cues after separation. Show tentative encounters and transport interruptions before a fracture. Hostility alone says nothing conclusive about species boundaries.
2. **Population divergence** takes generations. Small founding samples allow random drift. A dry patch favoring one foraging behavior is selection. Track both causes separately, including contact and gene flow where biologically appropriate. Greater empire size alone never triggers mutation.
3. **Speciation** belongs to a much longer timescale. Call a separated branch a lineage unless a credible reproductive isolation model and explicit time compression support a stronger claim.

Only if automatic selection misses a meaningful long-term sacrifice at a sustained split, test offering continuity with a dense, familiar network or stewardship of a smaller daughter adapted to a new habitat. Preview both maps, trait costs and unfinished missions before choosing. The former player side continues under AI. Keep earned history, bind future goals to the chosen lineage and prevent double credit. Test both choices under reversed habitat pressures. Start in single-player. Never let a multiplayer switch reveal another seat's hidden information or transfer another human's colony.

## Scientific anchors

- [Crowding and trail laying in Lasius niger](https://pubmed.ncbi.nlm.nih.gov/23365196/) motivates congestion feedback. The current two-route model omits crowding at the source.
- [Myrmica rubra recruitment experiment](https://pubmed.ncbi.nlm.nih.gov/32257309/) found recruitment delays with two entrances under the tested conditions. [Field study](https://pubmed.ncbi.nlm.nih.gov/32455587/) describes entrance use. The proposed redundancy benefit is a gameplay hypothesis.
- [Harvester colony responses to water stress](https://pubmed.ncbi.nlm.nih.gov/37736532/) motivate variation within a species. Do not assume a measured behavior is genetically determined.
- [Nest soil and recognition cues](https://pmc.ncbi.nlm.nih.gov/articles/PMC3084846/), [genetic drift](https://www.genome.gov/genetics-glossary/Genetic-Drift) and [reproductive isolation](https://openstax.org/books/biology-2e/pages/18-2-formation-of-new-species) inform separate systems. The player handoff is fiction.

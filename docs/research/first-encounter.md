# The first encounter

**December 13 desktop playtest · failed.** A player reported a 1:02 loss in Three Shelters, poor pathing, unclear sidebar controls and passive play. The first RTS milestone remains open. Preserve [Frontier](https://github.com/samcorcos/lawn-of-the-ants/pull/83) for comparisons. Stop tuning shelter races and leave them out of the campaign.

## Current desktop playtest · The Long Trail

[Draft #98 at `479c216`](https://github.com/samcorcos/lawn-of-the-ants/blob/479c216/prototypes/long_trail/README.md) is a standalone match. Start at home, explore while workers haul food and try to take the rival entrance without losing yours. Keep the same yard through a retreat. The earlier [crossing failed review](https://github.com/samcorcos/lawn-of-the-ants/issues/71#issuecomment-7678782398) because a player could defend it blind.

**Second failed opening.** A player could start trails but could not explain why to collect food, when combat began or how to progress. One desktop layout showed the values 16 and 44 without the words “ants” and “food”. The player expected to manage a growing colony. This standalone match auto-spends food and never hands over brood decisions. The [management proposal](../roadmap.md#when-colony-management-begins) separates assigning the current workforce from committing resources to future offspring. Neither proposed system has passed review.

[Escort commands at `334e5a9`](https://github.com/samcorcos/lawn-of-the-ants/blob/334e5a9/prototypes/long_trail/escort.cjs) let the scout keep exploring while a selected escort attacks or retreats. The scout can outrun all six followers. In the automated Wild encounter, stopping let a follower engage without an attack click. The [recovery comparison](https://github.com/samcorcos/lawn-of-the-ants/blob/23b15da/prototypes/long_trail/recovery.cjs) lost all five raiders when they pressed on. Retreat saved all five. From that same regrouped position, just two of the five survived to the first delivery alone. Sending guards saved all five at the cost of one guard. This shows a local tradeoff. It does not show that the player needs to leave home.

[Independent review #96](https://github.com/samcorcos/lawn-of-the-ants/issues/96#issuecomment-7683536341) returned **REVISE**. The five home patches can supply 156 food. Growing from nine ants to 28 without losses costs only 57. That leaves little incentive to contest the center. Near an entrance, a free emergency worker can repeatedly interrupt a small attacking group. Food exhaustion alone may leave both nests standing. These are risks from [reading the rules](https://github.com/samcorcos/lawn-of-the-ants/blob/1c98092/prototypes/long_trail/game.rs), not measured frequencies.

[Reported examples](https://github.com/samcorcos/lawn-of-the-ants/issues/96#issuecomment-7683441359) include a Quiet win at 4:19 after waiting 82 seconds for the nest to fill, a Wild command replay win at 2:34 and an idle loss at 5:27. They do not establish competitive balance or enjoyment.

The [follow-up review](https://github.com/samcorcos/lawn-of-the-ants/issues/96#issuecomment-7684273351) checked independent steering, idle-only food orders, visible carriers and remembered sightings against the code. Food, combat and respawn rules remain unchanged. The [small-party probe](https://github.com/samcorcos/lawn-of-the-ants/issues/99) replayed 38 orders with 425 matching browser samples. The closest attacker reached 206.57 pixels from the entrance, outside the 125-pixel siege radius. A flat health reading during this approach says nothing about repeated interruptions inside siege range. Losing sight of the entrance leaves its condition unknown.

[The revised HUD](https://github.com/samcorcos/lawn-of-the-ants/blob/479c216/prototypes/long_trail/mission.cjs) keeps the victory condition and count labels visible, shows the cost of a new worker and hides rival health in fog. Browser checks cover desktop widths from 520 to 1440 pixels. Only a fresh playtest can tell us whether the goal makes sense or pursuing it is interesting.

**One scarcity check.** Replay the [Wild attack orders](https://github.com/samcorcos/lawn-of-the-ants/blob/1c98092/prototypes/long_trail/match.cjs) on seed 2026. Change only the five mirrored starting stocks in game.rs from 16, 13, 28, 23, 25 to 4, 4, 5, 4, 4 before the initial observation. This cuts each side from 156 food to 30. At 100 seconds the attacking colony fielded 14 ants instead of 20. Red had already brought home 26 food from the center. The original attack won at 2:34. The reduced match remained unresolved after 8:20. Two late orders had no workers to command. The fixed player orders never harvested the center, so the comparison leaves open how a player would adapt. Keep the original stocks for now.

**What happened to five attackers.** In one scripted offline Chrome playthrough on Wild 2026 at `e6213e8`, the player started clover and fly trails and steered the scout around the planter. The entrance appeared at tick 505 with full health. After ordering the scout home, the player sent workers 1, 2, 4, 7 and 9 at tick 511. The entrance went out of sight a tick later. One worker went south and died first. The other four came within 366 world pixels of the entrance before the last died at tick 1535. None reached the 125-pixel siege radius. This was a failed approach. It leaves the question of repeated interruption at the entrance open.

**Next observation.** Watch one uncoached Wild match. Record when the player first moves beyond x = 1500, what a visible carrier or scout makes them change, whether they feel obliged to wait for 28 ants and what happens to a four-to-six-ant probe. Can they regroup if the scout falls? If waiting wins too easily, compare the same opening with a player free to redirect workers toward the center. If attacks stall, check whether emergency workers can hold off an entire group indefinitely. Revisit both risks before campaign integration or broad simulation sweeps.

## What went wrong in Three Shelters

We asked whether scouting changed the best order in a prepared situation. We skipped the earlier question of whether it feels good to find something, turn around and bring help. Our [playthrough notes](player-agency.md) already called out the value of a failed expedition that leaves the player better informed for the return trip. Our opening ends the game there.

I checked the offline build with engine fingerprint 2492398085 in Chromium. At 1440×900, First Contact with rival 8 showed 45 buttons including 33 in the sidebar. This counts disabled buttons with visible centers. The selected scout was at Center, the nest was offscreen, and the other six workers were already assigned. A first-time player had to decode a running economy before seeing how it formed.

| First Contact rival | End with no player orders | Simulated time after handoff |
| --- | --- | --- |
| 5 | 0:50 | 26 s |
| 0, 4, 8 | 1:02 | 38 s |
| 1, 6, 7 | 1:12 | 48 s |

Reproduce in that build by selecting each rival on map 5, gap 360, opening 1. Start at tick 720 and step with Wait until the result. The end clock includes 24 seconds of preplayed orders. Supply Run and Second Wave start at zero and end without intervention at 1:04 and 1:02. The screenshot alone cannot identify a field, actions or actual time spent playing. The idle tests measure the pressure built into the starts.

- [Commands](https://github.com/samcorcos/lawn-of-the-ants/blob/4ea0d9e/prototypes/frontier/play.js) share one pending slot per two seconds. Asking the scout to move can overwrite a party deployment. Workers can deploy to shelters or return to foraging. A click on open ground cannot put them between the nest and the rival.
- [Travel](https://github.com/samcorcos/lawn-of-the-ants/blob/4ea0d9e/prototypes/frontier/labor.rs) advances along a straight line to one exact point. Parties can stack there. [The renderer](https://github.com/samcorcos/lawn-of-the-ants/blob/4ea0d9e/prototypes/frontier/actors.js) fans them apart for selection. In Second Wave at overview a forager near North appeared about 106 world units from its pickup at tick 840. Interpolating frames cannot create space for a worker to pass another.
- The scoreboard rewards a second hatch. Following a red carrier to learn where it lives can cost attention without changing the outcome. More time on that clock leaves this incentive intact.

## Tests for the opening

**A stationary lookout defeats the active scouting hypothesis in this setup.** The [paired pot experiment](../../prototypes/pot_first_contact/README.md) in [#102](https://github.com/samcorcos/lawn-of-the-ants/pull/102) compares two fields with the same public history up to one loaded rival at tick 203. In one field, more rivals arrive. A scout already posted at the bend sees two by tick 330. With the fallback limited to the home patch, redirecting the next haul after a delay of one to two seconds wins both scenarios. Moving to investigate adds no necessary information. Let workers use the northern food and simply staying on the original route until depletion wins both as well.

All nine checks passed on master at `31faee3`. The study uses different sight, terrain and worker counts from The Long Trail and has no combat. Its `ScoutThenAct` policy waits at a fixed post. The next playtest needs to establish whether following a rival reveals anything useful that working ants would miss.

Start with a selected ant at the entrance. Let the player find food around a chipped pot, lead workers back and see the procession repeat without further orders. A lone red crosses the trail. The player can follow it around the pot to find out what else is coming, bring help to the bend, or keep hauling. Pulling a worker away costs its next trip. If the player misreads the threat, leave enough colony and information to regroup and try again in the same yard.

Keep a selection ring, destination feedback and one current intention. Put actions on the ground or the selected group. Hide the economic breakdown until requested. Leave compulsory brood payments, named capture points and countdown victory out. Keep the release target of realistic moving ants and desktop tactical 3D. Use one recognizable landmark with physical edges in the actual playable view before expanding the art library.

| Test in order | What must be demonstrated | What should stop the next step |
| --- | --- | --- |
| 1. Steering | Use [Yard](https://github.com/samcorcos/lawn-of-the-ants/blob/e27bae8/prototypes/yard/client.js) as a reference for per-tick steering and Frontier for individual picking. Select a group, send it to open ground and change the scout's course immediately. Stop, reverse and retarget mid-trip. | Any unrelated order disappears. The marker and body disagree. Measure visible acknowledgement by the next rendered frame and accepted movement on the next eligible simulation tick. |
| 2. Movement | Repeat with one, six and a crowd. Go around both sides of the pot, through a gap and against returning carriers. Watch at normal speed, then examine frames and repeat the same commands under both cameras. | Cutting through scenery, snapping, persistent stacking, feet sliding while planted, a stuck follower, or camera-dependent results. Keep the camera on an identifiable worker through a reversal. |
| 3. First contact | Compare two similar first sightings. In one, help is nearby. In the other, red is isolated. Check the sighting, arrival time, trips lost and recovery in the same world. Compare against always escorting, doing nothing and a blind rush. | A fixed response earns the same outcome in both, or the only useful response requires prior knowledge. Keep new encounter rules out until the comparison earns them. |
| 4. Human play | Give an unfamiliar player the same build without a guide. Watch for discovery, voluntary changes of plan, understanding why a loss occurred and a self-directed second attempt. Ask what they wanted to do when red appeared. | A player manages the sidebar, waits for the result or cannot recover. Report confusion and abandonment. A script cannot validate enjoyment. |

One integrator owns the playable scene. Movement, input, camera and independent evaluation can proceed in parallel against the same recorded inputs. Compare changes in that scene before batch simulations. Keep the old field for regression evidence. Resume campaign, colony automation, broader species production and multiplayer expansion once the opening works. The seven-stage vision is unchanged.


## Local colony trials

These are offline working builds outside [#98](https://github.com/samcorcos/lawn-of-the-ants/pull/98). Public code and campaign progress are unchanged. The loss of agency in earlier playtests prompted these experiments.

**First Colony, rules 4.** The scout makes one trip. Two workers can repeat it. A worker tending brood or digging a chamber gives up foraging and defense. Recall pauses the job. The three nearby sources provide 37 food. A lossless daughter costs at least 46 including workers and chambers. Finding both smaller flank caches brings the total to 54. Compare that quieter route with holding a contested crossing. A [single scripted Wild run](https://github.com/samcorcos/lawn-of-the-ants/issues/96#issuecomment-7687794784) reached maturity at 4:45. That leaves the fixed opening and mass attack objections open.

**Two Nests, rules 5.** The same yard continues at maturity. Three workers leave with provisions. A shorter trip to local food can justify losing nurses at home. A direct order to return a worker counts toward home defense only after arrival. Raising three workers locally with three stationed at home finishes this scenario. The rival can contest the trail and destroy home but cannot found its own daughter. Both colors shared workers. The subsequent founding review challenged that assumption.

On Wild 2026 the first clash checkpoint showed three rivals at tick 3060. The player could send three nurses south at tick 9370, leaving zero workers stationed at the entrance. With no further orders the scenario finished at tick 11559 (6:25 at 30 Hz). Existing carriers eventually came home. Saves restored the same player view en route and after arrival. These are local scripted observations from the engine with SHA-256 `3c395a7dbcb0819b73fdacc76d85a1f108776acd85be01654eec561bbee537f2`. A local hash identifies the experiment but does not make it publicly reproducible.

**What would change the decision?** Compare an empty crossing with an observed patrol at the same site. Can the player explain why to send nurses now, keep raising workers or scout the other rim? Check whether the shorter route still matters if the new nest only stores food. Compare with the [founding conditions](https://github.com/samcorcos/lawn-of-the-ants/issues/22) before any campaign integration. Do not add busywork solely to interrupt a well defended, automated route.


### Rim Race, rules 6

**What changed.** A scout can leave one trail with a standing crew target. The nest sends idle workers one at a time, holds one back and stops replacing haulers after two losses within 20 seconds. A player can call the indoor staff into a home fight, pausing their work. A second chamber is optional. Red pays the same costs to raise a queen and can win the settlement race. A visible worker carrying provisions gives away a transfer. A sighting of a nursery records its location, observed births and age. Scouting elsewhere leaves that report stale.

**What the scripts showed.** On Wild yard 2026 at 30 Hz, the founding choice arrived at tick 10722. The southern patch was empty. A party sent immediately delivered two of three provisions. No further orders followed. Red won in the north at tick 19973. Replaying to the same decision, the player scouted north, saw 56 loads and a red carrier, then settled there. Black won at tick 13221. The ceiling on this result matters. The position changed the best known destination, but one successful departure still carried the nursery through to the finish. The test does not establish whether the player can read the danger or whether intervention after departure is worthwhile.

**The cheaper alternative.** A one-chamber attack with 15 workers at 1:42 won without losing a single attacker before the defense revision. Wild now holds back on queen care after spotting an intruder and can recall its own outdoor workers and indoor staff when it sees a group. The same orders still won around 3:04, with losses rising from two before departure to eleven overall. Fierce had repelled that order sequence at 5:48. That comparison uses one recorded command sequence. The opposing workforce and encounters differ. Keep a rush viable and find a visible reason to change course before the player commits.

**Same yard, different budget.** The [staffing review](https://github.com/samcorcos/lawn-of-the-ants/issues/96#issuecomment-7688146319) challenged the fixed chamber requirement and the safe route. Six extra workers, one chamber and the queen now cost at least 41 food. The nearby sources yield 37. The outer edges bring this to 54 on lush yards and 40 on lean yards. Replay yard keeps the rocks, routes and entrance fixed. On the lean setting the attack tape had delivered 37 food at 1:42 instead of 47. Fourteen attackers went out instead of fifteen. None still had an attack order at 6:00 and Red had survived. This compares identical inputs, not identical forces. The script did not adapt to the leaner edges.

**One trail, two staffing choices.** On the settlement approach, stop giving manual orders after 2:15. With a standing target of three, the nest had delivered 67 food and lost 11 ants by 6:00. Without replacements, it delivered 61 and lost ten. Two quick losses halted automatic staffing at 4:12. Neither approach had paid for a queen. The open question is whether a player sees the danger in time to escort or reroute that crew.

**Species boundary.** The [founding review](https://github.com/samcorcos/lawn-of-the-ants/issues/104#issuecomment-7688146974) rejected teaching both starters through one shared workforce. Black and Red here are team colors only. For the black garden ant proposal, test an independently founding queen that raises the first workers from reserves. For the red starter, compare a second entrance to a separate nursery with workers moving between sites. Keep the shorter food route only if it changes a decision before adding a second nursery.

Local browser engine SHA-256 is `1a46aacbedd70080dbad1993187bffb94d771763f030f06d2f422952bfb6d4ad`. This identifies a local artifact. This documentation change does not publish the engine or advance campaign progress.

### Rim Race, rules 7

The [independent review](https://github.com/samcorcos/lawn-of-the-ants/issues/96#issuecomment-7688559753) requested a comparison with five workers who already have jobs. One correction matters. In the earlier Two fronts run, the order sent five idle workers **north to the landing approach**. It provided no evidence that five guards permanently stationed at home were necessary. The trial is excluded from draft #98. The following observations come from scripted desktop play with the local browser engine `aaee9c7cfcdead6e2c8dba050f600c8945cda52b1632174abc24f550596f9057`.

**Seeing the scout changes the route.** On Wild yard 2026, Red recalls patrols after spotting an intruder near the entrance. The direct attack with 15 workers at 1:42 won under rules 6. The same orders under rules 7 left Black with two ants at 3:00. Moving north of the entrance and regrouping before attacking at 2:11 won at 2:59 with nine ants left. The player sees a dated group sighting at the entrance. The size of the hidden army remains unknown.

**Saving a guard.** On Lean Wild 2026 at tick 11207, two red ants fought one guard as five outbound workers headed for the northern plum. Home stayed at full health in every case.

| Order for those workers | Observed result |
| --- | --- |
| Keep hauling | The guard died. Black won at tick 13482 with seven ants. |
| Guard the approach for four seconds, then resume hauling | The guard survived. Black won at tick 13351 with 17 ants. |
| Cover the landing | Black won at tick 13351 with 16 ants. |
| Stay at home | The new nest had one hatch after three minutes. |

**When home looks clear.** At tick 11122 a red carrier was visible in the north. No raider was visible near home yet. Sending five to cover the north won at 13296. Leaving them guarding home lost at 22009. A raid became visible about a second and a half after the decision. At tick 11347 both choices won. The result depends on timing and the five were initially free in this second comparison.

**Still unresolved.** A temporary defense can preserve workers. Neither comparison shows a case where a long home defense is necessary. Both short responses won and a player may have little reason to care about surviving workers unless they continue in the same yard. Check whether a player recognizes the threatened worker and chooses to intervene. Compare the opening against one without a compulsory first excavation before committing to that chore. Keep both starter species separate from the fictional shared nursery.

### Rim Race, rules 8 and 9

**Local implementation.** [Rules 8](https://github.com/samcorcos/lawn-of-the-ants/issues/96#issuecomment-7689100188) made the third hatch a transition in the full yard. With three workers stationed at home, local production can continue. Only losing an original entrance ends the match. Both colonies keep their food, workers and orders. The earlier short race remains a comparison. A lost hauler leaves a vacancy. The player can queue one discovered source for an existing crew.

**What the first route bought.** In one opening, scheduling the fly after clover delivered 20 food by 46 seconds and 23 by 87 seconds. Scheduling the more distant plum instead delivered 18 and 28. We still lack a concrete reason to need the extra two food early. In the latest opening a visible red scout near the queued fly offers a chance to send two idle guards, cancel the next stop or take the risk. Protection and inaction both delivered 13 by 42 seconds in a separate opening. An alert alone does not establish a useful decision.

**A strong colony could win too easily.** The [rules 8 verdict](https://github.com/samcorcos/lawn-of-the-ants/issues/96#issuecomment-7689118842) was **REVISE**. From 17 ants after saving the guard, one scouting run and a direct attack won at tick 15827 with 20 living. The local rules 9 response lets Red remember a forward nursery only after seeing it. Red can guard a known food patch beside that nursery and keep workers at home to recover. Patrols can resume raiding after seeing that the patch ran out. No free units. No knowledge of hidden depletion.

**What changed in play.** Scripted desktop inputs and local WebAssembly playback on Lean Wild 2026. Engine SHA-256 `26e258bf180ada765d9c46cab306d2e1662a02e997676ee8a76064d0fbfbe6c7`. Times below are simulation ticks at 30 Hz. The trial is isolated from the campaign and draft #98.

| Starting decision | Outcome on this opening |
| --- | --- |
| Ignore the raid at tick 11207 | At 13482 Black had six ants and one local hatch. Without orders Red captured home at 20567. |
| Cover the landing five seconds into the raid | Black established the new nest at 13410 with 15 living. Waiting ten seconds instead left 11 at 13480. |
| Recover the six-ant colony | Scouting edge food and transferring provisions enabled a third hatch at 15813 with eight alive. Both pantries were empty. Winning from here remains open. |
| Divert the workers to defend home for four seconds, resume hauling, then scout east | Reached the third hatch with 17 at 13351. Sent the surface workers at Red at 14011. At 18811 there was no victory and only eight remained. |
| Start at the same tick 14011. Guard the east approach to the north plum for 20 seconds, then attack | Black won at 15953 with 15 alive. Waiting in place for 20 seconds before attacking instead left five at 19411. |

**Counterexample.** Waiting 30 seconds in place also won. At 40 seconds, protecting the approach with half the free fighters before regrouping won with 17 survivors, committing the entire surface force left 13 and waiting in place failed to win by 20011. This one yard is timing-sensitive. It does not establish general strength or prove a player can predict the tradeoff.

**What a player can see.** The scout can follow one visible carrier until it unloads or leaves the scout’s own sight. Guards can catch it. Steering or retreat cancels the order. The map separates live ground from remembered ground. A mixed selection reports the cost of sending haulers with the group. Splitting the party changes only selection, so other workers keep their assignments.

**Open human checks.** Which sighting changes the player's order? Can someone recover a damaged colony without instructions? Does the player care about losses after winning the short race? Ask after play. Keep the original rules 8 comparison available. Retain the separate excavation removal test and the question of whether scheduled routes reduce attention to risk. No sign-off on the campaign, balance or species biology.

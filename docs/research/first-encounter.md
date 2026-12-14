# The first encounter

**December 13 desktop playtest · failed.** A player reported a 1:02 loss in Three Shelters, poor pathing, unclear sidebar controls and passive play. The first RTS milestone remains open. Preserve [Frontier](https://github.com/samcorcos/lawn-of-the-ants/pull/83) for comparisons. Stop tuning shelter races and leave them out of the campaign.

## Current desktop playtest · The Long Trail

[Draft #98 at `6beb3f9`](https://github.com/samcorcos/lawn-of-the-ants/blob/6beb3f9/prototypes/long_trail/README.md) is a standalone match. Start at home, explore while workers haul food and try to take the rival entrance without losing yours. Keep the same yard through a retreat. The earlier [crossing failed review](https://github.com/samcorcos/lawn-of-the-ants/issues/71#issuecomment-7678782398) because a player could defend it blind.

[Independent review #96](https://github.com/samcorcos/lawn-of-the-ants/issues/96#issuecomment-7683536341) returned **REVISE**. The five home patches can supply 156 food. Growing from nine ants to 28 without losses costs only 57. That leaves little incentive to contest the center. Near an entrance, a free emergency worker can repeatedly interrupt a small attacking group. Food exhaustion alone may leave both nests standing. These are risks from [reading the rules](https://github.com/samcorcos/lawn-of-the-ants/blob/1c98092/prototypes/long_trail/game.rs), not measured frequencies.

[Reported examples](https://github.com/samcorcos/lawn-of-the-ants/issues/96#issuecomment-7683441359) include a Quiet win at 4:19 after waiting 82 seconds for the nest to fill, a Wild command replay win at 2:34 and an idle loss at 5:27. They do not establish competitive balance or enjoyment.

The [follow-up review](https://github.com/samcorcos/lawn-of-the-ants/issues/96#issuecomment-7684273351) checked independent steering, idle-only food orders, visible carriers and remembered sightings against the code. Food, combat and respawn rules remain unchanged. The [small-party test](https://github.com/samcorcos/lawn-of-the-ants/issues/99) asks whether attackers can stay in range without making progress. Losing sight of the entrance leaves its condition unknown.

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

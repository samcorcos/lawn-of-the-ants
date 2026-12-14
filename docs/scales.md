# From one ant to a world

These are design proposals. First earn the player's attention in a real-time contest between two colonies over one patch of grass. The eventual 4X game lets players explore, expand, exploit resources and defeat rivals while retaining direct control of a worker. Completing the species mission tree wins the campaign.

## First playable target

One red ant crosses your food trail. An entrance lies somewhere beyond the bend. Lead the scout forward to check for a larger force, pull nearby workers off a productive trail or wait and risk meeting the rival alone. Fall back to your group and see whether the loaded workers make it home. Both colonies can change course. [Review #71](https://github.com/samcorcos/lawn-of-the-ants/issues/71#issuecomment-7678782398) rejected a crossing where blind defense already won. In [The Long Trail](https://github.com/samcorcos/lawn-of-the-ants/pull/98), ask whether the threat justifies missing several deliveries. [Review #96](https://github.com/samcorcos/lawn-of-the-ants/issues/96#issuecomment-7683536341) returned **REVISE** at `1c98092`. Keep this one desktop yard isolated until a player has a reason to act before the nest fills and can recover from a failed raid. Follow the [first encounter tests](research/first-encounter.md) before expanding the campaign.

Frame the scene like macro photography. Give the 3D worker weight through planted feet, moving antennae, contact shadows and a load that clears the ground. Keep the crossing in focus as the distant lawn softens. Select with a click or cycle by keyboard. A restrained glow and distinct outline identify the worker against soil and leaves. Right-click or confirm a destination, steer directly, cancel, follow or pull back. Show the accepted path immediately. Explain a blocked order at the obstruction.

Before expanding scope, ask five newcomers to select a moving carrier, reroute it and find it again from above. Aim for four unaided successes. Reverse the rival's commitment on the same terrain. Players should spot the cue, change plans and explain what they gave up. Reject a contest settled by faster clicking or a camera that hides the decisive encounter.

## What changes with distance

Each view answers a question about the same running world. Drill down freely from any report to its place, trail and worker. If the worker died, show its last recorded location. Preserve dated sightings and fog of war.

| View | Decision and cost | Visible evidence and continuing activity | Test |
| --- | --- | --- | --- |
| Colony | Guard the entrance or send another gathering party. | Watch departures and waiting loads while rivals gather. | Move the threat away. Keeping the guard should now cost more than it saves. |
| Economy | Feed new brood or keep reserves for lean trips. | Trace pantry changes to deliveries while upkeep continues. | Delay returns. Reject growth if it always pays immediately. |
| Logistics | Concentrate carriers or leave capacity on a detour. | Queues grow while loaded workers finish their trips. | Block the shortcut. Check when the detour pays for itself and account for every load. |
| Territory | Provision a daughter or reinforce home. | Mark departures and thinly served routes while rivals expand. | Change travel time alone. Require viable reasons to stay and to leave. |
| Lineage | Back the established network or a daughter with different liabilities. | Inspect family history and unfinished goals. The other branch keeps competing. | Reverse habitat pressure. Reject automatic upgrades or duplicated progress. |
| Region and globe | Rescue a distant foothold or consolidate nearby. | Follow dated distress reports as local seasons and conflicts continue. | Recover the original nest from the world map. Defer global play if distance adds only waiting. |

## Spend attention deliberately

Start with manual orders. Let players build repeatable routines from local cues, such as sending fewer recruits when a pickup backs up. Show the triggering observation, the workers committed and how to cancel. Check each proposed behavior against evidence for the chosen species. Compare against manual play at equal order intervals. Keep a routine if it frees time to scout yet can plausibly need correction.

Offer optional battle delegation. Autoresolve runs the same simulation under a visible policy while the player looks elsewhere. Send an alert when the retreat condition fires. Allow intervention at the current tick. Replay identical commands watched and unattended. Require matching casualties, cargo, positions and world hashes. Reject hidden bonuses, rerolls and frozen fronts.

Consider termites later only if independent research supports a distinct strategic problem.

Regional play must stand on its own. The [optional shared frontier](shared-world.md) would let the player enter a persistent region after mastering a private backyard, while keeping the home location and campaign safe.

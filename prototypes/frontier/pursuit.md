# Can a trail lead back to red?

Run `node pursuit.test.cjs` after building the desktop WASM. This compares two practiced openings against Mobile at spacing 560, using public observations every tick. The test keeps the harvest, worker assignments, payments and rescue orders fixed. Only the scout's route changes.

**Watch the food.** Use the [desktop openings](PLAY.md). On Supply Run, send the scout back to Center at tick 840 (4:32 left). On Second Wave, stay near North. A worker reaches a larva patch and the visible stock drops by four. At tick 960 (4:28 left), extend its observed path east toward the far eighth of the field. The aim points come from measured movement, before either entrance is known.

| Opening | Stock change | Scout aim | Entrance discovered | Signal to turn back |
| --- | --- | --- | --- | --- |
| Supply Run | 16 to 12 at tick 908 | (3150, 1800) | (3000, 1710) at 1131 | Westbound departure at 1355. Scout South at 1380. |
| Second Wave | 20 to 16 at tick 916 | (3150, 700) | (3000, 690) at 1114 | Westbound departure at 1259. Scout North at 1320. |

On Second Wave a single nearby position can be followed every tick from the patch to the entrance at 1258. On Supply Run two paths cross at 1111. The individual track ends there, even though both workers are visible. The entrance is discovered independently 20 ticks later. Workers have no public persistent IDs. The test stops tracking on a gap, crossing or merge.

**What the trip buys.** After both sites are funded, follow the westbound departure. In both trials the scout sees 45 pixels of travel 207 ticks (6.9 seconds) before the parked view first contains a worker at the matching position. Staying at the nest instead loses the trail after 73 ticks. Returning preserves continuous observations through the end of Supply Run or just before the group merges at North in Second Wave. Heading alone cannot establish a destination.

The trip charts two extra food patches. It costs three extra commands and 3.1 seconds without South in sight on Supply Run, two commands and 1.7 seconds without North on Second Wave. Parking at the flank, watching food, staying at the nest and following back all win with identical time and stores on each map (1680 ticks and 15 sugar on Supply Run, 2199 ticks and 11 sugar on Second Wave). Earlier notice is useful for planning. These two examples do not demonstrate a better outcome or justify requiring pursuit.

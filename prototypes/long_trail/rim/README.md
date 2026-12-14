# Lawn of the Ants · Rim Race

An isolated desktop experiment for #97. The design review in #96 remains open. Grow a second nest before Red does, or lead an attack on its entrance. This yard starts with a scout and five workers. It keeps running while you change camera or manage either nest. Space pauses for orders. Use a recent desktop browser with WebAssembly. The ant renderer uses WebGL 2 with a Canvas fallback. Playtested in desktop Chrome.

## Play

Open **Rim-Race.html**. Click the clover once. Once you carry a load back, C sends up to two idle workers to repeat the trip. Use N to see the queen and staff the nursery. Send a nurse to spend 3 food per worker or save 5 food for a chamber. A digger reserves the next five food ahead of unfed brood. When the choice is affordable, the gold control in the nursery moves the digger to brood care. At capacity, move a nurse to excavation. Pull anyone back without losing completed work.

WASD scouts ahead. E calls two nearby idle workers. Repeat for up to six. Q releases two to the nearest known food. Shift + Q releases them all. Click ground with the scout to move at escort pace or use WASD to run ahead. G selects the escort. Right-click a position to guard it or a rival to attack. Combat starts on contact. R retreats. T shows the most urgent visible threat or the last observation, M toggles the map and H looks home. Esc opens the field guide and save controls.

The nest can keep one trail staffed. Set the number of haulers and click **Keep hauling**. It replaces missing workers one by one while keeping one idle at the entrance. A second loss within 20 seconds stops replacements. Defend the route and resume them, or change trails. Stopping replacements leaves your existing crew at work. When intruders appear at home, V sends nurses and diggers out to fight. Put them back on duty with N when the danger passes.

Four recorded positions are available in the Esc menu or as standalone files. All start paused. Practice uses a separate save slot from the main yard. Choose **Lean edges** and **Replay yard** to keep the terrain and shrink food supplies around the edges.

- **Rim-Race-Contact.html** opens paused at the first clash on the southern route. T centers the action. Decide whether to stay or withdraw before pressing Space.
- **Rim-Race-Raid.html** opens with 15 workers selected. You found Red’s entrance but lost sight of its guards. Commit now, approach from a different angle, or put nurses back to work and pursue a queen. Shift + right-click orders a move past skirmishes. Right-click the entrance to attack. F follows the lead ant.
- **Rim-Race-Landing.html** opens paused at the founding decision. The last southern food report says empty. Send provisions from home or scout the other rim. To scout, choose the unexplored rim, press M for the map, right-click a route with your scout and press Space to resume. B returns to the founding choice. A site becomes available after discovering the rich patch beside it. The counts are your latest observations.
- **Rim-Race-Fronts.html** opens on a scouting dilemma. Pause time is free. Your queen is ready, a carrier is moving along the north rim, and two red workers are near your home. H looks home, 1 follows the scout and B opens the settlement choice. Press Space to resume. Gold dots trace your food traffic. Orange arrows mark the last 15 seconds of observed red supply runs. No marks are added beyond actual sight. To try this exact moment again, open the Esc menu and choose Two fronts.

## Two ways to win this scenario

Take the red entrance with a group while keeping your own nest alive. Or raise a daughter queen with one new chamber and 12 living ants. A second chamber is optional for a larger army. Her 18 food includes 3 reserved for departure. Nursing her replaces raising workers. If you drop below 12 before payment, nurses replace losses first. After payment you can pause care to reinforce the colony.

At maturity B opens the landing decision. Send three actual workers to a scouted site. You need three additional workers assigned to the original colony. Only workers, nurses or guards at the entrance without cargo or active combat can depart. One provision travels on each carrier. You lose its provision if a carrier dies. The first survivor opens a local nursery. The next gathers if the patch still has food. The third guards. B manages that crew, N manages the original nest. A reinforcement takes up to three more food from home. If the whole party falls, send another worker. A recall still has to walk back.

Raise three workers locally and have three workers physically stationed at the original entrance at the same time. The scout, haulers and ants fighting an intruder do not count. If the selected party would leave home short, Keep home splits off guards where possible. Recruits in combat stop counting. Use B to recall workers if needed. After the three hatches, Keep playing resumes the same yard paused. The daughter can use her pantry to raise additional workers, up to a combined 31 ants. Choose B and Select local guards to lead a party toward the rival. The daughter can lose workers and cargo. Only the two starting entrances have health. The rival can send a patrol toward a publicly known crossing after its scout sees multiple workers there. It remembers the location for at most 45 seconds.

## Scope

The two nests share a workforce as a gameplay abstraction. The winged queen is a visual marker. The supply party determines when the nursery can start. Transferring workers between nests is not presented as natural history for a named species. Black and Red are fictional teams. Both can found a nursery or capture an entrance. Wild and Fierce recall staff if they spot an approaching column. Watch for red provision carriers, a new mound and returning haulers. Sightings of red nurseries and food go stale when you leave. Only the end screen reveals where Red won if you never discovered their site. A loss after 30 seconds offers a rewind to your departure or an earlier moment if you never settled.

This is a single-player yard, separate from the public campaign. Fresh yards and practice tapes use version 7. A one-chamber rush can still win with a coordinated approach. In one Wild match the north nursery finished without further orders after a successful expedition. No claim of human balance or species accuracy.

## Build

With Rust edition 2024 and Python 3, run

    rustup target add wasm32-unknown-unknown
    sh compile.sh

Open `target/Rim-Race.html` or one of the four practice pages. No server is needed. The browser uses a single Rust simulation in WebAssembly across every view. The parent directory supplies navigation, the basic rival planner, ant rendering, soil, queen, terrain composition and sound.

The build reads terrain, objects and habitat at `e27bae841e6de94b6c57f4cf71a7279e3610253e` and the swarm renderer at `e20ac53667bc11803a4940d96a437466bf44c5f0` from the project Git history. Use a full checkout. The source archive instead includes these inputs in `assets/`. See LICENSE and LICENSE-ART for separate terms on code and creative assets.

## What changed in rules 7

Wild and Fierce can now recall their patrols to the entrance for up to 50 seconds after seeing an intruder within 360 units. A sighting refreshes that window. The orders use real workers, so posing a threat can draw them off a crossing. A larger visible force can still trigger a full mobilization. The player remembers how many rivals were seen together near the red entrance, with a timestamp. Keep the larger observed group for five seconds as vision fades. Never infer the size of a hidden army.

The four JSON recordings are scripted orders at 30 Hz. Replay a v6 save using the previous patrol rule. Keep the v6 storage key so those saves can be found. Older Long Trail saves use a different build. Native and browser movement may diverge. Match outcomes below use WebAssembly.

## Reproduce a decision

- `node check.cjs` with Playwright and Chromium exercises the desktop UI offline. Set CHROMIUM_PATH for an installed Chrome executable. It checks the nursery choice, landing, rewind, scouting, continued play, a downloaded save, pulling nurses into combat, guarding a crossing and flanking.
- `node trial.cjs` replays two food budgets. The attack commits the selected workers straight to the entrance. The landing comparisons stop manual orders at 2:15. One keeps three haulers staffed. The other leaves vacancies open. Output includes the first time the order stopped replacing casualties. A zero result means play was still in progress at that sample.
- `rustc --edition 2024 --test -O game.rs -o target/native && target/native` runs the simulation checks.

On Wild yard 2026, the v6 direct attack won at about 3:04. In v7, identical orders left two living ants at 3:00. In Lead a raid, approach from open ground north of the red nest, then attack together around 2:11. This won with nine survivors. At Two fronts, sending five workers to guard the landing won within 2,500 ticks. The unescorted party had one hatch at that point. These examples depend on timing. They do not establish a dominant strategy or a balanced opponent.

The original nest can remain healthy even if fewer than three workers stay there. A staffing shortfall alone is weak evidence for a threatening home raid. Playability, human competitiveness, species-specific founding (#104) and campaign integration remain open.

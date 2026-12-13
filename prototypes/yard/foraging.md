# The first trail should buy you time to explore

The [backyard experiment](README.md) is nine times the area of the grass patch. Start at the nest with a single known clover. The first time a player zooms out, they should see a short supply line they started, a vast unknown lawn and a reason to leave home. Later they should recognize the moment a rival discovered the same plum.

## What we're borrowing

[Factorio's opening](https://wiki.factorio.com/Tutorial:Quick_start_guide) puts a drill and a furnace in the player's hands early. A little manual gathering explains the work, then automation frees attention for a harder problem. Here the scout carries one load home, workers take over and the player can ask where the next trail should go. Show workers peeling off and the pantry changing on delivery. Let experienced players assign workers as soon as a site is discovered. Never require a tutorial click to unlock delegation.

[Black garden ant scouts](https://www.sciencedirect.com/science/article/pii/S0003347204001071) divide effort between exploration, retrieval and recruitment. [Crowding experiments](https://pubmed.ncbi.nlm.nih.gov/22984518/) show how congestion can help a colony switch food sources. Two automatic followers, discrete loading slots and direct orders are playable simplifications. Test whether players can predict when sending more workers will stop helping.

[The Factorio team’s tutorial retrospective](https://www.factorio.com/blog/post/fff-327) describes how giving players automated production too early erased their reason to appreciate it. [Discovery-triggered research](https://www.factorio.com/blog/post/fff-376) and [resource pins](https://www.factorio.com/blog/post/fff-426) suggest two further rules for the lawn. Discover a patch before it becomes an order destination. Keep its mark on the map, but freeze its count until someone visits again. [Conditional automation](https://wiki.factorio.com/Circuit_network) suggests giving the player one clear condition, a depleted trail, and letting them choose a response. This frees the scout for a different job.

## Four sprints, in order

Each sprint ends with a replay and a decision to keep, change or cut the feature. These are proposed tests, not findings.

### 1 · Find something worth coming back for

Reveal food only through scouting or worker contact. Let a player follow the clover trip at ant scale, then look for protein from the map while workers keep collecting. A trip to the center might find a rich prize first but delays a reliable local search. Last sightings should look older as certainty falls.

**Test.** Give five newcomers an unfamiliar seed with no spoken instructions. At least four should find a second food source while the first route is working and explain when food reaches the pantry. Compare with a smaller map. If added distance only creates idle travel, shorten empty stretches or add navigable landmarks before expanding again.

### 2 · Beat someone to it

Both colonies draw from the same finite plum and caterpillar. A visible rival procession tells you the prize may disappear before another round trip. Concentrate early to deny a rival the best loads. Once the queue grows, peel workers off to quieter patches. A rival can rush the other resource while yours wait.

**Test.** Swap starting sides on the same seeds. Compare racing the center, harvesting locally and changing course after spotting competition. Count empty returns, queue time, first brood and finishes. Replay with separate private stocks. If the rival changes neither the player's route nor timing, rework shared scarcity. Verify that changing unseen stocks or rival orders leaves both the player's display and the bot's decision unchanged until observable evidence arrives.

### 3 · Delegate the routine

Compare manual assignments, one automatic recruitment after a scout's first delivery and an optional standing order to recall workers after they report depletion. Automation must use the same observations as the player. Keep the choice between checking a stale sighting, protecting reliable income and gambling on an unexplored patch.

**Test.** Record repeat clicks per delivery, time spent exploring and deliberate route changes. Ask players to explain why a worker turned back. Keep a policy if it removes repetitive orders while preserving the decision to switch. Make a universally preferred, harmless action automatic. Cut any policy that plays the map for the player.

### 4 · Garden only, after backyard competition works

After the backyard, test a garden mission that replaces one sugar source with an aphid colony on a bean stem. Offer both colonies the same clue, a sticky droplet below a curled leaf. Each side must investigate for itself. A narrow approach limits arrivals. Honeydew accumulates only with tending and up to a small cap. Test a small steady crew against a big early fruit rush. Keep a viable opening that skips the leaf. Workers tending it for honeydew cannot collect elsewhere. A protein shortage could make eating some aphids attractive at the cost of future sugar. A rival can harvest the unguarded fruit while you're investing in the stem. Display aphid numbers, caretaker commitments and honeydew returns.

[An experiment with *Lasius niger* and *Aphis fabae*](https://pubmed.ncbi.nlm.nih.gov/26467951/) found slower aphid population growth when ant larvae were present. A shift toward consuming aphids for protein is one proposed explanation. Deliberate harvesting orders are a game hypothesis.

**Test.** Reverse brood demand and time remaining on the same garden. Ask players to predict which resource becomes scarce if they harvest now. Replace the stem with renewable clover for a comparison. If players make the same decisions, remove aphid management until the relationship creates a distinct choice.

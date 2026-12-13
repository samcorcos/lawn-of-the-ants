# How should an ant colony learn a routine?

In a good run you can point to a procession and remember the trip you made yourself. When the colony takes over that trip, you get time to read the red colony and look for the next opportunity.

## What we borrowed from automation games

- **Do it by hand once.** The developers of Factorio [describe an early tutorial that jumped ahead to automated production](https://www.factorio.com/blog/post/fff-327). Players missed the work that made the upgrade valuable. Here your first successful trip recruits a party. No menu of standing orders can open an undiscovered route.
- **Discover something that changes your options.** The [discussion of research triggers](https://www.factorio.com/blog/post/fff-376) connects progress to interacting with the world. [Resource search and live pins](https://www.factorio.com/blog/post/fff-426) make past exploration useful. Here a successful return adds a destination to the fallback list. A label shows what remains and how crowded the trail is. The current map reveals all four sources up front. Finding a new resource by following clues is the next experiment.
- **Let the player decide what should happen when supplies change.** A [circuit condition](https://wiki.factorio.com/Circuit_network) can change operations based on remaining resources. Our equivalent is a standing order. When the plum runs out, should its foragers switch to clover or wait for the next crop? Both choices leave a visible trail. The new trip costs time.

## Test in the grass

After a scout delivers a load, choose a destination under **When food runs out**. If plum or insect stock reaches zero, the client recalls a worker and assigns it to the chosen trail on the following tick. It repeats at most once per second while that trail has food. Workers finish current trips. A gap in the renewable clover supply never triggers recall. Returning to the original source after a refill needs another order. Select **Keep workers** to stop further transfers.

This is a shortcut for existing commands. It gives no extra movement, workers or knowledge. The default keeps assignments in place. Real black garden ants can combine [learned routes with scent](https://pubmed.ncbi.nlm.nih.gov/22972897/) and [reduce scent marking on crowded trails](https://pmc.ncbi.nlm.nih.gov/articles/PMC3627113/). An exact stock threshold and a colony-wide order are game abstractions.

Run `node campaign.cjs` after building. Two paired Chromium replays change only the clover fallback at 29 seconds. Both nests start with the extra pantry.

| Replay | Keep workers | Switch to clover | Read the result |
| --- | --- | --- | --- |
| The rush, Meadow 1 | Lose at 60.27 s with 19 sugar | Win at 48.03 s with 30 sugar | Idle insect parties can help finish the sprint. |
| Nightfall, Meadow 15 | Win with 17 sugar and 14 protein | Lose with 22 sugar and 12 protein | The reds reach eight protein instead of six and qualify with larger stores. |

These two cases show a reversal. Experienced players may do better with direct orders. Compare the same players with the selector hidden. Count orders and ask which rival move made them change plans. Remove the shortcut if it automates the interesting decision or only creates another control to babysit.

## Next experiment · a curled leaf

A sticky droplet below a leaf and a red scout returning from its underside hint at aphids. Investigating takes the lead worker away from the plum. On discovery, a player can leave a few workers tending aphids for a renewable honeydew route. A rival can use that time to claim the fruit or strip protein needed by the nursery. Turn this into a choice about where to invest effort. Try it **in place of** one existing sugar source before adding another counter.

Black garden ants can tend aphids for honeydew. [An experiment with black garden ants and black bean aphids](https://pubmed.ncbi.nlm.nih.gov/26467951/) found that ant larval demand affected the aphid colony's growth. A fixed guard count, a hidden leaf and honeydew income would be design choices. Test an early and a late discovery against both rival openings with the same clues available to each side. Drop the idea if it amounts to a clover reskin or a compulsory first click. [Independent design question #17](https://github.com/samcorcos/lawn-of-the-ants/issues/17).

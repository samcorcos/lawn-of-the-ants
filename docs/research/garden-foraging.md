# Garden foraging · when insects and honeydew justify a permanent trail

> **Scope boundary.** Evidence sheet for the later garden prototype proposed in [#17](https://github.com/samcorcos/lawn-of-the-ants/issues/17) and assigned in [#33](https://github.com/samcorcos/lawn-of-the-ants/issues/33). It evaluates biological support only after the core route (`#15`, `#18`) and backyard local-knowledge (`#19`) falsification gates close. It introduces **no simulation rule changes**, **no code edits**, and **no early aphid unlock**.

## Core question

When does committing workers to tend a honeydew-producing insect aggregation justify a persistent trail instead of stripping a ripe fruit or holding workers free to contest a rival?

Across temperate garden ants (*Lasius niger* and *Myrmica rubra*), persistent trails pay off only when **resource renewal, low crowding at the pickup point, and protection against natural enemies or colony collapse** outweigh **slower initial sugar concentration and fixed caretaker overhead**. On a fast-draining, high-sugar pulse like a fallen fruit, or during an active territorial race with a rival colony, locking a big workforce onto a narrow honeydew patch loses tempo.

---

## Primary biological evidence

All claims below trace directly to primary peer-reviewed studies verified from PubMed and PubMed Central, preserving the exact ant species, trophobiont species, and host plants studied.

### 1. Tending overhead, spatial division of labor, and defense cost
- **Study:** Gaber H, Ruland F, Jeschke JM, Bernard-Verdier M (2024), *Ecology and Evolution*, [PMID 38962026](https://pubmed.ncbi.nlm.nih.gov/38962026/) · [PMC11221068](https://pmc.ncbi.nlm.nih.gov/articles/PMC11221068/) · `doi:10.1002/ece3.11639`.
- **System studied:** Black garden ant (*Lasius niger* L.) tending pink tansy aphid (*Metopeurum fuscoviride* Stroyan) on common tansy (*Tanacetum vulgare* L.) across 9 Berlin grassland sites (`29` plant–aphid–ant systems, `53` ~90-minute sampling sessions).
- **Observed findings:**
  - Attending ant abundance scaled positively with aphid density, and seasonal aphid colony growth scaled positively with ant attendance.
  - Focal workers on the host plant divided functionally into **caretakers** remaining with aphids (`172` focal records), **scouts** exploring elsewhere on the plant (`95` records), and **transporters** leaving the plant with ingested honeydew (`22` records).
  - Caretakers spent **on average half of their time** actively tending aphids (antennal palpation, cleaning, drinking honeydew) rather than hauling cargo back to the nest; the other half went to patrolling, trophallaxis, and inactivity.
  - Ants-per-aphid ratios ranged from `0.055` to `0.963`, with tiny colonies (`<15` aphids) still tying up `2–9` attending ants.
  - In `332` simulated needle-attack assays, `>80%` of ants bit the threat, and **caretakers attacked more often (`90%`) than non-caretakers (`76%`)**, with aggression rising at more urban, resource-scarce sites. Even so, aphid parasitism mummies appeared in `12/29` colonies (mean `34.3%` in parasitized colonies).

### 2. Larval demand shifts mutualism toward predation
- **Study:** Oliver TH, Leather SR, Cook JM (2012), *Insects*, [PMID 26467951](https://pubmed.ncbi.nlm.nih.gov/26467951/) · [PMC4553619](https://pmc.ncbi.nlm.nih.gov/articles/PMC4553619/) · `doi:10.3390/insects3010120`.
- **System studied:** *Lasius niger* L. (2 excavated UK colonies; `48` experimental boxes of `20` workers + `36` ant-free control boxes) tending black bean aphid (*Aphis fabae* Scopoli; `5` fourth-instar aphids starting per setup) on broad bean (*Vicia faba* L.) seedlings over 7 days in a predator-free laboratory setup.
- **Observed findings:**
  - Ant boxes containing `20` larvae yielded significantly fewer surviving aphids after 7 days (`118.52 ± 7.37` SE) than ant-free controls (`147.41 ± 6.86` SE; `t = 2.87`, `df = 48.73`, `p = 0.006`).
  - Ant boxes without larvae (`145.6 ± 14.88` SE) did not differ from controls (`t = 0.11`, `df = 28.67`, `p = 0.913`), and prior sugar-only vs. sugar-plus-*Calliphora* protein diet had no significant effect.
  - *Lasius niger* balances aphids as either a renewable carbohydrate source or a direct protein source depending on internal brood demand.

### 3. Spatiotemporal persistence vs. short-term pulses
- **Study:** Lanan M (2014), *Myrmecological News*, [PMID 25525497](https://pubmed.ncbi.nlm.nih.gov/25525497/) · [PMC4267257](https://pmc.ncbi.nlm.nih.gov/articles/PMC4267257/).
- **System studied:** Comparative phylogenetic analysis of `1,252` foraging papers spanning `402` ant species (`149` species with full spatiotemporal resource classification).
- **Observed findings:**
  - **Long-term trail networks** (persistent fixed routes distinct from rotating trunk trails and short-term recruitment trails) are concentrated around **honeydew** from stationary hemipteran aggregations (`110` ant species for free-living honeydew, `29` for nest-housed trophobionts) and long-lived extrafloral nectary clusters (`50` species), because those patches stay fixed for weeks to months and require multiple workers to tend, harvest, and defend.
  - **Short-term recruitment** (including classic *Lasius niger* short-term sugar trails) matches transient or localized food items too large for one worker to clear, while **fruit or fruit juice** (`14` species, e.g., seasonal *Opuntia* fruiting windows) occurs as a bounded pulse rather than multi-month trophic tending.

### 4. Sugar concentration, honeydew cues, and rival diversion
- **Engel V, Fischer MK, Wäckers FL, Völkl W (2001)**, *Oecologia*, [PMID 24577698](https://pubmed.ncbi.nlm.nih.gov/24577698/) · `doi:10.1007/s004420100765` (*Lasius niger*, *Aphis fabae*, and extrafloral nectaries on *Vicia faba*): *V. faba* extrafloral nectar averaged `~271 µg/µl` sugar vs. `37.5 µg/µl` in *A. fabae* honeydew; small *A. fabae* colonies did not pull *L. niger* away from the higher-concentration nectar source.
- **Völkl W, Woodring J, Fischer M, Lorenz MW, Hoffmann KH (1999)**, *Oecologia*, [PMID 28307416](https://pubmed.ncbi.nlm.nih.gov/28307416/) · `doi:10.1007/s004420050751` & **Detrain C, Prieur J (2014)**, *J Insect Physiol*, [PMID 24667145](https://pubmed.ncbi.nlm.nih.gov/24667145/) · `doi:10.1016/j.jinsphys.2014.03.010`: On *Tanacetum vulgare*, *L. niger* preferentially attended aphids with high honeydew rate and trisaccharides (*Metopeurum fuscoviride* `880 µg/aphid/hr`, 20–35% trisaccharides, vs. *A. fabae* `133 µg/aphid/hr` without trisaccharides). *L. niger* energy intake efficiency peaks at `≥ 1 M` sucrose, while aphid-synthesized melezitose triggers the lowest acceptance threshold as a partner-presence cue.
- **Pålsson J, Porcel M, Hansen MF, Offenberg J, Nardin T, Larcher R (2020)**, *Scientific Reports*, [PMID 32427843](https://pubmed.ncbi.nlm.nih.gov/32427843/) · [PMC7237440](https://pmc.ncbi.nlm.nih.gov/articles/PMC7237440/) · `doi:10.1038/s41598-020-64973-7`: Diverting *L. niger* attendance onto *A. fabae* on *Vicia faba* dropped orchard attendance on rosy apple aphid (*Dysaphis plantaginea* Passerini) on apple (*Malus domestica*) (`0.01 ± 0.01` vs. `0.13 ± 0.05` ants/tree), and unprotected *D. plantaginea* colonies failed to survive past week 3 under natural predators such as *Anthocoris nemorum*.
- **Jossart M, Hance T, Detrain C (2025)**, *PLoS One*, [PMID 40549799](https://pubmed.ncbi.nlm.nih.gov/40549799/) · [PMC12184899](https://pmc.ncbi.nlm.nih.gov/articles/PMC12184899/) · `doi:10.1371/journal.pone.0326875`: Gut-associated *Serratia symbiotica* infection in *A. fabae* on *V. faba* slowed aphid growth (`166.0 ± 40.8` vs. `199.6 ± 49.7` attended aphids on day 14, `n = 10` per condition) and lowered honeydew palatability, promoting gradual abandonment by *L. niger*.

### 5. Crowding bottlenecks and trail reallocation
- **Grüter C, Schürch R, Czaczkes TJ, Taylor K, Durance T, Jones SM (2012)**, *PLoS One*, [PMID 22984518](https://pubmed.ncbi.nlm.nih.gov/22984518/) · [PMC3440389](https://pmc.ncbi.nlm.nih.gov/articles/PMC3440389/) · `doi:10.1371/journal.pone.0044501` & **Czaczkes TJ, Grüter C, Ratnieks FL (2013)**, *J R Soc Interface*, [PMID 23365196](https://pubmed.ncbi.nlm.nih.gov/23365196/) · [PMC3627113](https://pmc.ncbi.nlm.nih.gov/articles/PMC3627113/) · `doi:10.1098/rsif.2012.1009`: In *Lasius niger*, `1 M` sucrose feeders with `1` feeding hole suppressed trail symmetry-breaking (`0.51 ± 0.04` SD at the early leader, `p = 0.18`), whereas wider `9`-hole (`0.62 ± 0.05`) and `27`-hole (`0.63 ± 0.06`, `11/12` trials) feeders locked in asymmetric trails. Trail crowding cut pheromone deposition `5.6-fold` (`45%` lower after `10` nestmate-CHC glass bead encounters over `20 cm`), allowing colonies to reallocate to a better patch within ~10 minutes even though *L. niger* trail pheromone persists `40–60` minutes.
- **Starter species contrast (*Myrmica rubra*):** In **Lehue M, Detrain C (2020)**, *PLoS One*, [PMID 32609769](https://pubmed.ncbi.nlm.nih.gov/32609769/) · [PMC7329192](https://pmc.ncbi.nlm.nih.gov/articles/PMC7329192/) · `doi:10.1371/journal.pone.0234526`, two-entrance nests of *Myrmica rubra* doubled mobilization (`1 M` vs. `0.1 M` sucrose) yet divided workers evenly and harvested less total sugar than single-entrance nests—showing that colony architecture and species recruitment rules change how strongly a colony locks onto a single trail.

---

## Decision comparison · honeydew vs. ripe fruit vs. contesting a rival

| Dimension | (a) Sustained honeydew traffic | (b) Depletion on a ripe fruit | (c) Workers held free to contest a rival |
| --- | --- | --- | --- |
| **Biological basis** | Stationary aphids (*A. fabae* on *V. faba*, *M. fuscoviride* on *T. vulgare*) renew sap-derived sugar over weeks–months; caretakers tend/guard while transporters haul (Lanan 2014; Gaber et al. 2024). | Bounded seasonal sugar pulse (Lanan 2014); concentrated free sugars (`≥1 M`-class) reward fast mass intake and wide-access trail lock-in (Detrain & Prieur 2014; Grüter et al. 2012). | Uncommitted workers or mobile scouts intercept rival traffic, contest exposed sugar, or redirect to newly opened routes without waiting for trail decay (Czaczkes et al. 2013; Pålsson et al. 2020). |
| **Worker & time cost** | Fixed overhead: small patches tie up `2–9` caretakers; caretakers spend ~`50%` of time tending rather than hauling, plus high defense readiness (`90%`). | Burst-scalable: wide access lets mass recruitment pay immediately up to saturation, then drops abruptly to zero when exhausted. | Zero direct sugar return while patrolling or fighting; pays only by denying a rival's burst or seizing a contested patch faster. |
| **Access / crowding behavior** | Narrow stem or curled-leaf bottleneck caps simultaneous pickup; over-committing causes queuing and negative feedback rather than faster flow (Grüter et al. 2012). | Open surface allows many workers to drink concurrently until the fruit dries, rots, or is stripped. | Scales with local encounter rate and route choke points; splits or flanks a concentrated rival (`docs/design.md` counter cycle). |
| **Vulnerability** | Leaving aphids untended invites predator collapse (Pålsson et al. 2020); high larval demand can flip tending into aphid predation (Oliver et al. 2012); infection degrades honeydew (Jossart et al. 2025). | Rival rush or rapid exhaustion strands a slow-to-pivot trail on an empty husk. | Over-holding a reserve while a rival quietly compounds a safe honeydew line loses on long-horizon income. |
| **When it wins** | Long match horizon, scarce exposed sugar, safe/defensible stem, or post-fruit late phase where steady renewable trickle compounds. | Short horizon, uncontested or raceable exposed fruit, or urgent sugar spike before brood/rival pressure peaks. | Rival over-commits to a single exposed line, leaves flanks open, or depends on an unguarded/thin trail to its own aphids or plum. |

---

## Separation of evidence, design extrapolations, and gameplay fiction

| Category | Claims in this proposal |
| --- | --- |
| **1. Observed biological facts** | • *Lasius niger* tends *Aphis fabae* on *Vicia faba* and *Metopeurum fuscoviride* on *Tanacetum vulgare*, forming long-term trail networks around persistent honeydew patches (Lanan 2014; Gaber et al. 2024).<br>• Caretakers spend ~50% of focal time tending/cleaning and react aggressively (`90%`) to threats, while transporters carry loads back; small aphid groups (`<15`) still require `2–9` ants (Gaber et al. 2024).<br>• Internal ant larval demand reduces *A. fabae* colony growth in predator-free *L. niger* boxes (Oliver et al. 2012).<br>• *V. faba* EFN (`271 µg/µl`) exceeds *A. fabae* honeydew (`37.5 µg/µl`) in concentration, though melezitose lowers detection thresholds (Engel et al. 2001; Detrain & Prieur 2014).<br>• Narrow 1-hole feeders suppress *L. niger* trail lock-in (`0.51 ± 0.04`) vs. wide 9–27-hole feeders, and crowding reduces pheromone deposition `5.6-fold` (Grüter et al. 2012; Czaczkes et al. 2013).<br>• Unattended *Dysaphis plantaginea* collapse under predators when *L. niger* is diverted to *V. faba* (Pålsson et al. 2020); *Serratia symbiotica* reduces honeydew palatability (Jossart et al. 2025).<br>• Two-entrance *Myrmica rubra* nests mobilize twice as many workers yet concentrate less effectively on richer sucrose than single-entrance nests (Lehue & Detrain 2020). |
| **2. Design extrapolations & simplifications** | • **Match-scale "permanent" trail:** Compressing multi-week field trail networks into a few minutes of backyard play by making a tended honeydew route persist as a standing target while an exposed fruit drains out.<br>• **Curled-leaf scout discovery (`#17`):** Representing aphid volatile/semiochemical discovery and initial small-colony clues as a curled leaf with a honeydew droplet that requires a scout visit under symmetric per-seat visibility.<br>• **1-ant pickup bottleneck & tending-gated refill:** Abstracting stem space, caretaker time split (~50%), and predation risk into a narrow-capacity pickup slot whose trickle continues (up to a cap) only while a small crew tends it.<br>• **Exposed plum as a high-sugar race:** Modeling fallen ripe fruit from general high-molarity sugar uptake + seasonal pulse traits rather than a *L. niger*–*Prunus* field assay (which was not directly tested in the cited studies). |
| **3. Gameplay fiction, unverified hypotheses, & misconceptions to block** | • **Pure gameplay fiction / unverified:** Fixed numerical fruit decay timers, deterministic 1:1 brood-to-predation switches, "permanent" unmaintained trails (real *L. niger* pheromones fade in ~40–60 min without reinforcement), and cross-species uniformity across all ants.<br>• **Misconception 1 ("Aphids are passive infinite sugar pumps"):** Real ants also eat tended aphids when larvae need protein, and host-plant withering or microbes can degrade output.<br>• **Misconception 2 ("More ants at aphids = proportionally more sugar"):** Narrow stems and caretaker overhead cap marginal yield; piling 20 workers onto 15 aphids creates queues, not faster sap flow.<br>• **Misconception 3 ("Honeydew always beats nectar/fruit in raw sugar"):** *V. faba* EFN is ~7× more concentrated than *A. fabae* honeydew; honeydew wins on **longevity**, not instantaneous concentration. |

---

## Counterexample to a second clover patch

Why not just add a second static, regenerating clover patch?

Suppose we replace the aphid site with a **second clover patch** that refills passively on a fixed clock and lets multiple ants load in parallel:
1. **Hit-and-run bursts win everywhere.** A colony can strip the exposed plum with 20 workers, wait for clover B to passively top up without leaving a single caretaker behind, strip clover B in one sweep, and keep the whole workforce free to contest a rival in between.
2. **Steady small crews lose twice.** Leaving 3–4 workers parked at clover B earns no extra refill (it refills whether anyone is there or not) and forfeits map presence at the plum.
3. **Forecast reversal disappears.** Both sites reward the same opening (rush exposed plum, sweep passive clover on timer), failing the `#17` removal and clover-contrast gates.

Now restore the three biologically grounded honeydew rules (**tending-gated renewal**, **narrow 1-ant pickup bottleneck**, and **unguarded attrition/predator collapse**):
- **A hit-and-run burst fails at the curled leaf:** Abandoning the aphids halts tending-coupled accumulation and exposes the colony to predators (mirroring *D. plantaginea* collapse in Pålsson et al. 2020 when *L. niger* attendance drops), while sending 20 workers to a 1-ant bottleneck creates queuing and negative feedback (Grüter et al. 2012) without increasing sap flow.
- **Resulting real reversal:**
  - When an exposed ripe plum is uncontested or high-yield early, **committing mass traffic to the plum** (or holding mobile workers to contest a rival's line) beats locking onto the low-concentration, overhead-heavy aphids.
  - When the rival contests the plum hard or the plum spoils/exhausts quickly, **sustaining a lean, steady caretaker-plus-transporter trail at the aphids** out-earns fighting over dregs—provided the colony still satisfies larval protein demand elsewhere.

If a garden prototype cannot reproduce that divergence between a lean steady aphid crew and a wide-access fruit rush (compared against a second passive clover control), the aphid mechanic should be cut.

---

## Optional field note (draft for future garden prototype)

> **Tending aphids is a shift, not a windfall.**  
> In field and lab studies of black garden ants (*Lasius niger*) tending black bean aphids (*Aphis fabae* on broad bean, *Vicia faba*) and pink tansy aphids (*Metopeurum fuscoviride* on common tansy, *Tanacetum vulgare*), workers split between guarding/tending on the plant and hauling honeydew home. Caretakers spend roughly half their time tending rather than carrying, tiny aphid groups still tie up several guards, and crowded narrow stems trigger trail-laying slowdown instead of faster harvest.  
>  
> *Game simplification:* Here, a curled leaf tracks a small tended crew's steady honeydew trickle and predator defense, while fallen fruit offers an open, fast-draining sugar rush—and hungry brood inside the nest still pull protein demand away from sugar trails.  
>  
> *Test it in play:* Assign just 2–4 steady workers to a discovered curled leaf while contesting an exposed plum with the rest, and watch whether the leaf keeps paying after the plum empties—or stalls in a queue if you pile the whole trail onto one stem.

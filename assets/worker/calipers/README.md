# How far do the eyes stand out?

The two full-resolution worker scans support **different eye profiles**. The black worker’s oval eye follows the curve of the cheek. The red worker’s rounder eye extends farther beyond it. Make a specimen-specific eye profile before adding more surface detail. Compare shapes before deciding whether either whole body needs resizing.

| Worker | Through the centers of the visible eye domes | Across the capsule 0.15 mm farther back | Ratio |
|---|---|---|---|
| [*Lasius niger*, 11-32](https://biomedisa.info/antscan/specimen/1492) | 0.73 mm (0.71–0.74) | 0.73 mm (0.73–0.74) | 0.99 |
| [*Myrmica rubra*, 10-19](https://biomedisa.info/antscan/specimen/1098) | 1.03 mm (1.028–1.033) | 0.92 mm (0.92–0.93) | 1.12 |

Widths are approximate. The ratio uses unrounded estimates. Parentheses show sensitivity to changing caliper placement, with extra digits for the narrow red interval. They are not confidence bounds. The denominator is the widest sampled chord in a local cross section behind the eyes. The difference includes head taper and cannot be converted directly into a cornea extrusion. Only one preserved worker per species was measured. The existing black specimen photograph [CASENT0178774](https://commons.wikimedia.org/wiki/File:Lasius_niger_casent0178774_profile_1.jpg) depicts a different individual. These results do not supersede its scale bar.

## Current models

The two offline studies at [2f65e28](https://github.com/samcorcos/lawn-of-the-ants/tree/2f65e28/assets/worker) use the same eye surface. On both, the width across the eyes exceeds the width behind them by about 7%. The scans suggest a flatter black eye profile and a more prominent red one. The first revision to test is changing how the eye meets the cheek. Preserve the head’s fit to the antennae, jaws and neck.

| Study | Across eyes | Behind | Ratio | Scan ratio |
| --- | ---: | ---: | ---: | ---: |
| Black | 1.020 mm | 0.947 mm | 1.077 | 0.993 |
| Red | 1.020 mm | 0.951 mm | 1.072 | 1.120 |

After [building the pair](../README.md), measure a saved study from this directory. The script reads the local meshes without changing the scene.

```sh
blender --background --disable-autoexec /path/to/niger-worker.blend --python-exit-code 1 --python rig.py
blender --background --disable-autoexec /path/to/rubra-worker.blend --python-exit-code 1 --python rig.py
```

The rig check reverses the authored head pitch and samples the outer shell, cornea and facets with rays through the nominal eye center and a section 0.15 mm toward the neck. It excludes hair, jaws and antennae. Scan and model use different surface sampling methods and their head frames are approximate. Widths use a fixed offset on animals of different sizes. The results are a guide for the next silhouette check. The models have not been fitted to these two individuals.

## Repeat the measurement

Use an offline directory containing the two **original binary STL** files listed below, with Python 3.13 and NumPy 2.5.5. The atlas GLBs are normalized for display. The script reads the originals without writing to them.

```sh
python3 measure.py /path/to/catalog/downloads
```

1. The script checks the SHA-256 of each STL and rotates the vertices into a frozen specimen-local frame. The first axis points across the eyes, the second toward the jaws, and the third toward the crown. The origin, basis vectors and eye center picks in `FRAMES` are the landmark annotations. The axes were chosen from paired eye views, then refined by reflecting the central head patch across its sagittal plane and fitting the nearest contralateral surfaces. Crown and jaw directions remain approximate. These annotations are specific to the two input hashes.
2. At each position, sample a 20 × 20 μm square beam through the head. On each side use the median of the first connected cluster of vertices encountered out from the midline. A gap over 18 μm starts a separate cluster. This rejects a folded antenna over the eye. The two transverse distances add to the chord. The script rejects undersampled or ambiguous intersections.
3. Take nine eye readings by varying both directions around the picked eye center by 0 or ±15 μm. Compare three transverse sections at 130, 150 and 170 μm behind that center. At each, sample from −140 to +80 μm in 10 μm steps along the crown axis and retain the widest chord. Maximum discrepancy between the two half distances was below 3 μm within the selected calipers. Symmetry is partly imposed by the fitted frame and cannot independently validate scale.
4. For visual checking, examine the fixed local points from each side. Keep only the near side and clip the unrelated shaft outside the cheek. The nominal eye annotations are near the middles of the domes. A precise socket center, anatomical eye insertion, live pose or leg pivot cannot be read reliably from these exterior surfaces with folded limbs. Verify additional workers before treating eye shape as characteristic of a species.

[Antscan's export code](https://github.com/julesforfools/Antscan/blob/main/antscan_make_biomedisa_STL_PNG.py#L165-L241) passes the 5× spacing of 2.44 μm per voxel into [Biomedisa’s mesher](https://github.com/biomedisa/biomedisa/blob/master/biomedisa/mesh.py#L98-L150). The STL coordinates therefore appear to be in micrometers. Divide by 1,000 to estimate millimeters. Do not apply the voxel pitch again. Smoothing, segmentation, preservation and manual landmark choice limit accuracy. The relative widths do not depend on the conversion.

**Sources and reuse.** Antscan · GAGA · [CASENT0745065, 11-32.stl](https://doi.org/10.35097/eb1pckwn5jtjg5f8) and [CASENT0745018, 10-19.stl](https://doi.org/10.35097/zush21ndhf8ctt8v). Julian Katzke, Francisco Hita Garcia, Philipp D. Lösel, Tomáš Faragó, Evan P. Economo, Thomas van de Kamp, Fumika Azuma, Marcus Zuber, Elias Hamann and Chandan Sarkar (2025). Karlsruhe Institute of Technology and Okinawa Institute of Science and Technology Graduate University. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The analysis reorients coordinates, samples local sections and reports new measurements. No mesh is embedded.

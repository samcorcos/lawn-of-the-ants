# Ant specimen atlas

Open `target/Ant-atlas.html` directly in a browser after building. The single file contains **2,235 specimen records and ten interactive 3D studies**. Of the records, 2,225 have dataset DOIs and ten are marked `no_scan`. Counts include outgroups and unresolved names. The atlas needs no server. Only following an external source link needs a connection.

Choose **Local 3D only**, search for a species or vial, then select a row. Use ↑ and ↓ to change rows. Focus a model and drag or use arrow keys to rotate, scroll, pinch or use + and − to zoom, and press Home to reset. A point cloud provides an interactive fallback without WebGL 2.

**Compare specimens** offers five pairs. Compare the worker, queen and male of *Myrmica rubra* in three combinations, or compare major and minor workers of *Pheidole aberrans* or *Colobopsis truncata*. Each camera moves independently. **Each model is scaled separately.** Compare shape and proportions. Consult the original scan for measurements. Esc returns to your filtered selection.

## Sources and reuse

**Research.** Julian Katzke, Francisco Hita Garcia, Philipp D. Lösel and colleagues describe the Antscan project in [High-throughput phenomics of global ant biodiversity](https://doi.org/10.1038/s41592-026-03005-0), *Nature Methods* 23, 663–672 (2026). This index follows the reviewed workbook snapshot. The paper reports 2,193 whole-body datasets.

**Metadata.** [Antscan specimen list](https://www.antscan.info/species-list-scans) and [official workbook](https://www.antscan.info/s/antscan_metadata-b4ne.xlsx), Antscan contributors, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [The indexer](index_scans.py) selects and renames columns, trims text, normalizes missing values and DOI links, and combines condition notes with one observer credit omitted. [scans.json](scans.json) retains status flags and source identifiers.

**Geometry.** The ten linked datasets credit Julian Katzke, Francisco Hita Garcia, Philipp D. Lösel, Tomáš Faragó, Evan P. Economo, Thomas van de Kamp, Fumika Azuma, Marcus Zuber, Elias Hamann and Chandan Sarkar (2025), Karlsruhe Institute of Technology and Okinawa Institute of Science and Technology Graduate University. The atlas uses Antscan’s processed STL files from Biomedisa. Each row links the mesh record and its dataset, with the contributor as listed by Antscan.

| Vial | Specimen | Antscan contributor | Mesh record | Dataset |
| --- | --- | --- | --- | --- |
| 11-32 | *Lasius niger* worker | GAGA | [CASENT0745065](https://biomedisa.info/antscan/specimen/1492) | [10.35097/eb1pckwn5jtjg5f8](https://doi.org/10.35097/eb1pckwn5jtjg5f8) |
| 10-19 | *Myrmica rubra* worker | GAGA | [CASENT0745018](https://biomedisa.info/antscan/specimen/1098) | [10.35097/zush21ndhf8ctt8v](https://doi.org/10.35097/zush21ndhf8ctt8v) |
| 10-20 | *Myrmica rubra* male | GAGA | [CASENT0745019](https://biomedisa.info/antscan/specimen/1301) | [10.35097/7jp4w8qbbb0457j1](https://doi.org/10.35097/7jp4w8qbbb0457j1) |
| 10-23 | *Myrmica rubra* queen | GAGA | [CASENT0745022](https://biomedisa.info/antscan/specimen/982) | [10.35097/a1seccj45zv6tds1](https://doi.org/10.35097/a1seccj45zv6tds1) |
| 20-47 | *Pheidole aberrans* major worker | Rodrigo M. Feitosa | [CASENT0744118](https://biomedisa.info/antscan/specimen/389) | [10.35097/e74wwuz94grj5yrm](https://doi.org/10.35097/e74wwuz94grj5yrm) |
| 20-48 | *Pheidole aberrans* minor worker | Rodrigo M. Feitosa | [CASENT0744119](https://biomedisa.info/antscan/specimen/402) | [10.35097/bmhdx103pdt3bh2m](https://doi.org/10.35097/bmhdx103pdt3bh2m) |
| 24-27 | *Atta sexdens* worker | Rodrigo M. Feitosa | [CASENT0744597](https://biomedisa.info/antscan/specimen/477) | [10.35097/75sscwfdze1u0ah8](https://doi.org/10.35097/75sscwfdze1u0ah8) |
| GAGA-M-1 | *Paraponera clavata* worker | GAGA | [CASENT0878046](https://biomedisa.info/antscan/specimen/4111) | [10.35097/6gbg0jt2ksr74tfc](https://doi.org/10.35097/6gbg0jt2ksr74tfc) |
| 11-10 | *Colobopsis truncata* major worker | GAGA | [CASENT0745057](https://biomedisa.info/antscan/specimen/517) | [10.35097/qub0ptc007rckzpd](https://doi.org/10.35097/qub0ptc007rckzpd) |
| 11-08 | *Colobopsis truncata* minor worker | GAGA | [CASENT0745055](https://biomedisa.info/antscan/specimen/3331) | [10.35097/vuc32hzjeusz85vp](https://doi.org/10.35097/vuc32hzjeusz85vp) |

The two *Colobopsis* dataset titles use *truncatus*. The workbook flags that label as invalid and supplies *Colobopsis truncata* in its name field. The atlas preserves the record IDs and flags.

**Keep the data license separate.** The Antscan metadata and static specimen geometry remain available under [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/). The repository’s code and original game art terms apply separately. When sharing a study, credit the creators and specimen contributor, retain source and license links, describe changes and avoid implying endorsement. Keep the archive’s `NOTICES.txt` and [provenance.json](provenance.json) with exports. Each GLB also embeds attribution and transformation details.

## Rebuild from source

Run these commands in `catalog/`. Keep `downloads/` and `target/` local. The first setup needs network access, curl and several GB of free space. The ten source meshes alone total about 2.81 GB. The tested environment used Python 3.13.

```sh
mkdir -p downloads
python3.13 -m venv downloads/venv
. downloads/venv/bin/activate
python -m pip install numpy==2.5.5 scipy==1.18.1 fast-simplification==0.2.0
curl --fail --location --proto '=https' https://www.antscan.info/s/antscan_metadata-b4ne.xlsx -o downloads/ants.xlsx
python index_scans.py
python fetch.py $(python build.py --codes)
```

The indexer checks the reviewed workbook digest and each row’s license. The fetcher checks specimen identity, caste, license and binary STL length and records hashes. It reuses cached files. Once these inputs are local, the rest runs offline.

```sh
python simplify.py $(python build.py --codes)
python build.py
python -m zipfile -t target/Ant-models.zip
```

For a repeat build with the reduced `.bin` files cached, run `python build.py` alone. It verifies the source and derived hashes against the manifest, embeds the index and previews in the atlas and packages ten static GLBs in `target/Ant-models.zip`. Numerical differences across machines can alter geometry. Investigate a mismatch before using `--record`, which replaces the reviewed manifest.

The pipeline merges coincident vertices, reduces each mesh toward 92,000 triangles, removes duplicate faces, aligns axes and centers each specimen at a uniform two-unit maximum span. GLBs add smooth normals and a display material. Fine features can disappear. Color, pose and the absence of a structure in a preview cannot establish the appearance of a living ant.

## Test the atlas

With Node.js, Playwright and Chromium installed, run `node atlas.test.cjs` from this directory. The test opens the built file offline, exercises all ten models as meshes and points, checks source links, search, camera controls and independent comparison views, and fails on unexpected requests or browser errors. Pass a different HTML path as the first argument to test a detached copy.

## Full-resolution studies and future game art

[study.py](study.py) renders four worker plates from the original STLs. It checks specimen identity, hashes and imported triangle counts, retains the preserved pose, and adds studio lighting, illustrative pigment and captions. Use Blender 5.3 with Cycles. The first command previews one worker. The second writes all four 2700 × 1800 PNGs into `target/`.

```sh
blender --background --factory-startup --disable-autoexec --threads 5 --python-exit-code 2 --python study.py -- --preview 11-32
blender --background --factory-startup --disable-autoexec --threads 5 --python-exit-code 2 --python study.py
```

Add `-- --metal` to the second command for a supported Apple GPU. The first two plates show the *Myrmica rubra* worker (10-19) and *Lasius niger* worker (11-32). The second pair shows a *Colobopsis truncata* major worker (11-10) and minor worker (11-08). Compare the shape of each head relative to its own body. To render just that pair, append `-- 11-10 11-08` to the full render command. Review captions after changing platforms because system fonts vary.

Use these static studies to check silhouettes, segment proportions and attachment points. Before a worker enters play, build and rig a separate mesh, document its sources and any adaptations, and check gait, cargo clearance and foot contact on uneven ground. Compare legibility at scout and colony scale with selection marks hidden. Measure crowded trails in motion. The atlas supplies no animation, live behavior or game-ready rig.

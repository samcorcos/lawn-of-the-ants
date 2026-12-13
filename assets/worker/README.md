# Worker on a flowerpot rim

This is an offline Blender study for the close camera in *Lawn of the Ants*. The editable model, lights and environment are built entirely from local Python code. The images and motion study show the intended look. Real-time rendering and game integration still need separate performance and readability tests.

## Reproduce

Use Blender 5.3 with Cycles and OpenImageDenoise. Run from this directory with Blender on the path. Each command starts with an empty scene and uses up to eight render threads. Keep the generated files under `target/` out of version control.

```sh
blender --background --factory-startup --disable-autoexec -t 8 --python-exit-code 2 --python render.py -- preview
blender --background --factory-startup --disable-autoexec -t 8 --python-exit-code 2 --python render.py -- hero
blender --background --factory-startup --disable-autoexec -t 8 --python-exit-code 2 --python render.py -- inspect
blender --background --factory-startup --disable-autoexec -t 8 --python-exit-code 2 --python render.py -- walk
```

All render outputs are relative to `target/studio/`.

| Mode | Output | Purpose |
| --- | --- | --- |
| preview | `preview.png` | 640 × 360, 12 samples. Check composition quickly. |
| hero | `worker.png` | 1920 × 1080, 48 samples. Inspect cuticle, eye facets, hair, clay and contact shadows. |
| inspect | `side.png`, `dorsal.png` | 1600 × 1120, 22 samples. Neutral orthographic views, 6.7 mm across at the same phase. |
| walk | `worker.blend`, `frames/rim_0001.png` through `rim_0032.png` | 896 × 504, 8 samples. Short tracking shot at 24 fps with editable animation. |

Walk resumes by skipping existing frames. Move the prior frames directory aside before rendering a changed shot. Encode a local review clip with FFmpeg and libx264.

```sh
ffmpeg -framerate 24 -start_number 1 -i target/studio/frames/rim_%04d.png \
  -frames:v 32 -c:v libx264 -threads 3 -preset fast -crf 16 \
  -pix_fmt yuv420p -movflags +faststart target/studio/walk.mp4
```

## Art and motion checks

One scene unit represents one millimetre. The worker faces +X with Z up and rests on the clay at Z = 0. The [worker references](../assets/references/worker/) include the specimen CASENT0178774. The black garden ant's projected head, eyes, pronotum, waist and limb spans guide the model. The extended abdomen, hair placement, gait, antenna sweeps and amber solid morsel are artistic estimates. See the [flowerpot references](../assets/references/flowerpot/) for the setting. No reference images are embedded or needed to render.

The two views for inspection use all feet planted. The beauty shot shows a different step. The moving shot samples the leg solver every sixteenth of a stride, stores absolute shape keys and moves the worker 0.94 mm per cycle. The camera follows 82% of that displacement. The script checks the keyed leg times and root motion before rendering. The saved scene plays without drivers or Python callbacks. Camera aperture and light intensities are tuned visually in scene units.

Run the separate flat-ground gait checks from this directory.

```sh
blender --background --factory-startup --disable-autoexec -t 8 --python-exit-code 2 --python test_gait.py
```

The gait checks sample support and mesh intersections. They do not simulate carrying forces, turning, wet clay contact or uneven terrain. Before real-time use, test simpler meshes, baked material maps and a smaller gait representation at the actual game camera distances.

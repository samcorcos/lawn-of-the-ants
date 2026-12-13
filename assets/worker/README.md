# Starter workers on a flowerpot rim

[Model and animation register](production.md) · [Black worker measurements](../references/worker/README.md)

For a matched shot use Blender 5.3 from this directory. The scenes are independent offline studies. Use `preview` for a cheap still. Only use `portrait` or `motion` when a new capture is needed. Local Apple GPU rendering accepts `--metal` after the job. The motion job resumes existing frames. Move old frames aside before testing a change to avoid mixing different walks.

```sh
for s in niger rubra; do
  blender -b --factory-startup --disable-autoexec -t 6 --python-exit-code 2 -P pair.py -- "$s" preview
done
```

For a saved motion study, substitute `motion` for `preview` above. Open the resulting scene without auto-execution, or check both scenes and encode a paired review with these commands.

```sh
blender -b --factory-startup --disable-autoexec --python-exit-code 2 -P test_gait.py
blender -b --factory-startup --disable-autoexec --python-exit-code 2 -P test_gait.py -- --rubra
for s in niger rubra; do
  blender -b --factory-startup --disable-autoexec "target/pair/$s/$s.blend" --python-exit-code 2 -P check_motion.py
done
ffmpeg -framerate 24 -start_number 1 -i target/pair/niger/frames/niger_%04d.png \
  -framerate 24 -start_number 1 -i target/pair/rubra/frames/rubra_%04d.png \
  -filter_complex '[0:v][1:v]hstack=inputs=2,format=yuv420p[v]' -map '[v]' \
  -c:v libx264 -crf 15 -movflags +faststart target/pair/workers.mp4
```

Each worker walks, stops, probes and resumes in 48 frames. Both share a stride length and tracking camera. The red worker slows a little earlier, then lingers on the restart. Roll and pitch are keyed at the thorax while the legs stay anchored to the root. The motion check verifies attachment through the weight shift. Timing and joint rotations are estimates. Compare them unloaded. The player must restart the shot to watch it again.

## Original black worker study

This is an offline Blender study for the close camera in *Lawn of the Ants*. The editable model, lights and environment are built entirely from local Python code. The images and motion study show the intended look. Real-time rendering and game integration still need separate performance and readability tests.

### Reproduce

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

### Art and motion checks

One scene unit represents one millimetre. The worker faces +X with Z up and rests on the clay at Z = 0. The [worker references](../references/worker/) include the specimen CASENT0178774. The black garden ant's projected head, eyes, pronotum, waist and limb spans guide the model. The extended abdomen, hair placement, gait, antenna sweeps and amber solid morsel are artistic estimates. See the [flowerpot references](../references/flowerpot/) for the setting. No reference images are embedded or needed to render.

The two views for inspection use all feet planted. The beauty shot shows a different step. The moving shot samples the leg solver every sixteenth of a stride, stores absolute shape keys and moves the worker 0.94 mm per cycle. The camera follows 82% of that displacement. The script checks the keyed leg times and root motion before rendering. The saved scene plays without drivers or Python callbacks. Camera aperture and light intensities are tuned visually in scene units.

Run the separate flat-ground gait checks from this directory.

```sh
blender --background --factory-startup --disable-autoexec -t 8 --python-exit-code 2 --python test_gait.py
```

The gait checks sample support and mesh intersections. They do not simulate carrying forces, turning, wet clay contact or uneven terrain. Before real-time use, test simpler meshes, baked material maps and a smaller gait representation at the actual game camera distances.

## Third pass and overhead material test

Run from here in a separate Blender 5.3 process. Choose METAL on a Mac or OPTIX on a supported NVIDIA GPU. The script refuses CPU fallback if it cannot select the specified device. It never provisions a machine. Run the small preview first. Each job writes both species under its own target directory. Use a fresh checkout or save previous results elsewhere before repeating a job.

```sh
for job in 'preview 976 12' 'matched 1920 96' 'field 2560 144' 'dorsal 256 96'; do
  set -- $job
  blender -b --factory-startup --disable-autoexec --python-exit-code 2 -P field.py -- OPTIX "$@"
done
```

Use a POSIX shell for this loop. For a matched baseline run the same field.py with the worker modules from 5fbe064 in a separate directory. The field portrait changes camera and lights too. Use the matched pair to judge anatomy. The dorsal output is data. In each 256 × 64 straight-alpha PNG, RG encodes signed XY normal components mapped into 0–1, B is roughness and A is coverage. Use linear sampling with mipmaps, no sRGB conversion. The overhead coordinates are ((x + 3.5) / 6, 0.5 − y / 1.5) in the worker's local millimeters. Rotate sampled normals with the worker before lighting. Use only for static upper shell surfaces. A projection cannot describe the underside or moving legs.

The rig job in pair.py saves the same animated scene as motion without rendering the frames. Use it before check_motion.py to validate a revision cheaply.

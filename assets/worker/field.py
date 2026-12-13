"""Matched worker comparisons. Blender 5.3, factory startup, no external files."""

import argparse
import sys
import time

import bpy
from pathlib import Path
from mathutils import Vector

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here))
import pair, render


def configure_device(scene, backend):
    devices = bpy.context.preferences.addons["cycles"].preferences
    devices.compute_device_type = backend
    devices.refresh_devices()
    for d in devices.devices:
        d.use = d.type == backend
    enabled = [d.name for d in devices.devices if d.use]
    if not enabled:
        raise RuntimeError("No " + backend + " device")
    scene.cycles.device = "GPU"
    print("DEVICE", backend, enabled, flush=True)


def light(scene):
    # Broad cool opening in the foliage, warm key and narrow back edge.
    lamps = bpy.data.objects
    key = lamps["LIGHT-sun"]
    key.location = (-2.5, 3.5, 5.5)
    render.aim(key, (0, 0, 0.85))
    key.data.angle = 0.045
    key.data.energy = 3.65
    key.data.color = (1, 0.88, 0.72)
    fill = lamps["LIGHT-sky streak"]
    fill.location = (2.7, -2.8, 4.4)
    fill.data.energy = 225
    fill.data.size, fill.data.size_y = 5.5, 3.4
    render.aim(fill, (0, 0, 0.85))
    rim = lamps["LIGHT-raking edge"]
    rim.data.energy = 72
    rim.data.size_y = 1.1
    lamps["LIGHT-eye catch"].data.energy = 8
    scene.world.color = (0.56, 0.70, 0.86)
    scene.view_settings.exposure = -0.28
    cam = scene.camera
    cam.location = (5.44, -9.15, 4.31)
    render.aim(cam, (0.09, 0, 0.78))
    cam.data.dof.focus_distance = (cam.location - Vector((0.86, -0.35, 0.96))).length
    cam.data.dof.aperture_fstop = 0.176
    cam.data.lens = 57


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument("backend", choices=("OPTIX", "CUDA", "METAL"))
    parser.add_argument("kind", choices=("preview", "matched", "fieldpreview", "field", "dorsal"))
    parser.add_argument("width", type=int)
    parser.add_argument("samples", type=int)
    opts = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    backend, kind, width, samples = opts.backend, opts.kind, opts.width, opts.samples
    if not (64 <= width <= 8192 and 1 <= samples <= 4096):
        parser.error("Expected width 64–8192, samples 1–4096.")
    height = width // 4 if kind == "dorsal" else width * 9 // 16
    out = here / "target" / kind
    out.mkdir(parents=True, exist_ok=True)
    for name in ("rubra", "niger"):
        start = time.monotonic()
        red = name == "rubra"
        scene, root, mats, limbs = render.setup(pose=0.18, red=red, carry=False)
        pair.configure(scene, False)
        configure_device(scene, backend)
        scene.cycles.adaptive_threshold = 0.009
        if kind.startswith("field"):
            light(scene)
        if kind == "dorsal":
            import dorsal

            dorsal.prepare(scene, limbs)
        render.still(scene, str(out / name), width, height, samples)
        print("DONE", name, round(time.monotonic() - start, 2), flush=True)


if __name__ == "__main__":
    run()

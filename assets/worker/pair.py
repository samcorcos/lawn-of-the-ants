"""Matching views of two adult workers for review. No external art, no scripted drivers."""
import argparse
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import head
import legs
import render

COUNT = 48


def configure(scene, metal):
    if metal:
        cycles = bpy.context.preferences.addons['cycles'].preferences
        cycles.compute_device_type = 'METAL'
        cycles.refresh_devices()
        for device in cycles.devices:
            device.use = device.type == 'METAL'
        if not any(d.use for d in cycles.devices):
            raise RuntimeError("No local Metal device. Drop --metal to use CPU.")
        scene.cycles.device = 'GPU'
    scene.frame_end = COUNT
    scene.render.use_persistent_data = True
    scene.render.image_settings.color_mode = 'RGB'
    scene.cycles.max_bounces = 4
    scene.render.fps = 24
    cam = scene.camera
    focus = Vector((.03, 0., .79))
    cam.location = (3.82, -10.65, 5.85)
    cam.data.lens = 58
    render.aim(cam, focus)
    cam.data.dof.focus_distance = (cam.location - Vector((.42, -.19, .88))).length
    cam.data.dof.aperture_fstop = .265
    scene.view_settings.exposure = -.18
    bpy.data.objects['LIGHT-eye catch'].data.energy = 38
    bpy.data.objects['LIGHT-raking edge'].data.energy = 120
    bpy.data.objects['LIGHT-sky streak'].data.energy = 161
    # A small window in the foliage gives hairs and eye facets a bright edge.
    rim = bpy.data.objects['LIGHT-raking edge']
    rim.data.size, rim.data.size_y = 2.8, .48
    rim.data.color = (1., .91, .78)
    sun = bpy.data.objects['LIGHT-sun'].data
    sun.angle, sun.energy = .078, 4.8
    scene.world.color = (.48, .63, .79)
    scene.render.filter_size = 1.12


def animate(scene, root, mats, limbs, red):
    render.cycle_keys(root, mats, limbs)
    head.animate(root, COUNT, red)
    # A small head dip during the pause, with the jaws and the entire
    # antenna assembly carried by the same neck. No global body bounce.
    pivot = render.add(scene, 'Neck · sampling', xyz=(.59, 0., .94))
    pivot.parent = root
    pivot.empty_display_size = .1
    for piece in list(root.children):
        if piece.name.startswith('GEO-Head-'):
            piece.parent = pivot
            piece.location -= pivot.location
    # Art-directed roll and pitch around the thoracic sockets. Legs
    # stay in root space, so planted feet keep their exact ground targets.
    trunk = render.add(scene, 'Thorax · weight transfer', xyz=(0., 0., .71))
    trunk.parent = root
    trunk.empty_display_size = .07
    for piece in list(root.children):
        if piece != trunk and piece not in limbs:
            piece.parent = trunk
            piece.location -= trunk.location
    camera = scene.camera
    x0 = camera.location.x
    # Stop at a six-footed support phase to sample the air. Re-use the
    # steady walk shape keys. Translation is locked to the same gait index.
    for frame in range(1, COUNT+1):
        u = frame - 1
        step = min(u, 16) + max(0, u - 32)
        if 12 < u < 20:
            step = 16 - (20-u)**2 / 16
        if 28 < u < 36:
            step = 16 + (u-28)**2 / 16
        # Offset the two performances without changing distance or
        # endpoints. One reaches the pause sooner and lingers longer.
        if red:
            if u < 20:
                step += .012 * step * (16 - step)
            elif u > 28:
                step -= .014 * (step - 16) * (31 - step)
        phase = math.tau * step / render.PER_STRIDE
        roll = math.sin(phase)
        trunk.rotation_euler.x = .031 * roll
        trunk.rotation_euler.y = .014 * math.sin(2 * phase)
        trunk.rotation_euler.z = .009 * roll
        trunk.keyframe_insert(data_path='rotation_euler', frame=frame)
        for leg in limbs:
            keys = leg.data.shape_keys
            keys.eval_time = step * keys.key_blocks[1].frame
            keys.keyframe_insert(data_path='eval_time', frame=frame)
        scan = math.exp(-((u-(22. if red else 26.))/5.)**2)
        pivot.rotation_euler.y = .014 * math.sin(math.pi * step / 4) + .083 * scan
        pivot.rotation_euler.z = (.051 if red else -.051) * scan
        pivot.keyframe_insert(data_path='rotation_euler', frame=frame)
        root.location.x = (step / render.PER_STRIDE - 1.) * legs.STRIDE
        root.keyframe_insert(data_path='location', frame=frame)
        camera.location.x = x0 + .81 * root.location.x
        camera.keyframe_insert(data_path='location', frame=frame)
    for obj in [root, camera, trunk, pivot] + [o.data.shape_keys for o in limbs]:
        render.linear_action(obj)
    scene.frame_set(21)


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument('species', choices=['rubra', 'niger'])
    parser.add_argument('job', choices=["preview","portrait","motion","rig"])
    parser.add_argument('--metal', action='store_true')
    parser.add_argument('--carry', action='store_true')
    opts = parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    red = opts.species == 'rubra'
    name = opts.species + ('-load' if opts.carry else '')
    out = HERE / 'target' / 'pair' / name
    out.mkdir(parents=True, exist_ok=True)
    moving = opts.job in ('motion','rig')
    scene, root, mats, limbs = render.setup(pose=0 if moving else .18, red=red, carry=opts.carry)
    scene.name = 'Myrmica rubra' if red else 'Lasius niger'
    root.name = scene.name + ' · worker'
    configure(scene, opts.metal)
    if not moving:
        preview = opts.job == 'preview'
        w = 864 if preview else 1920
        render.still(scene, str(out / opts.job), w, w*9//16, 8 if preview else 48)
        return
    animate(scene, root, mats, limbs, red)
    scene.render.resolution_x, scene.render.resolution_y = 960, 540
    scene.cycles.samples = 10
    scene.render.filepath = '//frames/' + name + '_'
    scene.render.use_overwrite = False
    bpy.ops.wm.save_as_mainfile(filepath=str(out / (name+'.blend')), compress=True)
    if opts.job == 'motion':
        bpy.ops.render.render(animation=True)


if __name__ == '__main__':
    run()

"""Rebuild the static tactical environment. No game state or workers are in this render."""
import argparse
from pathlib import Path
import sys
import bpy
from mathutils import Vector
from math import radians

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))


def build(empty=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    import soil, nests, clay, foliage, clover, food
    for layer in (soil, nests, clay, foliage, clover):
        layer.build()
    if not empty:
        food.build()
    rig = bpy.data.cameras.new('Tactical')
    rig.type = 'ORTHO'
    rig.ortho_scale = 1200
    rig.clip_end = 3500
    scene.camera = bpy.data.objects.new('Tactical', rig)
    scene.collection.objects.link(scene.camera)
    scene.camera.location = (600, 400, 1750)
    sun = bpy.data.lights.new('Late afternoon', 'SUN')
    sun.color = (1., .855, .68)
    sun.energy = 6.3
    sun.angle = radians(4)
    obj = bpy.data.objects.new('Key', sun)
    scene.collection.objects.link(obj)
    obj.rotation_euler = Vector((-.65, -.68, -.68)).to_track_quat('-Z','Y').to_euler()
    scene.world = bpy.data.worlds.new('Cool sky')
    scene.world.node_tree.nodes['Background'].inputs['Color'].default_value = (.31, .399, .54, 1.)
    scene.render.engine = 'CYCLES'
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 3
    scene.cycles.transparent_max_bounces = 5
    scene.cycles.sample_clamp_indirect = 5
    scene.cycles.seed = 263
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    return scene


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--width',type=int,default=3600)
    parser.add_argument('--samples',type=int,default=24)
    parser.add_argument('--save',action='store_true')
    parser.add_argument('--empty',action='store_true')
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    scene = build(args.empty)
    scene.cycles.samples = args.samples
    scene.render.resolution_x = args.width
    scene.render.resolution_y = args.width*2//3
    scene.render.resolution_percentage = 100
    target = ROOT / 'target'
    target.mkdir(exist_ok=True)
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.image_settings.quality = 96
    scene.render.filepath = str(target / ('loam.jpg' if args.width >= 3000 else 'test.jpg'))
    if args.save:
        bpy.ops.wm.save_as_mainfile(filepath=str(target / 'loam.blend'), compress=True)
    if args.empty:
        # Keep only the ground windows needed where a finite patch can run out.
        scene.render.use_border = scene.render.use_crop_to_border = True
        for name, x, y in [('plum',600,645), ('fly',170,266), ('larva',1030,540)]:
            scene.render.border_min_x = (x-100)/1200
            scene.render.border_max_x = (x+90)/1200
            scene.render.border_min_y = (800-y-95)/800
            scene.render.border_max_y = (800-y+80)/800
            scene.render.filepath = str(target / (name+'.jpg'))
            bpy.ops.render.render(write_still=True)
    else:
        bpy.ops.render.render(write_still=True)

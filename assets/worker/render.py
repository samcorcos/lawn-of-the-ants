"""Worker study. Run only with Blender --background --disable-autoexec.

Script entry resets the temporary process to an empty factory scene.
See README for launch commands and outputs.
"""
import argparse
from array import array
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
OUTPUT = HERE / 'target' / 'studio'
sys.path.insert(0, str(HERE))
import body
import cuticle
import head
import legs
import rim

FRAMES = 32
PER_STRIDE = 16


def aim(obj, at):
    obj.rotation_euler = (Vector(at) - obj.location).to_track_quat('-Z', 'Y').to_euler()


def add(scene, label, data=None, xyz=(0, 0, 0)):
    obj = bpy.data.objects.new(label, data)
    scene.collection.objects.link(obj)
    obj.location = xyz
    return obj


def illuminate(scene, neutral):
    scene.world = bpy.data.worlds.new('Clear skylight')
    if neutral:
        scene.world.use_nodes = True
        background = scene.world.node_tree.nodes.get('Background')
        background.inputs['Color'].default_value = (.58, .58, .58, 1.)
    else:
        scene.world.color = (.63, .78, .99)

    def card(name, pos, watts, size, rgb, target=(0,0,.77)):
        lamp = bpy.data.lights.new(name, 'AREA')
        obj = add(scene, 'LIGHT-' + name, lamp, pos)
        lamp.color, lamp.energy = rgb, watts
        lamp.shape = 'RECTANGLE'
        lamp.size, lamp.size_y = size
        aim(obj, target)
        return obj

    if neutral:
        card('softbox', (-3,-3,6), 395, (5, 4), (1., .978, .938))
        card('strip', (3,1,3), 122, (2, 5), (.86, .93, 1))
        card('return', (2,-4,1), 90, (5,2), (1.,.97,.91))
        return
    sun = bpy.data.lights.new('Late afternoon', 'SUN')
    sun.color = (1., .836, .637)
    sun.energy = 5.1
    sun.angle = .137
    aim(add(scene, 'LIGHT-sun', sun, (-4.2, 1.2, 4.25)), (0,0,0))
    card('sky streak', (1.8,-3.2,5.2), 180, (4.4,1.7), (.67,.855,1.))
    card('raking edge', (-1,3.1,2.55), 93, (4.9,.65), (1.,.82,.47))
    card('garden fill', (-5,1.55,5.5), 231, (5.2,3.7), (.93,1.,.8),(-4.1,7.2,0))
    card('eye catch', (3.1,-2.53,1.71), 28, (.73,.68), (1.,.97,.91), (1,0,.7))


def setup(study=False, pose=0., *, red=False, carry=True):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = 'Worker · inspection' if study else 'Worker · late sun'
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = .001
    scene.unit_settings.length_unit = 'MILLIMETERS'
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = 8
    scene.cycles.samples = 48
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 5
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    scene.cycles.use_animated_seed = False
    scene.cycles.sample_clamp_indirect = 6.
    scene.cycles.adaptive_threshold = .017
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.view_settings.exposure = .10 if not study else .0
    scene.render.fps = 24
    scene.frame_start, scene.frame_end = 1, FRAMES
    if not study:
        rim.build()
    root = add(scene,'Worker • 4 mm')
    root.empty_display_size = .28
    mats = cuticle.make()
    if red:
        import rubra
        cuticle.rubra(mats)
        rubra.build(root, mats)
    else:
        body.build(root, mats)
    head.build(root, mats, red=red, carry=carry)
    limbs = legs.build(root,mats,phase=pose)
    illuminate(scene, study)
    lens = bpy.data.cameras.new('Measured ortho' if study else 'Macro prime')
    cam = add(scene,'CAM-worker', lens, (3.85,-9.85,4.37))
    lens.clip_start = .005
    lens.clip_end = 200.
    scene.camera = cam
    if study:
        lens.type = 'ORTHO'
        lens.ortho_scale = 6.7
    else:
        lens.lens = 52
        aim(cam,(.15,0,.79))
        lens.dof.use_dof = True
        lens.dof.aperture_fstop = .55
        lens.dof.aperture_blades = 9
        lens.dof.focus_distance = (cam.location-Vector((.29,-.05,.83))).length
    return scene,root,mats,limbs


def still(scene, name, width, height, samples):
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.cycles.samples = samples
    scene.render.filepath = str(OUTPUT / (name+'.png'))
    bpy.ops.render.render(write_still=True)


def inspection(scene):
    """Same sensor width and image dimensions for both comparisons."""
    cam = scene.camera
    for name, location, target in (
        ('side', (.35,-15.,.83), (.35,0,.83)),
        ('dorsal', (.35,0.,15.), (.35,0.,0.))
    ):
        cam.location = location
        if name == 'side':
            aim(cam,target)
        else:
            cam.rotation_euler = (0,0,0)
        still(scene, name, 1600, 1120, 22)


def linear_action(owner):
    action = owner.animation_data.action
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for curve in bag.fcurves:
                    for point in curve.keyframe_points:
                        point.interpolation = 'LINEAR'


def cycle_keys(root, mats, limbs):
    """Bake 16 exact leg poses per stride. No dependency on Python at playback."""
    for obj in limbs:
        obj.shape_key_add(name='Gait start', from_mix=False)
        obj.data.shape_keys.use_relative = False
    for step in range(1, FRAMES):
        pose = legs.build(root, mats, phase=step / PER_STRIDE)
        for obj, sample in zip(limbs,pose,strict=True):
            mesh = sample.data
            if len(obj.data.vertices) != len(mesh.vertices):
                raise ValueError('Gait topology differs across frames')
            coords = array('f', [0.]) * (len(mesh.vertices) * 3)
            mesh.vertices.foreach_get('co', coords)
            block = obj.shape_key_add(name=f'Step {step:02d}', from_mix=False)
            block.interpolation = 'KEY_LINEAR'
            block.data.foreach_set('co',coords)
            bpy.data.objects.remove(sample,do_unlink=True)
            bpy.data.meshes.remove(mesh)
    for obj in limbs:
        keys = obj.data.shape_keys
        keys.key_blocks[0].interpolation = 'KEY_LINEAR'
        for frame in range(1,FRAMES+1):
            phase = frame - 1
            keys.eval_time = keys.key_blocks[phase].frame
            keys.keyframe_insert(data_path='eval_time',frame=frame)
        linear_action(keys)


def walk(scene, root, mats, limbs):
    cycle_keys(root, mats, limbs)
    cam = scene.camera
    # Lift only the tracking camera. At the lower still angle the far
    # forefoot crosses the amber morsel during most of the step.
    focus = Vector((.15, 0, .79))
    offset = cam.location - focus
    elevation = math.asin(offset.z / offset.length) + math.radians(12)
    horizontal = Vector((offset.x, offset.y, 0)).normalized()
    cam.location = focus + offset.length * (
        horizontal * math.cos(elevation) + Vector((0, 0, math.sin(elevation)))
    )
    aim(cam, focus)
    cam.data.dof.focus_distance = (cam.location - Vector((.29, -.05, .83))).length
    base_x = cam.location.x
    for frame in (1,FRAMES):
        cycles = (frame - 1) / PER_STRIDE
        root.location.x = legs.STRIDE*(cycles - .5)
        root.keyframe_insert(data_path='location', frame=frame)
        cam.location.x = base_x + root.location.x * .82
        cam.keyframe_insert(data_path='location', frame=frame)
    linear_action(root)
    linear_action(cam)
    # Funiculus origins are the two elbows. Pivot the fine hair meshes too.
    for suffix, side in (('L',1),('R',-1)):
        for part in ('Funiculus-','Funiculus-setae-'):
            sensor = bpy.data.objects['GEO-Head-' + part + suffix]
            for frame in range(1,FRAMES+1):
                # Two vertical probes per lateral sweep. Both close exactly
                # at frame 33, with one normal step from frame 32 to 1.
                a = math.tau * (frame - 1) / FRAMES
                sensor.rotation_euler.y = .19 * math.sin(2*a + side)
                sensor.rotation_euler.z = side * .22 * math.sin(a + side*2.5)
                sensor.keyframe_insert(data_path='rotation_euler', frame=frame)
            linear_action(sensor)
    scene.render.use_persistent_data = True
    scene.render.resolution_x = 896
    scene.render.resolution_y = 504
    scene.cycles.samples = 8
    scene.frame_set(9)
    scene.render.filepath = '//frames/rim_'
    scene.render.use_overwrite = False
    bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / 'worker.blend'),compress=True)
    for frame in range(1,FRAMES+1):
        scene.frame_set(frame)
        assert abs(root.location.x - legs.STRIDE*((frame-1)/PER_STRIDE-.5)) < 1e-5
        for obj in limbs:
            keys = obj.data.shape_keys
            actual = keys.eval_time
            expected = keys.key_blocks[frame-1].frame
            assert abs(actual-expected)<1e-5
    print('Validated worker translation and leg poses for', FRAMES, 'frames',flush=True)
    bpy.ops.render.render(animation=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('mode', choices=('preview','hero','inspect','walk'))
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    OUTPUT.mkdir(exist_ok=True,parents=True)
    scene,root,mats,limbs = setup(args.mode == 'inspect', .1875 if args.mode in ('preview','hero') else 0.)
    if args.mode == 'preview':
        still(scene,'preview',640,360,12)
    elif args.mode == 'hero':
        still(scene,'worker',1920,1080,48)
    elif args.mode == 'inspect':
        inspection(scene)
    elif args.mode == 'walk':
        walk(scene,root,mats,limbs)


if __name__ == '__main__':
    main()

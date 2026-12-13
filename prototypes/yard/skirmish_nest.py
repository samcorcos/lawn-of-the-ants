"""Render a yard entrance centered on a transparent 264-unit square.

blender --background --factory-startup --disable-autoexec --threads 3 \
    --python skirmish_nest.py -- --preview

Omit --preview to render the runtime PNG. No external textures required.
"""

from math import hypot, radians
from pathlib import Path
import runpy
import sys

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
TACTICAL = HERE.parents[1] / 'crates' / 'grass' / 'tactical'
COVERAGE = 'Yard edge'


def entrance():
    # Keep the same grain sizes and worker scale as the tactical field.
    nest = runpy.run_path(str(TACTICAL / 'nests.py'))
    mat = nest['_deposit']()
    seed, trail = 67, -.82
    surface = nest['_cone']('Apron', mat, 0, 0, seed, trail)
    nest['_scatter']('Crumbs', mat, surface, 0, 0, seed, trail, nest['_icosahedron']())

    # Preserve individual crumbs beyond the toe of the slope. The irregular
    # edge fades onto whatever patch of terrain was rolled for this map.
    for obj in bpy.context.scene.objects:
        mesh = obj.data
        apron = obj.name.startswith('Apron')
        inner, outer = (61, 101) if apron else (82, 110)
        alpha = mesh.attributes.new(COVERAGE, 'FLOAT', 'POINT')
        pigment = mesh.color_attributes[nest['TINT']]
        values = []
        for v in mesh.vertices:
            x, y, z = v.co
            r = hypot(x, y)
            if apron:
                if r < 22:
                    # Free of the tactical scene's continuous ground plane,
                    # the tunnel can descend well below the soil surface.
                    rough = nest['_noise'](x*.39, y*.39, 17)
                    ledge = nest['_fade'](9, 19, hypot(x+1.8, y-2.1) + rough)
                    floor = 1 - nest['_fade'](3, 14, z)
                    v.co.z += floor * (-11 + 13 * ledge + 2.5 * rough)
                    col = pigment.data[v.index].color
                    for i, value in enumerate(nest['SAND']):
                        col[i] += value * floor * (.29 + .37 * ledge + .16 * rough)
                else:
                    v.co.z = max(0, z)
            drift = 5 * nest['_noise'](x*.074, y*.074, 5.3)
            values.append(1 - nest['_fade'](inner, outer, r + drift))
        alpha.data.foreach_set('value', values)
        mesh.update()

    nodes, link = mat.node_tree.nodes, mat.node_tree.links.new
    bs = nodes.get('Principled BSDF')
    edge = nodes.new('ShaderNodeAttribute')
    edge.attribute_name = COVERAGE
    edge.location = (-300, -300)
    link(edge.outputs['Fac'], bs.inputs['Alpha'])
    tint = nodes.new('ShaderNodeMixRGB')
    tint.blend_type = 'MULTIPLY'
    tint.location = (-70, 520)
    tint.inputs[0].default_value = 1
    tint.inputs[2].default_value = (1., .86, .61, 1.)
    link(bs.inputs['Base Color'].links[0].from_socket, tint.inputs[1])
    link(tint.outputs[0], bs.inputs['Base Color'])


def render(preview):
    # Work in an isolated scene, including when invoked from an open project.
    scene = bpy.data.scenes.new('Yard entrance')
    bpy.context.window.scene = scene
    entrance()
    camera = bpy.data.cameras.new('Overhead')
    camera.type = 'ORTHO'
    camera.ortho_scale = 264
    camera.clip_end = 500
    scene.camera = bpy.data.objects.new(camera.name, camera)
    scene.collection.objects.link(scene.camera)
    scene.camera.location = (0, 0, 240)

    # Match the existing workers' shadows extending down and right.
    sun = bpy.data.lights.new('Afternoon', 'SUN')
    sun.color = (1., .824, .59)
    sun.energy = 6.6
    sun.angle = radians(5)
    obj = bpy.data.objects.new('Afternoon', sun)
    scene.collection.objects.link(obj)
    obj.rotation_euler = Vector((.61, -.72, -.77)).to_track_quat('-Z', 'Y').to_euler()
    scene.world = bpy.data.worlds.new('Sky')
    scene.world.node_tree.nodes['Background'].inputs['Color'].default_value = (.34, .37, .42, 1)
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'

    output = HERE / 'target' / 'nest' / 'preview.png' if preview else HERE / 'skirmish_nest.png'
    output.parent.mkdir(parents=True, exist_ok=True)
    render = scene.render
    render.engine = 'CYCLES'
    render.threads_mode = 'FIXED'
    render.threads = 3
    scene.cycles.device = 'CPU'
    scene.cycles.seed = 263
    scene.cycles.samples = 8 if preview else 64
    scene.cycles.max_bounces = 4
    scene.cycles.transparent_max_bounces = 8
    scene.cycles.use_denoising = True
    render.film_transparent = True
    render.resolution_percentage = 100
    render.resolution_x = render.resolution_y = 528 if preview else 792
    render.image_settings.file_format = 'PNG'
    render.image_settings.color_mode = 'RGBA'
    render.image_settings.color_depth = '8'
    render.filepath = str(output)
    if scene.camera is None:
        raise RuntimeError('No overhead camera')
    bpy.ops.render.render(scene=scene.name, write_still=True)


if __name__ == '__main__':
    render('--preview' in sys.argv)

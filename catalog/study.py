"""Antscan worker studies. Requires the local verified STL files from fetch.py.

blender --background --factory-startup --disable-autoexec --threads 5 \
    --python study.py -- --preview

Omit --preview for full plates. Add --metal for local Apple GPU rendering.
Pass scan codes such as 11-10 11-08 after -- to select specific plates.
Only the pose of the entire specimen relative to the lens and its uniform
display scale are changed. All source triangles, including scan defects,
are retained. Pigment, reflectance, lighting and background are interpretive.

Antscan · GAGA, CC BY 4.0, https://creativecommons.org/licenses/by/4.0/
CASENT0745018 https://biomedisa.info/antscan/specimen/1098
https://doi.org/10.35097/zush21ndhf8ctt8v
CASENT0745065 https://biomedisa.info/antscan/specimen/1492
https://doi.org/10.35097/eb1pckwn5jtjg5f8
CASENT0745057 https://biomedisa.info/antscan/specimen/517
https://doi.org/10.35097/qub0ptc007rckzpd
CASENT0745055 https://biomedisa.info/antscan/specimen/3331
https://doi.org/10.35097/vuc32hzjeusz85vp
"""

import hashlib
import json
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector
import numpy as np

ROOT = Path(__file__).resolve().parent
DATA = ROOT / 'downloads'
OUT = ROOT / 'target'
LICENSE = 'https://creativecommons.org/licenses/by/4.0/'
FONTS = Path('/System/Library/Fonts')
# Eye direction in original STL axes, up vector, and illustrative albedo.
VIEWS = {
    '10-19': ((-1., .51, -.20), (0., 1., -.11), (.109, .022, .008)),
    '11-32': ((1.14, -1., -.24), (1., 0., .23), (.020, .014, .011)),
    '11-10': ((.54, .03, -1.), (0., -1., .08), (.078, .028, .011)),
    '11-08': ((.52, .11, -1.), (0., -1., .08), (.078, .028, .011)),
}


def point(x, y, z=0):
    return Vector(((x - 900) / 600, (600 - y) / 600, z))


def emission(name, color):
    material = bpy.data.materials.new(name)
    nodes, link = material.node_tree.nodes, material.node_tree.links.new
    glow = nodes.new('ShaderNodeEmission')
    glow.inputs[0].default_value = (*color, 1.)
    link(glow.outputs[0], nodes['Material Output'].inputs['Surface'])
    return material


def camera_only(obj, mat):
    obj.data.materials.append(mat)
    obj.visible_shadow = obj.visible_glossy = obj.visible_diffuse = False
    obj.visible_transmission = obj.visible_volume_scatter = False
    bpy.context.scene.collection.objects.link(obj)


def backdrop():
    mesh = bpy.data.meshes.new('Backdrop')
    corners = [(-5, -5), (-5, 1205), (1805, 1205), (1805, -5)]
    mesh.from_pydata([point(x, y, -3) for x, y in corners], [], [(0, 1, 2, 3)])
    mat = emission('Deep forest', (0, 0, 0))
    nodes, link = mat.node_tree.nodes, mat.node_tree.links.new
    distance = nodes.new('ShaderNodeVectorMath')
    distance.operation = 'DISTANCE'
    distance.inputs[1].default_value = point(1260, 495, -3)
    link(nodes.new('ShaderNodeNewGeometry').outputs['Position'], distance.inputs[0])
    halo = nodes.new('ShaderNodeMapRange')
    halo.interpolation_type = 'SMOOTHERSTEP'
    halo.inputs['From Max'].default_value = 1.76
    link(distance.outputs['Value'], halo.inputs[0])
    gradient = nodes.new('ShaderNodeMixRGB')
    gradient.inputs[1].default_value = (.037, .061, .062, 1.)
    gradient.inputs[2].default_value = (.006, .012, .013, 1.)
    link(halo.outputs[0], gradient.inputs[0])
    link(gradient.outputs[0], nodes['Emission'].inputs[0])
    camera_only(bpy.data.objects.new('Backdrop', mesh), mat)


def captions(row, meta, index):
    paper = emission('Ivory', (1.36, 1.29, 1.09))
    copper = emission('Copper', (1.28, .52, .17))
    mist = emission('Mist', (.51, .61, .58))
    def font(filename):
        path = FONTS / filename
        return bpy.data.fonts.load(str(path)) if path.exists() else bpy.data.fonts.get('Bfont Regular')
    serif = font('Supplemental/Georgia Italic.ttf')
    sans = font('Helvetica.ttc')
    mono = font('Menlo.ttc')

    def label(x, y, text, height, face, mat, spacing=1, limit=550):
        letters = bpy.data.curves.new(text, 'FONT')
        if face:
            letters.font = face
        letters.body = text
        letters.resolution_u = 12
        letters.space_character = spacing
        obj = bpy.data.objects.new(text, letters)
        camera_only(obj, mat)
        obj.location = point(x, y, 2)
        bpy.context.view_layer.update()
        scale = min(height / obj.dimensions.y, limit / obj.dimensions.x) / 600
        if face == serif:
            scale = .203 if row['genus'] == 'Colobopsis' else .239
        obj.scale = (scale, scale, scale)

    # Use the supplied full specimen name. The workbook's separate epithet
    # disagrees for Colobopsis and the status field flags these records.
    genus, species = row['name'].split(' ', 1)
    caste = ' '.join((row['detail'], row['caste'])).strip().upper()
    label(80, 99, f'0{index}   /   {caste}   ·   MICRO-CT', 16, mono, copper, 1.14)
    label(78, 295, genus, 98, serif, paper)
    label(78, 406, species, 101, serif, paper)
    if row['status'] != 'valid':
        label(83, 533, 'Name as listed by Antscan.', 20, sans, mist)
    label(83, 480, row['subfamily'].upper(), 16, mono, mist, 1.27)
    label(82, 699, 'Preserved specimen', 23, sans, paper)
    label(82, 743, 'Original pose and surface geometry.', 22, sans, mist)
    label(82, 781, 'Color and lighting are interpretive.', 22, sans, mist)
    label(82, 819, 'Each plate is scaled independently.', 22, sans, mist)
    label(82, 974, meta['credit'], 23, sans, paper)
    label(82, 1016, f"SCAN {row['scan']}    /    CC BY 4.0", 16, mono, copper, 1.09)
    for i, link in enumerate([meta['source'], meta['doi'], LICENSE]):
        label(82, 1056 + 31*i, link, 18, sans, mist)


def specimen(row, meta):
    code = row['scan']
    path = DATA / (code + '.stl')
    with path.open('rb') as stream:
        if hashlib.file_digest(stream, 'sha256').hexdigest() != meta['sha256']:
            raise ValueError('Unexpected source hash')
    bpy.ops.wm.stl_import(filepath=str(path), forward_axis='Y', up_axis='Z', use_facet_normal=False)
    obj = bpy.context.object
    mesh = obj.data
    if len(mesh.polygons) != meta['triangles']:
        raise ValueError('Triangle count changed')
    mesh.polygons.foreach_set('use_smooth', np.ones(len(mesh.polygons), bool))
    view, up, pigment = VIEWS[code]
    z = Vector(view).normalized()
    x = Vector(up).cross(z).normalized()
    basis = Matrix((x, z.cross(x), z))
    vertices = np.empty(3 * len(mesh.vertices), dtype=np.float32)
    mesh.vertices.foreach_get('co', vertices)
    xyz = vertices.reshape(-1, 3) @ np.array(basis, dtype=np.float32).T
    center = (xyz.min(0) + xyz.max(0)) * .5
    width, height, _ = np.ptp(xyz, axis=0)
    scale = float(min(1095 / width, 1060 / height)) / 600
    obj.matrix_world = (Matrix.Translation(point(1184, 600)) @ Matrix.Scale(scale, 4)
                        @ Matrix.Translation(-Vector(center)) @ basis.to_4x4())
    cuticle = bpy.data.materials.new('Study pigment')
    bs = cuticle.node_tree.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value = (*pigment, 1.)
    bs.inputs['Roughness'].default_value = .35 if code == '10-19' else .36
    bs.inputs['IOR'].default_value = 1.53
    mesh.materials.append(cuticle)


def light(name, position, size, power, color):
    emitter = bpy.data.lights.new(name, 'AREA')
    emitter.shape = 'RECTANGLE'
    emitter.size, emitter.size_y = size
    emitter.energy, emitter.color = power, color
    obj = bpy.data.objects.new(name, emitter)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = point(1184, 600) + Vector(position)
    obj.rotation_euler = Vector(position).to_track_quat('Z', 'Y').to_euler()


def plate(code, preview, metal):
    row, = (r for r in json.loads((ROOT / 'scans.json').read_text()) if r['scan'] == code)
    meta = json.loads((DATA / (code + '.json')).read_text())
    if row['id'] not in meta['credit'] or row['doi'] != meta['doi'] or meta['license'] != 'CC BY 4.0':
        raise ValueError('Check scan identity and attribution')
    scene = bpy.data.scenes.new(code)
    bpy.context.window.scene = scene
    scene.world = bpy.data.worlds.new('Studio')
    scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.115, .145, .183, 1.)
    rig = bpy.data.cameras.new('Stacked view')
    rig.type = 'ORTHO'
    rig.ortho_scale = 3.
    scene.camera = bpy.data.objects.new('Stacked view', rig)
    scene.collection.objects.link(scene.camera)
    scene.camera.location = (0, 0, 6)
    specimen(row, meta)
    backdrop()
    captions(row, meta, list(VIEWS).index(code) + 1)
    light('Window', (-1.6, 2.7, 2.1), (3.2, 1.8), 170, (1., .91, .76))
    light('Strip', (1.8, 1.5, -.9), (2.8, .42), 175, (.54, .79, 1.))
    light('Return', (-1.7, -1.2, -.74), (2.2, .48), 83, (1., .52, .25))
    light('Card', (.4, -2.1, 2.6), (2.4, 2.), 54, (.99, .85, .72))
    if row['genus'] == 'Colobopsis':
        # Rake a narrow reflection across the lower edge of the head.
        light('Frontal fill', (-2.2, -.8, 2.8), (1.15, 2.), 65, (1., .88, .72))
    scene.render.engine = 'CYCLES'
    if metal:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'
        prefs.refresh_devices()
        if any(d.type == 'METAL' for d in prefs.devices):
            for device in prefs.devices:
                device.use = device.type == 'METAL'
            scene.cycles.device = 'GPU'
    scene.cycles.samples = 4 if preview else 40
    scene.cycles.max_bounces = 4
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.render.resolution_x, scene.render.resolution_y = 2700, 1800
    scene.render.resolution_percentage = 40 if preview else 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    name = row['name'].replace(' ', '-') + '-' + code + ('-draft' if preview else '')
    scene.render.filepath = str(OUT / (name + '.png'))
    if not scene.camera:
        raise RuntimeError('No camera')
    bpy.ops.render.render(scene=scene.name, write_still=True)


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    requested = [arg for arg in sys.argv if arg in VIEWS]
    for code in requested or VIEWS:
        plate(code, '--preview' in sys.argv, '--metal' in sys.argv)

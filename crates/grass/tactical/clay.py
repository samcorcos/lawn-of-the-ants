"""Partial chipped flowerpot, outside all worker routes. Six units per mm."""
import math
import random

import bmesh
import bpy
from mathutils import noise

CX, CY, R = 1163, -273, 425


def _mesh(name, verts, faces, mats, ids=None, smooth=True):
    mesh = bpy.data.meshes.new('MESH-Clay-' + name)
    mesh.from_pydata(verts, [], faces)
    for material in mats:
        mesh.materials.append(material)
    if ids is not None:
        mesh.polygons.foreach_set("material_index", ids)
    if smooth:
        mesh.polygons.foreach_set("use_smooth", [True] * len(faces))
    mesh.update()
    obj = bpy.data.objects.new('GEO-Clay-' + name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def _material(name, rgb, roughness):
    mat = bpy.data.materials.new('MAT-Clay-' + name)
    mat.diffuse_color = (*rgb, 1)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = mat.diffuse_color
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['IOR'].default_value = 1.47
    return mat


def _variegate(mat, scale, depth, amount):
    """Soft granular shading for garden details outside the main focal plane."""
    tree = mat.node_tree
    surface = tree.nodes.get('Principled BSDF')
    texture = tree.nodes.new('ShaderNodeTexNoise')
    texture.location = (-790, 200)
    texture.inputs['Scale'].default_value = scale
    texture.inputs['Detail'].default_value = 3.
    coord = tree.nodes.new('ShaderNodeTexCoord')
    coord.location = (-1030,200)
    tree.links.new(coord.outputs['Object'], texture.inputs['Vector'])
    ramp = tree.nodes.new('ShaderNodeValToRGB')
    ramp.location = (-470,300)
    for stop, weight, position in zip(ramp.color_ramp.elements, (1.-amount,1.+amount), (.31,.69)):
        stop.color = (*(v * weight for v in mat.diffuse_color[:3]), 1.)
        stop.position = position
    tree.links.new(texture.outputs['Fac'], ramp.inputs[0])
    tree.links.new(ramp.outputs[0], surface.inputs['Base Color'])
    bump = tree.nodes.new('ShaderNodeBump')
    bump.location = (-345,-90)
    bump.inputs['Strength'].default_value = .57
    bump.inputs['Distance'].default_value = depth
    tree.links.new(texture.outputs['Fac'], bump.inputs['Height'])
    tree.links.new(bump.outputs[0], surface.inputs['Normal'])


def _clay(name, raw):
    mat = _material(name, (.53, .175, .075), .88)
    tree = mat.node_tree
    bsdf = tree.nodes.get('Principled BSDF')
    link = tree.links.new

    def node(kind, x, y, label):
        value = tree.nodes.new('ShaderNode' + kind)
        value.location = (x, y)
        value.label = label
        return value

    def ramp(socket, x, y, label, stops):
        r = node('ValToRGB', x, y, label)
        elements = r.color_ramp.elements
        for i, (pos, rgb) in enumerate(stops):
            e = elements[i] if i < 2 else elements.new(pos)
            e.position = pos
            e.color = (*rgb, 1.0)
        link(socket, r.inputs[0])
        return r.outputs[0]

    coords = node('TexCoord', -1740, 0, 'Rim coordinates').outputs['Object']

    def noise(scale, y, label):
        tex = node('TexNoise', -1460, y, label)
        link(coords, tex.inputs['Vector'])
        tex.inputs['Scale'].default_value = scale
        tex.inputs['Detail'].default_value = 3.0
        tex.inputs['Roughness'].default_value = .64
        return tex.outputs['Fac']

    kiln = noise(.047, 600, 'Oxidation mottling')
    aggregate = noise(.69, 260, 'Fine mineral inclusions')
    grit = noise(2.2, -125, 'Unglazed surface')
    palette = [
        (.23, (.368, .095, .043)), (.48, (.466, .148, .064)), (.76, (.62, .248, .121))
    ] if not raw else [
        (.23, (.320, .095, .034)), (.48, (.62, .21, .089)), (.76, (.77, .327, .16))
    ]
    earth = ramp(kiln, -1165, 595, 'Burnt sienna', palette)
    chips = ramp(aggregate, -1165, 277, 'Oxide and feldspar', [
        (.335, (.08, .05, .02)), (.43, (.76, .72, .62)),
        (.56, (1., .97, .92)), (.69, (1.19, 1.19, 1.19))])
    mixed = node('MixRGB', -814, 528, 'Mineral flecks')
    mixed.blend_type = 'MULTIPLY'
    mixed.inputs[0].default_value = .62
    link(earth, mixed.inputs[1])
    link(chips, mixed.inputs[2])

    texture = node('TexVoronoi', -1460, -502, 'Pinholes')
    link(coords, texture.inputs['Vector'])
    texture.inputs['Scale'].default_value = .196
    pores = ramp(texture.outputs['Distance'], -1165, -502, 'Open pores', [
        (.096, (.13, .08, .06)), (.166, (.97, .97, .96)), (.185, (1., 1., 1.))])
    finish = node('MixRGB', -513, 488, 'Fired body')
    finish.blend_type = 'MULTIPLY'
    finish.inputs[0].default_value = .84
    link(mixed.outputs[0], finish.inputs[1])
    link(pores, finish.inputs[2])
    link(finish.outputs[0], bsdf.inputs['Base Color'])
    rough = ramp(aggregate, -824, 253, 'Matte clay', [
        (.26, (.79,)*3), (.74, (.94,)*3)])
    link(rough, bsdf.inputs['Roughness'])
    previous = None
    for i, (source, strength, dist) in enumerate([
            (pores, .91, .048), (aggregate, .81, .038), (grit, .75, .012)]):
        b = node('Bump', -794 + i*203, -144 - 106*i, 'Grain ' + str(i))
        b.inputs['Distance'].default_value = dist * (26 if raw else 12)
        b.inputs['Strength'].default_value = strength
        link(source, b.inputs['Height'])
        if previous is not None:
            link(previous, b.inputs['Normal'])
        previous = b.outputs['Normal']
    link(previous, bsdf.inputs['Normal'])
    return mat


def _point(u, d, z):
    # u measures signed arc length, d the depth into the pot from the outside.
    return (CX + (R-d)*math.sin(u/R), CY + (R-d)*math.cos(u/R), z)


def _rim():
    fired = _clay('Terracotta', False)
    broken = _clay('Fresh face', True)
    shadow = _material('Stained inner wall', (.29, .076, .029), .89)
    _variegate(shadow, .23, .52, .54)
    # A rolled outer shoulder, convex lip, worn groove and sloping inner wall.
    profile = [(0,-6),(0,19),(.5,27),(1.5,31),(4,34),(7,36),(11,37),
               (17,37.6),(27,38),(34,37.8),(41,37),(45,36),(48,34),
               (50,31),(51.5,27),(52.5,20),(54,17),(57,15.8),(60,16),
               (63,17.5),(67,18.5),(71,18.3),(75,16.8),(78,13),
               (80,7),(81,-3)]
    rows = []
    for (d,z),(dn,zn) in zip(profile,profile[1:]):
        count = max(1, math.ceil((dn-d)/.85))
        rows.extend((d+(dn-d)*i/count,z+(zn-z)*i/count) for i in range(count))
    rows.append(profile[-1])
    verts, faces, ids = [], [], []
    cols = len(rows)
    for i in range(641):
        u = -392 + i*.8
        warp = 1.15*math.sin(u*.03)+.58*math.sin(u*.093)
        for j,(d,z) in enumerate(reversed(rows)):
            n = noise.noise((u*.14,d*.13,z*.09))
            micro = noise.noise((u*.71,d*.63,z*.31))
            # The large fracture runs diagonally through the lip. A second,
            # shallower scallop breaks up the straight edge of its shoulder.
            v = u + 155 - .53*(d-34)
            chip = min(.85*(d-10), 27 - abs(v+.04*d)*.77, .75*(80-d))
            chip = max(chip, min(.76*(d-28), 14-abs(v-30), 66-d),
                       min(13-d*.8, 10-abs(u+292-.45*d)),
                       min(13-abs(d-47), 8-abs(u+32+.4*d)))
            cut = max(0., chip + 2.7*n + 1.5*micro)
            # A few angular facets pick up the sun on the fresh face.
            # Leave solid ceramic under the fracture, including through
            # the recessed groove where the profile is already very thin.
            if cut and z > 6:
                cut = min(cut, (z-5)*(.88+.1*n))
            height = z + .45*warp + .24*n + .13*micro - cut
            inset = d - warp + .22*n + min(4.,cut*.21)*micro
            verts.append(_point(u, inset, height))
            if i and j:
                p = len(verts)-1
                faces.append((p-cols-1, p-1, p, p-cols))
                ids.append(1 if cut>.35 else 2 if 51.5 < d < 61 or d>=78 else 0)
    obj = _mesh('Rolled lip', verts, faces, [fired, broken, shadow], ids)
    for face in obj.data.polygons:
        if face.material_index == 1:
            face.use_smooth = False


def _soil(rng):
    compost = _material('Compost', (.054,.027,.013), .94)
    _variegate(compost, .61, .9, .84)
    arc = [_point(-410+i*5,79,3.2) for i in range(108)]
    verts = [(CX,CY,2)] + arc
    _mesh('Soil',verts,[(0,i+1,i) for i in range(1,len(arc))],[compost])
    mats = [compost]
    for j,rgb in enumerate([(.019,.011,.007),(.088,.044,.025),(.135,.082,.044),
                            (.036,.021,.014),(.23,.16,.084)]):
        mat = _material('Loam '+str(j),rgb,.91)
        _variegate(mat,.73,.76,.63)
        mats.append(mat)
    mesh = bmesh.new()
    for i in range(1750):
        x,y = rng.uniform(930,1220),rng.uniform(-30,85)
        distance = math.hypot(x-CX, y-CY)
        if distance > R-79:
            continue
        size = .55 + rng.random()**3*5.4
        mat = rng.choices(range(6),weights=(22,30,15,6,24,3))[0]
        patch = bmesh.ops.create_icosphere(mesh, subdivisions=2 if size>4 else 1, radius=size)
        length = rng.uniform(.8,1.55)
        turn = rng.random()*math.tau
        for vert in patch['verts']:
            a,b,c = vert.co * rng.uniform(.72,1.23)
            vert.co = (x+length*a*math.cos(turn)-b*math.sin(turn),
                       y+length*a*math.sin(turn)+b*math.cos(turn), 3.1+c*.73)
            for face in vert.link_faces:
                face.material_index = mat
    data = bpy.data.meshes.new('MESH-Clay-Soil grains')
    for mat in mats:
        data.materials.append(mat)
    mesh.to_mesh(data)
    mesh.free()
    obj = bpy.data.objects.new('GEO-Clay-Soil grains',data)
    bpy.context.collection.objects.link(obj)


def build():
    _rim()
    _soil(random.Random(6724))

"""Dry sunlit loam. Six scene units per millimetre, Z=0 is the path plane."""
from math import cos, sin, tau
from random import Random

import bpy
import bmesh
from mathutils import noise
from mathutils.bvhtree import BVHTree


def _edge(x, y):
    # Broken, irregular limit of the compacted interior of the clearing.
    depth = min(x, 1200 - x, y, 800 - y)
    waviness = noise.noise((x * .007, y * .007, 5.8)) * 88
    corners = (abs(x - 600) / 600 * abs(y - 400) / 400) ** 3
    t = max(0., min(1., (162 - depth + waviness + 124 * corners) / 146))
    return t * t * (3 - 2 * t)


def _height(x, y, edge):
    # Fine displacement is shading only. Relief stays low under moving feet.
    coarse = noise.noise((x * .042, y * .042, 2.5))
    fine = noise.noise((x * .18, y * .18, 0.1))
    return -.12 + (.17 + edge * 1.30) * (coarse + fine * .26)


def _surface(name, color, pebbles=False):
    mat = bpy.data.materials.new('MAT-Yard-' + name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    tree = mat.node_tree
    link = tree.links.new
    bsdf = tree.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = .84 if pebbles else .94
    bsdf.inputs['IOR'].default_value = 1.46

    def node(kind, x, y, label):
        n = tree.nodes.new('ShaderNode' + kind)
        n.location = (x, y)
        n.label = label
        return n

    coords = node('TexCoord', -1770, 120, 'Surface units').outputs['Object']

    def grain(scale, detail, y, label):
        n = node('TexNoise', -1500, y, label)
        n.noise_dimensions = '3D' if pebbles else '2D'
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = .62
        link(coords, n.inputs['Vector'])
        return n.outputs['Fac']

    def ramp(socket, stops, x, y, label):
        n = node('ValToRGB', x, y, label)
        elements = n.color_ramp.elements
        for i, (position, rgb) in enumerate(stops):
            e = elements[i] if i < 2 else elements.new(position)
            e.position, e.color = position, (*rgb, 1.)
        link(socket, n.inputs[0])
        return n.outputs[0]

    def multiply(a, b, amount, x, y):
        n = node('MixRGB', x, y, 'Flecks')
        n.blend_type = 'MULTIPLY'
        n.inputs[0].default_value = amount
        link(a, n.inputs[1])
        link(b, n.inputs[2])
        return n.outputs[0]

    grit = grain(1.5, 2, -270, 'Fine sand')
    if pebbles:
        base = ramp(grit, [(p, tuple(k * v for v in color))
                           for p, k in ((.25, .43), (.71, 1.42))], -650, 290, 'Stone')
        heights = [(grit, .80, .47)]
    else:
        silt = grain(.016, 5, 750, 'Clay deposits')
        soil = ramp(silt, [(.22, (.292, .198, .118)), (.46, (.473, .336, .215)),
                           (.58, (.558, .405, .270)), (.77, (.669, .526, .361))],
                    -1190, 720, 'Buff dust')
        edges = node('Attribute', -1110, 370, 'Looser margins')
        edges.attribute_name = 'yard_margin'
        edge = node('MixRGB', -805, 690, 'Darker earth under roots')
        edge.blend_type = 'MULTIPLY'
        edge.inputs[2].default_value = (.365, .327, .30, 1.)
        link(edges.outputs['Fac'], edge.inputs[0])
        link(soil, edge.inputs[1])
        clods = grain(.23, 4, 270, 'Compressed clumps')
        values = ramp(clods, [(.27, (.18, .135, .094)), (.42, (.82, .78, .76)),
                              (.62, (1.06, 1.08, 1.1)), (.78, (1.36, 1.4, 1.45))],
                      -1120, 170, 'Crevices')
        # A second, finer patch scale breaks up the long crossing between nests.
        patches = grain(.042, 3, 1140, 'Sorted sand pockets')
        pockets = ramp(patches, [(.29, (.52, .45, .37)), (.46, (.95, .94, .93)),
                                 (.70, (1.31, 1.33, 1.35))],
                       -1130, 1140, 'Dry ridges and darker pockets')
        fines = multiply(edge.outputs[0], pockets, .58, -600, 1020)
        coarse = multiply(fines, values, .86, -564, 712)
        flecks = ramp(grit, [(.285, (.21, .19, .16)), (.53, (1., 1., 1.)),
                              (.745, (1.64, 1.71, 1.82))], -1120, -186, 'Quartz flecks')
        base = multiply(coarse, flecks, .75, -330, 440)
        grains = node('TexVoronoi', -1450, -665, 'Sand grain tops')
        grains.voronoi_dimensions = '2D'
        grains.inputs['Scale'].default_value = 1.08
        link(coords, grains.inputs['Vector'])
        cells = ramp(grains.outputs['Distance'],
                     [(.05, (.99,) * 3), (.56, (.18,) * 3), (.72, (.03,) * 3)],
                     -1140, -565, 'Packed particles')
        heights = [(clods, .80, .97), (cells, .69, .19), (grit, .62, .16)]
    link(base, bsdf.inputs['Base Color'])
    prev = None
    for i, (signal, strength, depth) in enumerate(heights):
        bump = node('Bump', -813 + 210 * i, -170 - i * 120, 'Relief')
        bump.inputs['Strength'].default_value = strength
        bump.inputs['Distance'].default_value = depth
        link(signal, bump.inputs['Height'])
        if prev is not None:
            link(prev, bump.inputs['Normal'])
        prev = bump.outputs['Normal']
    link(prev, bsdf.inputs['Normal'])
    return mat


def _mesh(name, verts, faces, materials, indices=None, smooth=None):
    mesh = bpy.data.meshes.new('GEO-Yard-' + name)
    mesh.from_pydata(verts, [], faces)
    for material in materials:
        mesh.materials.append(material)
    if indices is not None:
        mesh.polygons.foreach_set('material_index', indices)
    mesh.polygons.foreach_set('use_smooth', smooth if smooth is not None else [True] * len(faces))
    mesh.update()
    bpy.context.collection.objects.link(bpy.data.objects.new(mesh.name, mesh))
    return mesh


def _ground():
    verts, faces, margins = [], [], []
    cols = 303
    for j in range(203):
        for i in range(cols):
            x, y = (i - 1) * 4., (j - 1) * 4.
            edge = _edge(x, y)
            margins.append(edge)
            verts.append((x, y, _height(x, y, edge)))
            if i and j:
                k = len(verts) - 1
                faces.append((k - cols - 1, k - cols, k, k - 1))
    mesh = _mesh('sandy-loam', verts, faces, [_surface('silt', (.45, .30, .17))])
    attr = mesh.attributes.new('yard_margin', 'FLOAT', 'POINT')
    attr.data.foreach_set('value', margins)
    return BVHTree.FromPolygons(verts, faces)


def _stone_shape(level):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=level, radius=1.)
    bm.verts.index_update()
    shape = [tuple(v.co) for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return shape


def _scatter(rng, ground):
    materials = [_surface(name, color, True) for name, color in (
        ('gold grit', (.40, .235, .135)), ('sandstone', (.56, .386, .228)),
        ('quartz', (.71, .59, .43)), ('shale', (.158, .119, .094)),
        ('humus', (.080, .046, .027)), ('flint', (.275, .24, .21)),
    )]
    fine, coarse = _stone_shape(1), _stone_shape(2)
    verts, faces, ids, smooth = [], [], [], []

    def stone(x, y, radius, slot):
        points, tris = fine if radius < 1.75 else coarse
        aspect = rng.uniform(.55, .99)
        high = rng.uniform(.47, .95)
        angle = rng.random() * tau
        ca, sa = cos(angle), sin(angle)
        slope = rng.uniform(-.26, .26)
        # Cast against the actual tessellated soil so chips smaller than
        # one grid cell remain embedded even on sloping ground.
        hit = ground.ray_cast((x, y, 10.), (0., 0., -1.))[0]
        z = (hit.z if hit is not None else 0.) - rng.uniform(-.10, .29) * radius
        first = len(verts)
        rounded = rng.random() < .77
        for u, v, w in points:
            size = radius * rng.uniform(.79, 1.19)
            dx, dy = size * (u + slope * w), size * v * aspect
            verts.append((x + dx * ca - dy * sa, y + dx * sa + dy * ca,
                          z + size * (w * high + slope * u)))
        faces.extend((first + a, first + b, first + c) for a, b, c in tris)
        ids.extend([slot] * len(tris))
        smooth.extend([rounded] * len(tris))

    outcrop = _stone_shape(3)

    def shard(x, y, radius, slot):
        # Planar fractures weather to rounded edges. Each radial distance
        # is clipped by several tilted planes before adding fine pitting.
        points, tris = outcrop
        planes = []
        for i in range(6):
            a = tau * (i + rng.uniform(-.15, .15)) / 6
            planes.append((cos(a), sin(a), rng.uniform(-.40, .40), rng.uniform(.62, .94)))
        planes.append((rng.uniform(-.3, .3), rng.uniform(-.3, .3), 1., rng.uniform(.64, .88)))
        first = len(verts)
        rotation = rng.uniform(0, tau)
        ca, sa = cos(rotation), sin(rotation)
        aspect, height = rng.uniform(.63, .95), rng.uniform(.58, .98)
        for u, v, w in points:
            plane = max((a*u + b*v + c*w) / limit for a, b, c, limit in planes)
            size = radius * rng.uniform(.943, 1.047) / max(1., plane)
            verts.append((x + size * (u*ca - aspect*v*sa), y + size * (u*sa + aspect*v*ca),
                          -.09 * radius + height * w * size))
        faces.extend((first + a, first + b, first + c) for a, b, c in tris)
        ids.extend([slot] * len(tris))
        smooth.extend([slot in (0, 1, 2)] * len(tris))

    for _ in range(17200):
        x, y = rng.uniform(-2, 1202), rng.uniform(-2, 802)
        edge = _edge(x, y)
        if rng.random() > .47 + .48 * edge:
            continue
        if min((x - cx)**2 + (y - 397)**2 for cx in (390, 810)) < 77**2:
            continue
        radius = .43 + rng.random()**4 * (2.42 + edge * 3.8)
        slot = rng.choice((0, 0, 1, 1, 1, 2, 3, 4, 5))
        stone(x, y, radius, slot)
        # Small chips weather out around the larger clods.
        if radius > 1.45:
            for _ in range(rng.randrange(1, 6)):
                a = rng.random() * tau
                d = radius * rng.uniform(1.45, 3.9)
                stone(x + d*cos(a), y + d*sin(a), radius * rng.uniform(.16, .37), slot)
    # In screen space, isolated groups near the chipped clay and loose margins.
    # The sparse middle has shallow pockets of smaller angular grains.
    groups = [
        (215, 610, 14, 2), (237, 619, 9, 5), (188, 587, 10, 1), (246, 639, 6, 3),
        (149, 514, 9, 0), (278, 718, 11, 3), (369, 663, 7, 2),
        (54, 350, 13, 1), (108, 398, 8, 5), (307, 97, 9, 1),
        (503, 60, 11, 5), (525, 57, 7, 2), (817, 169, 9, 1),
        (966, 133, 13, 2), (988, 115, 9, 3), (1022, 139, 6, 0),
        (1118, 287, 12, 5), (1064, 348, 7, 0), (949, 426, 7, 1),
        (891, 628, 10, 5), (929, 611, 6, 1), (957, 647, 8, 2),
        (811, 697, 14, 1), (787, 716, 9, 3), (761, 731, 6, 2),
        (552, 371, 4, 0), (651, 406, 5, 2), (670, 425, 3, 0),
    ]
    for x, sy, radius, slot in groups:
        y = 800 - sy
        shard(x, y, radius, slot)
        a = rng.uniform(0., tau)
        for _ in range(int(radius * 3)):
            dist = radius * rng.uniform(1.07, 4.1)
            angle = a + rng.gauss(0., 1.13)
            stone(x + cos(angle) * dist, y + sin(angle) * dist, radius * rng.uniform(.07, .31),
                  rng.choice((0, 1, 2, slot, slot)))
    _mesh('mineral-grit', verts, faces, materials, ids, smooth)


def build():
    _scatter(Random(461810), _ground())

"""Sandy spoil heaps, exposed entrances and individual excavated particles."""
from math import atan2, cos, hypot, sin, sqrt, tau
from random import Random

import bpy
import bmesh
from mathutils.bvhtree import BVHTree
from mathutils.noise import noise


SAND = (.48, .305, .164)
TINT = 'Nest minerals'


def _deposit():
    mat = bpy.data.materials.new('Nest • sandy loam')
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    link = mat.node_tree.links.new
    bs = nodes.get('Principled BSDF')
    bs.inputs['Roughness'].default_value = .91
    bs.inputs['Specular IOR Level'].default_value = .14
    attr = nodes.new('ShaderNodeVertexColor')
    attr.layer_name = TINT
    attr.location = (-600, 500)
    pos = nodes.new('ShaderNodeNewGeometry')
    pos.location = (-1090, 0)
    grain = nodes.new('ShaderNodeTexNoise')
    grain.location = (-865, 0)
    grain.inputs['Scale'].default_value = 1.83
    grain.inputs['Detail'].default_value = 2
    grain.inputs['Roughness'].default_value = .67
    link(pos.outputs['Position'], grain.inputs['Vector'])
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.location = (-600, 130)
    low, high = ramp.color_ramp.elements
    low.position, low.color = .22, (.32, .27, .23, 1.)
    high.position, high.color = .76, (1.52, 1.51, 1.45, 1.)
    link(grain.outputs['Fac'], ramp.inputs['Fac'])
    mix = nodes.new('ShaderNodeMixRGB')
    mix.location = (-300, 400)
    mix.blend_type = 'MULTIPLY'
    mix.inputs[0].default_value = 1.
    link(attr.outputs['Color'], mix.inputs[1])
    link(ramp.outputs[0], mix.inputs[2])
    link(mix.outputs[0], bs.inputs['Base Color'])
    bump = nodes.new('ShaderNodeBump')
    bump.location = (-290, -10)
    bump.inputs['Strength'].default_value = .69
    bump.inputs['Distance'].default_value = .57
    link(grain.outputs['Fac'], bump.inputs['Height'])
    link(bump.outputs[0], bs.inputs['Normal'])
    return mat


def _mesh(name, mat, verts, faces, colors):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat)
    tint = mesh.color_attributes.new(TINT, 'FLOAT_COLOR', 'POINT')
    tint.data.foreach_set('color', colors)
    mesh.polygons.foreach_set('use_smooth', [True]*len(faces))
    mesh.update()
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(ob)


def _fade(a, b, x):
    u = min(1., max(0., (x-a)/(b-a)))
    return u*u*(3-2*u)


def _noise(x, y, k):
    return noise((x, y, k), noise_basis='PERLIN_ORIGINAL')


def _cone(name, mat, x0, y0, seed, trail):
    """Angular irregularities in throat, retaining wall, crown and apron.

    Impermeable arena substrate at z=0. The camera looks down a shaded
    entrance which ends in darkness just above the substrate.
    """
    verts, faces, colors = [], [], []
    k = seed*.647
    # A worn low saddle points toward a busy trail on each mound.
    for j in range(257):
        y = (j-128)*.85
        for i in range(257):
            x = (i-128)*.85
            a = atan2(y, x)
            r = hypot(x, y)
            local = _noise(x*.086, y*.086, k)
            if r > 107:
                z, tone = -2, 1
            else:
                lumps = _noise(x*.036, y*.036, k)
                grit = _noise(x*.344, y*.344, k)
                lobe = .47*cos(3*a+k) + .32*cos(5*a-2*k) + .21*sin(2*a+k)
                wear = _fade(.76, 1., cos(a-trail))
                throat = 15.3 + .95*sin(k) + 1.45*cos(2*a+k) + local*1.7 + .69*grit
                lip = 37 + 5*lobe + 3.5*sin(2*a-k) + local*2
                apron = 92 + 9*lobe + 9*lumps + 4*local
                outer = _fade(lip-1, apron+4, r)
                high = 31 + 5*lobe + 2*cos(7*a+k) - 10*wear
                # Near-vertical throat, inward-sloping funnel, then a
                # steeper bank grading into almost level scattered spoil.
                f = _fade(throat-.7, throat+.61, r)
                z = 2.55 + (high*.53 - 2.55)*f
                z += high*.47*_fade(throat, lip, r)
                if r > lip:
                    t = min(1., (r-lip)/(apron-lip))
                    z = high*(1-t**1.45)**2.08 - 1.25*t*t
                detail = .22 + .78*_fade(throat, lip+2, r)*(1-.69*wear)
                z += f*detail*(1-.56*outer)*(7.8*lumps + 4.5*local + 1.8*grit)
                z -= 3*_fade(94, 107, r)
                tone = .038 + .962*_fade(throat-.54, throat+2.4, r)
                tone *= 1 + .21*lumps + .17*local + .22*grit
            verts.append((x0+x, y0+y, z))
            colors.extend((tone*SAND[0], tone*SAND[1], tone*SAND[2], 1.))
            if i and j:
                p = len(verts)-1
                faces.append((p-258, p-257, p, p-1))
    _mesh(name, mat, verts, faces, colors)
    return BVHTree.FromPolygons(verts, faces)


def _icosahedron():
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.)
    bm.verts.index_update()
    shell = [tuple(v.co) for v in bm.verts]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return shell, faces


def _scatter(name, mat, tree, x0, y0, seed, trail, shape):
    """Larger fragile clumps at the shoulder, loose grains on the slope."""
    verts, faces, colors = [], [], []
    shell, tris = shape
    rng = Random(seed)
    rand = rng.uniform
    def clod(x, y, radius, light):
        hit, n, _, _ = tree.ray_cast((x0+x, y0+y, 55), (0, 0, -1))
        if hit is None or n.z < .32:
            return
        z = max(-.19*radius, hit.z) + radius*rand(-.06, .32)
        a = rand(0, tau)
        c, s = cos(a), sin(a)
        u = radius*rand(.93, 1.35)
        v = radius*rand(.68, 1.08)
        h = radius*rand(.7, 1.15)
        index = len(verts)
        warm = rand(.85, 1.2)
        tint = [SAND[0]*light, SAND[1]*light*sqrt(warm), SAND[2]*light*warm, 1.]
        for dx, dy, dz in shell:
            f = rand(.74, 1.21)
            verts.append((x0+x+f*(dx*u*c-dy*v*s), y0+y+f*(dy*v*c+dx*u*s), z+dz*h*f))
        colors.extend(tint*len(shell))
        faces.extend((index+i, index+j, index+k) for i, j, k in tris)

    for i in range(8200):
        a = rand(0, tau)
        r = rng.triangular(16, 105, 49)
        # Thin out the walked path, retaining the fine dust in the funnel.
        if cos(a-trail) > .88 and rng.random() < .74:
            continue
        x, y = cos(a)*r, sin(a)*r
        size = (.41 + 1.05*rng.random()**2)*(.53 + .47*_fade(18, 33, r))
        if i % 10 == 0 and r > 33:
            size *= 2.36
        light = rand(.39, 1.31)
        clod(x, y, size, light)
        if size > 1.4:
            for j in range(5):
                b = rand(0, tau)
                clod(x+size*cos(b), y+size*sin(b), size*rand(.27, .58), light*rand(.75, 1.24))
    _mesh(name, mat, verts, faces, colors)


def build():
    mat = _deposit()
    shape = _icosahedron()
    for name, x, seed, trail in (('West', 390, 67, -.82), ('East', 810, 74, 2.26)):
        base = 'GEO-Nest-' + name
        surface = _cone(base, mat, x, 397, seed, trail)
        _scatter(base+'-Spoil', mat, surface, x, 397, seed, trail, shape)

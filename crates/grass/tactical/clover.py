"""White clover runners. Working in ground units, with screen anchors in build."""
import random
from math import cos, sin, pi, tau, sqrt, exp
import bpy
from mathutils import Vector

UP = Vector((0, 0, 1))


def radial(a):
    return Vector((cos(a), sin(a), 0))


def tint(c, amount):
    return tuple(k * amount for k in c)


def mix(c, d, t):
    return tuple(x + (y - x) * t for x, y in zip(c, d))


class Surface:
    def __init__(self):
        self.verts, self.faces, self.colors = [], [], []

    def add(self, point, rgb):
        self.verts.append(tuple(point))
        self.colors.extend((*rgb, 1.0))

    def grid(self, rows, cols, closed=False):
        start = len(self.verts) - rows * cols
        for i in range(rows - 1):
            b = start + cols * i
            for j in range(cols if closed else cols - 1):
                p, q = b + j, b + (j + 1) % cols
                self.faces.append((p, p + cols, q + cols, q))

    def finish(self, label, roughness, dew=False):
        mesh = bpy.data.meshes.new('GEO-clover_' + label)
        mesh.from_pydata(self.verts, [], self.faces)
        mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
        colors = mesh.color_attributes.new(name='Pigment', type='FLOAT_COLOR', domain='POINT')
        colors.data.foreach_set('color', self.colors)
        mesh.update()
        obj = bpy.data.objects.new('Clover_' + label, mesh)
        bpy.context.collection.objects.link(obj)
        mat = bpy.data.materials.new('MAT-clover_' + label)
        mat.use_nodes = True
        tree = mat.node_tree
        shader = tree.nodes.get('Principled BSDF')
        pigment = tree.nodes.new('ShaderNodeVertexColor')
        pigment.layer_name = 'Pigment'
        pigment.location = (-810, 420)
        albedo = pigment.outputs['Color']
        if label == 'leaflets':
            # Irregular waxy surface and tiny freckles continue at maximum zoom.
            tex = tree.nodes.new('ShaderNodeTexCoord')
            tex.location = (-1120, 0)
            fleck = tree.nodes.new('ShaderNodeTexNoise')
            fleck.location = (-875, 0)
            fleck.inputs['Scale'].default_value = .94
            fleck.inputs['Detail'].default_value = 3
            tree.links.new(tex.outputs['Object'], fleck.inputs['Vector'])
            mottling = tree.nodes.new('ShaderNodeValToRGB')
            mottling.location = (-620, 140)
            lo, hi = mottling.color_ramp.elements
            lo.position, lo.color = .27, (.47, .58, .54, 1)
            hi.position, hi.color = .73, (1.57, 1.23, 1.18, 1)
            tree.links.new(fleck.outputs['Fac'], mottling.inputs[0])
            mult = tree.nodes.new('ShaderNodeMixRGB')
            mult.location = (-285, 465)
            mult.blend_type = 'MULTIPLY'
            mult.inputs[0].default_value = .91
            tree.links.new(albedo, mult.inputs[1])
            tree.links.new(mottling.outputs['Color'], mult.inputs[2])
            albedo = mult.outputs[0]
            bump = tree.nodes.new('ShaderNodeBump')
            bump.location = (-260, -156)
            bump.inputs['Distance'].default_value = .19
            bump.inputs['Strength'].default_value = .72
            tree.links.new(fleck.outputs['Fac'], bump.inputs['Height'])
            tree.links.new(bump.outputs['Normal'], shader.inputs['Normal'])
        tree.links.new(albedo, shader.inputs['Base Color'])
        shader.inputs['Roughness'].default_value = roughness
        shader.inputs['Specular IOR Level'].default_value = .28
        if dew:
            shader.inputs['Transmission Weight'].default_value = .67
            shader.inputs['IOR'].default_value = 1.35
            shader.inputs['Coat Weight'].default_value = .85
            shader.inputs['Coat Roughness'].default_value = .07
        else:
            shader.inputs['Sheen Weight'].default_value = .10
        mesh.materials.append(mat)


def leaflet(surface, rng, origin, angle, length, green, hero):
    d, side = radial(angle), radial(angle + pi / 2)
    lift, roll = rng.uniform(-.22, .25), rng.uniform(-.14, .14)
    fold, width, curve = rng.uniform(.08, .21), rng.uniform(.40, .48), rng.uniform(-.12, .12)
    stripe = rng.uniform(.17, .37)
    offset = rng.uniform(.50, .61)
    rows, cols = (37, 25) if hero else (21, 15)
    for i in range(rows):
        t = i / (rows - 1)
        w = width * (.66 + .56*t) * max(.0001, sin(t*pi))**.50
        for j in range(cols):
            u = 2*j/(cols - 1) - 1
            v = abs(u)
            x = t - .11*t**4 * exp(-20*u*u) + .014*sin(21*pi*t)*v**7
            y = w*u + curve*t*t
            vein = max(0, cos((t - .16*v - .05*v*v)*15*pi))**7
            z = (lift*t + roll*y + .113*sin(pi*t) + fold*v*w*2
                 - .048*t**4 + .010*vein*v + .014*sin(t*13 + u)*v*v)
            p = origin + length*(d*x + side*y + UP*z)
            if i == rows//2 and j == 2*cols//3:
                drop = p
            chevron = exp(-((t - offset + .185*v)/.064)**2) * (1 - v**3)
            color = tint(green, (.68 + .45*t + .08*vein + .12*v**6)*rng.uniform(.955, 1.045))
            color = mix(color, (.64, .72, .27), stripe*chevron + .18*exp(-200*u*u))
            surface.add(p, color)
    surface.grid(rows, cols)
    return drop


def stem(surface, start, end, r, bend):
    axis = (end - start).normalized()
    a = axis.orthogonal().normalized()
    b = a.cross(axis)
    for i in range(10):
        t = i / 9
        p = start.lerp(end, t) + bend*sin(t*pi)
        for j in range(7):
            th = tau*j/7
            surface.add(p + r*(1 - .35*t)*(a*cos(th) + b*sin(th)),
                        mix((.16,.081,.025), (.26,.37,.046), t))
    surface.grid(10, 7, True)


def bead(surface, p, r):
    for i in range(11):
        phi = pi*(i/10 - .5)
        for j in range(16):
            surface.add(p + r*(radial(-j*tau/16)*cos(phi) + UP*(.44 + .80*sin(phi))),
                        (.98,.47,.044))
    surface.grid(11, 16, True)


def bloom(surface, rng, p, radius):
    # Whorls of folded pea-like petals open outward, aging to pink below.
    for i in range(72):
        angle = i*2.39996 + rng.uniform(-.11, .11)
        z = 1 - 1.66*(i + .5)/72
        d = radial(angle)
        outward = UP*z + d*sqrt(1-z*z)
        side = radial(angle + pi/2)
        normal = outward.cross(side)
        scale = radius*rng.uniform(.91, 1.07)
        petal = mix((.72,.31,.27), (.97,.91,.72), min(1, .73 + .81*z))
        for k in range(10):
            t = k/9
            w = .167*max(.001, sin(pi*t))**.52*(.61 + .77*t)
            for j in range(7):
                u = j/3 - 1
                surface.add(p + scale*(outward*(.21 + .84*t) + side*(u*w)
                                       + normal*(.14*t*t + .08*u*u*t)),
                            mix((.35,.29,.09), petal, min(1, 1.4*t)))
        surface.grid(10, 7)


def build():
    rng = random.Random(93087)
    leaves, stems, petals, drops = Surface(), Surface(), Surface(), Surface()

    def group(x, y, layout, hero=False):
        root = Vector((x, 800-y, .35))
        for n, (dx, dy, h, size, turn) in enumerate(layout):
            base = root + Vector((dx, -dy, h))
            stem(stems, root, base, .031*size, UP*(h*.32) + radial(turn)*size*.13)
            green = mix((.038,.137,.012), (.208,.33,.036), rng.uniform(.17,.86))
            if hero:
                green = mix(green, (.049,.259,.026), .55)
            for k in (-1, 0, 1):
                a = turn + k*rng.uniform(1.90, 2.09)
                length = size*rng.uniform(.92,1.05)
                drop = leaflet(leaves, rng, base, a, length, tint(green, rng.uniform(.85,1.11)), hero)
                if hero and (n,k) in [(0,0),(0,-1),(1,1)]:
                    bead(drops, drop, length*.078)
                    bead(drops, drop + radial(a)*length*.16, length*.034)

    group(599, 150, [(-16, 2, 20, 30, 3.36), (22, 6, 17, 26, -.26),
                     (-4,-23, 13, 24, 2.0), (0, 24, 10, 17, -1.53),
                     (25,-18, 9, 15, .95)], True)
    center = Vector((602, 800-141, 32))
    stem(stems, Vector((599,650,0)), center, 1.0, Vector((-4,0,0)))
    bloom(petals, rng, center, 13)
    bead(drops, center + Vector((3, -5, 11.5)), 1.7)

    group(266,476, [(-14,-13,13,21,1.9), (13,-4,10,16,.34), (-11,6,8,13,3.68),
                    (1,16,7,10,4.97)])
    for x, y, size in [(48,51,21), (117,33,18), (181,79,17), (79,106,10),
                       (23,189,14), (29,327,21), (29,475,13), (84,570,19),
                       (155,740,15), (282,785,12), (750,14,14), (1146,92,14),
                       (1175,296,17), (1152,437,11)]:
        layout = []
        for i in range(rng.randint(3,6)):
            a = i*2.4 + rng.uniform(-.45,.45)
            r = size*rng.uniform(.51,1.50)
            s = size*rng.uniform(.45,1.09)
            layout.append((r*cos(a), -r*sin(a), s*rng.uniform(.54,.85), s, a))
        group(x, y, layout)
    leaves.finish('leaflets', .49)
    stems.finish('petioles', .54)
    petals.finish('florets', .53)
    drops.finish('nectar', .085, True)

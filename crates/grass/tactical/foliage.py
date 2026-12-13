"""Bent lawn grass and dry thatch. Screen-space anchors, Z in design units."""
import math
import random

import bpy
from mathutils import Vector

# Tuft anchor, height and number of blades. Sweeping leaves are kept clear
# of the crossing where the four food trails converge.
CLUMPS = (
    (-2, 156, 100, 17), (11, 207, 55, 9), (62, -9, 125, 24), (219, 0, 64, 9),
    (344, -14, 86, 15), (438, 6, 97, 15), (473, 0, 53, 7), (700, -14, 80, 10),
    (793, 14, 123, 23), (817, 35, 78, 11), (947, -5, 83, 14),
    (1137, 24, 106, 19), (1190, 55, 81, 15), (1152, 190, 180, 26),
    (1189, 231, 128, 23), (1113, 219, 97, 17), (1178, 335, 78, 9),
    (1201, 473, 84, 10), (1127, 598, 53, 6),
    (-12, 407, 79, 14), (32, 586, 92, 16), (76, 666, 141, 25),
    (22, 693, 97, 16), (159, 803, 109, 15), (385, 790, 64, 13),
    (425, 813, 98, 11), (692, 802, 50, 7), (767, 796, 91, 12),
)

GREEN = ((.077,.122,.015), (.124,.198,.026), (.184,.237,.044),
         (.037,.083,.009), (.174,.225,.052), (.136,.185,.016))
DRY = ((.26,.153,.065), (.125,.078,.033), (.34,.235,.117),
       (.097,.061,.025), (.29,.188,.082))
TAU = math.tau


def _material(dry):
    mat = bpy.data.materials.new('MAT-Thatch' if dry else 'MAT-Grass')
    mat.diffuse_color = (*((DRY if dry else GREEN)[1]), 1)
    tree = mat.node_tree
    link = tree.links.new
    bsdf = tree.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = .69 if dry else .43
    bsdf.inputs['IOR'].default_value = 1.42
    bsdf.inputs['Specular IOR Level'].default_value = .28 if dry else .36
    pigment = tree.nodes.new('ShaderNodeVertexColor')
    pigment.layer_name = 'Pigment'
    pigment.location = (-790, 305)
    # UV spacing in blade widths, extending the fiber noise along each blade.
    uv = tree.nodes.new('ShaderNodeTexCoord')
    uv.location = (-1250, -25)
    fiber = tree.nodes.new('ShaderNodeTexNoise')
    fiber.location = (-950, -25)
    fiber.inputs['Scale'].default_value = 15
    fiber.inputs['Detail'].default_value = 2
    fiber.inputs['Roughness'].default_value = .46
    link(uv.outputs['UV'], fiber.inputs['Vector'])
    mix = tree.nodes.new('ShaderNodeMixRGB')
    mix.location = (-490, 260)
    mix.blend_type = 'MULTIPLY'
    mix.inputs[0].default_value = .43
    link(pigment.outputs[0], mix.inputs[1])
    link(fiber.outputs[0], mix.inputs[2])
    link(mix.outputs[0], bsdf.inputs['Base Color'])
    bump = tree.nodes.new('ShaderNodeBump')
    bump.location = (-470, -20)
    bump.inputs['Strength'].default_value = .22
    bump.inputs['Distance'].default_value = .15
    link(fiber.outputs[0], bump.inputs['Height'])
    link(bump.outputs[0], bsdf.inputs['Normal'])
    return mat


class _Swath:
    def __init__(self, dry):
        self.dry = dry
        self.verts, self.faces, self.colors, self.uv = [], [], [], []

    def blade(self, rng, x, y, angle, reach, arch, tip, width, litter=False, sweep=False):
        # Vertical pleat at the root gradually opens as the tip bows over.
        if not litter and not sweep:
            for t in (.25, .5, .75, 1):
                px = x + math.cos(angle)*reach*t
                py = y - math.sin(angle)*reach*t
                if (213 < px < 915 and 210 < py < 574) or any(
                    (px-cx)**2+(py-cy)**2 < r*r
                    for cx,cy,r in ((170,266,101),(1030,540,102),(600,146,109),(600,645,112))):
                    return
        a = Vector((math.cos(angle), math.sin(angle), 0))
        b = Vector((-a.y, a.x, 0))
        c = Vector((x, 800-y, -.9 if not litter else .15))
        curl = rng.uniform(-.18, .18)*reach
        twist = rng.uniform(-.4,.4) if sweep else rng.uniform(-1.25,1.25)
        lean = rng.uniform(-.55,.55)
        end = rng.uniform(.17,.92) if self.dry else rng.uniform(.018,.08)
        color = rng.choice(DRY if self.dry else GREEN)
        wilt = .0 if self.dry else rng.choice((0, 0, .2, .8))
        length = 7 if litter else 13 if self.dry else 20
        ribs = (-1,0,1) if self.dry else (-1,-.84,-.085,0,.085,.84,1)
        edge = (1.2,1,.82) if self.dry else (1.65,1,.85,1.38,1.04,.94,1.46)
        n = len(ribs)
        offset = rng.random()*18
        for i in range(length+1):
            t = i/length
            # Quadratic profile with the initial tangent nearly vertical.
            bend = 1 if litter else .21
            u = t*(bend+(1-bend)*t)
            dz = 4*arch*(1-2*t)+tip
            slope = reach*(bend+2*(1-bend)*t)
            spine = c+a*(reach*u)+b*(curl*4*u*(1-u))
            spine.z += 4*arch*t*(1-t) + tip*t
            axis = (a+b*(curl*4*(1-2*u)/reach))*slope
            axis.z = dz
            axis.normalize()
            side = axis.cross(b).cross(axis).normalized()
            normal = axis.cross(side)
            theta = lean + twist*t
            lateral = side*math.cos(theta)+normal*math.sin(theta)
            up = axis.cross(lateral)
            grow = .74+.26*min(1,t*5)
            w = width*.5*grow*(1-(1-end)*t**2.4)
            fold = .07 if self.dry else .49-.37*t
            fade = .93 if litter else .39+.78*min(1,t*3.5)
            browned = wilt*max(0,6*t-5)
            base = len(self.verts)
            for j, k in enumerate(ribs):
                ridge = .05 if not self.dry and k==0 else 0
                self.verts.append(spine+(lateral*k+up*(abs(k)*fold+ridge))*w)
                pigment = tuple((v*(1-browned)+d*browned)*edge[j]*fade for v,d in zip(color, DRY[0]))
                self.colors.append((*pigment,1))
                self.uv.append((.5*k+.5,offset+t*1.45))
                if i and j:
                    q = base+j
                    self.faces.append((q-n-1,q-1,q,q-n))

    def finish(self):
        name = 'GEO-Lawn-' + ('straw' if self.dry else 'blades')
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.verts, [], self.faces)
        uv = mesh.uv_layers.new(name='Fibers')
        color = mesh.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='POINT')
        color.data.foreach_set('color', [k for rgb in self.colors for k in rgb])
        uv.data.foreach_set('uv', [k for loop in mesh.loops for k in self.uv[loop.vertex_index]])
        mesh.polygons.foreach_set('use_smooth', [True]*len(self.faces))
        mesh.update()
        obj = bpy.data.objects.new(name,mesh)
        bpy.context.collection.objects.link(obj)
        mesh.materials.append(_material(self.dry))


def build():
    rng = random.Random(314159)
    straw, grass = _Swath(True), _Swath(False)
    for x,y,h,count in CLUMPS:
        for _ in range(count):
            theta = rng.random()*TAU
            dry = rng.random()<.27
            size = rng.uniform(.45,1.20)*h
            reach = size*rng.uniform(.24,1.17)
            tip = size*rng.uniform(.15,1.09)
            arch = size*rng.uniform(.14,.57)
            width = rng.uniform(2.9,9.1)*min(1,h/98)
            (straw if dry else grass).blade(
                rng, x+rng.gauss(0,6),y+rng.gauss(0,6),theta,reach,
                arch*(.31 if dry else 1),tip*(.29 if dry else 1),width*(.42 if dry else 1))
        for _ in range(count*2):
            px, py = x+rng.gauss(0,30), y+rng.gauss(0,31)
            straw.blade(rng,px,py,rng.random()*TAU,rng.uniform(10,76),
                        rng.uniform(.35,5),rng.uniform(0,4),rng.uniform(.45,2.6),True)
    # Uneven patches of fresh, taller growth carry the canopy into the clearing.
    # A patch has several asymmetric fans of young upright shoots, flatter
    # mature leaves bent by their own weight and an occasional long runner.
    for x,y,theta,radius,count in (
        (1082,193,3.22,170,23), (1128,128,2.4,124,17), (1178,146,3.87,112,15),
        (745,4,5.5,123,23), (721,28,4.93,102,10), (331,6,4.7,151,27),
        (35,724,.82,129,23), (138,741,.42,101,14), (97,681,5.6,82,10),
        (21,133,6.25,77,15), (935,12,3.94,85,9), (1147,365,2.74,70,9)
    ):
        for _ in range(count):
            heading = theta + rng.gauss(0,.99)
            reach = rng.uniform(.21,1.17)*radius
            bend = radius*rng.uniform(.26,.67)
            rise = radius*rng.uniform(.18,.68)
            width = rng.uniform(5.6,13.6) * min(1,radius/103)
            grass.blade(rng, x+rng.gauss(0,9),y+rng.gauss(0,8),heading,
                        reach,bend,rise,width)
    # Broad arcing leaves and their low-angle shadows frame the paths.
    grass.blade(rng,1088,198,3.72,213,108,39,15,sweep=True)
    grass.blade(rng,1092,182,3.54,192,91,22,9,sweep=True)
    grass.blade(rng,1059,192,3.03,156,97,40,13,sweep=True)
    grass.blade(rng,1085,208,4.16,182,84,39,12,sweep=True)
    grass.blade(rng,1125,163,2.52,212,99,25,11,sweep=True)
    grass.blade(rng,345,19,4.41,162,112,37,12,sweep=True)
    grass.blade(rng,753,13,5.06,181,121,28,14,sweep=True)
    grass.blade(rng,135,739,.71,154,76,44,12,sweep=True)
    grass.blade(rng,72,667,.22,194,65,61,13,sweep=True)
    grass.blade(rng,1138,193,3.72,181,54,16,11,sweep=True)
    grass.blade(rng,1159,204,2.67,168,69,28,9,sweep=True)
    grass.blade(rng,1116,211,3.28,102,25,19,7,sweep=True)
    grass.blade(rng,813,28,5.91,143,45,21,9,sweep=True)
    grass.blade(rng,72,665,.43,134,55,12,8,sweep=True)
    straw.finish()
    grass.finish()

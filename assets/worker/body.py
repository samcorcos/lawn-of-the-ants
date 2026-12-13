"""Black garden ant worker trunk. All station coordinates are millimeters.

The widths of the pronotum, petiole and gaster and the profile of the
petiole follow the CASENT0178774 landmark study. Posture, the extended
gaster length, the precise sutures and individual hairs are art estimates.
The input empty supplies the transform for the whole worker.
"""

from itertools import product
from math import cos, floor, sin, tau
from random import Random

import bpy
from mathutils import Vector


# Stations run from neck to waist. Each gives X, transverse radius,
# dorsal height and ventral height. The metanotal depression lives mainly
# on the upper contour so the middle and hind leg roots keep their volume.
_THORAX = (
    (.643, .000, .955, .955),
    (.610, .124, 1.070, .850),
    (.553, .192, 1.140, .773),
    (.473, .275, 1.217, .685),
    (.365, .319, 1.264, .630),
    (.255, .307, 1.276, .639),
    (.160, .271, 1.247, .658),
    (.107, .250, 1.221, .658),
    (.063, .249, 1.213, .635),
    (-.057, .247, 1.177, .606),
    (-.161, .225, 1.100, .614),
    (-.209, .217, 1.067, .612),
    (-.262, .235, 1.110, .603),
    (-.343, .254, 1.130, .606),
    (-.435, .240, 1.097, .644),
    (-.516, .183, .995, .698),
    (-.583, .118, .921, .744),
    (-.609, .000, .847, .847),
)

# The anterior face rises steeply above the joint. The underside tapers
# towards the posterior, and the apex dips below the propodeum.
_GASTER = (
    (-.780, .000, .864, .864),
    (-.804, .170, 1.065, .733),
    (-.869, .319, 1.249, .624),
    (-.982, .452, 1.380, .547),
    (-1.126, .543, 1.464, .490),
    (-1.297, .587, 1.500, .450),
    (-1.472, .595, 1.488, .427),
    (-1.627, .574, 1.451, .420),
    (-1.778, .527, 1.385, .428),
    (-1.923, .455, 1.294, .447),
    (-2.044, .370, 1.193, .481),
    (-2.139, .284, 1.092, .528),
    (-2.212, .197, .994, .579),
    (-2.266, .109, .888, .635),
    (-2.290, .000, .742, .742),
)

_WAIST = (
    (-.492, .000, .836, .836),
    (-.540, .075, .908, .762),
    (-.595, .065, .889, .772),
    (-.670, .083, .924, .758),
    (-.735, .090, .914, .764),
    (-.786, .067, .880, .788),
    (-.837, .085, .902, .772),
    (-.871, .000, .830, .830),
)

# A vertical loft for the single petiolar scale: Z, half width, front
# and back. Its thin upper edge curls gently forward, facing the thorax.
_SCALE = (
    (.758, .000, -.691, -.691),
    (.789, .089, -.622, -.760),
    (.849, .113, -.616, -.777),
    (.923, .133, -.635, -.758),
    (1.000, .140, -.646, -.751),
    (1.069, .134, -.647, -.743),
    (1.106, .098, -.650, -.726),
    (1.128, .052, -.658, -.703),
    (1.134, .000, -.679, -.679),
)


def _sample(rows, index):
    """Interpolate the authored transverse profiles without a modifier."""
    end = len(rows) - 1
    i = min(end - 1, int(index))
    t = index - i
    a, b, c, d = rows[max(i - 1, 0)], rows[i], rows[i + 1], rows[min(i + 2, end)]
    return tuple(
        v + .5 * t * (w - u + t * (2*u - 5*v + 4*w - z + t*(3*(v-w) + z - u)))
        for u, v, w, z in zip(a, b, c, d)
    )


def _surface(rows, index, angle, lift=0, plated=False):
    if plated or rows is _GASTER:
        # Sweep the free edge farther back across the flank. Shift the
        # parameter along the profile so the underlying body stays smooth.
        side = sin(angle)**2
        sweep = .29 + .13 * sin(1.48 * index) + .05 * cos(5 * angle + index)
        index += side * sweep * min(1., index / 3, (len(rows) - 1 - index) / 3)
        # The dorsal plates tuck underneath at the sides. Attenuate the
        # step across the belly instead of cutting a ring right around it.
        lift *= .28 + .72 * min(1., max(0., .64 + .86 * cos(angle)))
    axis, radius, high, low = _sample(rows, index)
    width, up = sin(angle), cos(angle)
    height = (high + low) * .5 + ((high - low) * .5 + lift) * up
    if rows is _SCALE:
        return Vector((height - .022 * width**2 * radius / .14, width * (radius + lift), axis))
    # Broader shoulders above the midline, with a shallower sternum.
    y = width * (radius + lift) * (1 + (.086 if rows is _GASTER else .145) * up)
    if rows is _GASTER:
        # Bow the plate edges around the sides of the egg. Opposite
        # compression of top and bottom makes the seams sweep rearward.
        axis += (.142 * up + .022 * width**2) * (radius / .595)**2
    elif rows is _THORAX:
        axis -= .071 * width**2 * (radius / .32)
    return Vector((axis, y, height))


def _mesh(root, name, verts, faces, materials, mat_ids=None):
    mesh = bpy.data.meshes.new('GEO-' + name)
    mesh.from_pydata(verts, [], faces)
    for material in materials:
        mesh.materials.append(material)
    if mat_ids is not None:
        mesh.polygons.foreach_set("material_index", mat_ids)
    mesh.polygons.foreach_set("use_smooth", [True] * len(faces))
    mesh.update()
    obj = bpy.data.objects.new(mesh.name, mesh)
    collection = root.users_collection[0] if root.users_collection else bpy.context.collection
    collection.objects.link(obj)
    obj.parent = root
    return obj


def _loft(root, name, rows, sides, materials, seams=(), *, plated=False):
    """A continuous skin with rolled distal margins and recessed joints.

    Each seam adds a series of tightly spaced sections to the otherwise
    smooth surface. Material indices mark the lip and underlying fold.
    """
    stations = [(i / 3, 0., 0) for i in range(1, 3 * (len(rows) - 1))]
    if plated:
        # A shallow ramp to a thin, rolled lip and a short shadow where
        # the next tergite emerges. Most of the step is above the skin.
        profile = ((-1., 0., 0), (-.46, .32, 0), (-.18, .53, 0),
                   (-.08, .56, 2), (-.03, .49, 2), (.025, -.15, 1),
                   (.11, -.28, 1), (.25, -.18, 0), (1., 0., 0))
    else:
        profile = ((-1., 0., 0), (-.46, .18, 0), (-.20, .30, 2),
                   (-.04, .26, 2), (.04, -.34, 1), (.12, -1., 1),
                   (.29, -.94, 0), (.59, -.30, 0), (1., 0., 0))
    for center, span, depth in seams:
        stations = [p for p in stations if abs(p[0] - center) > span * 1.09]
        for offset, lift, slot in profile:
            stations.append((center + span * offset, depth * lift, slot))
    verts = [_surface(rows, 0, 0)]
    faces, mat_ids = [], []
    previous = None
    for index, lift, slot in sorted(stations):
        ring = len(verts)
        for j in range(sides):
            theta = tau * j / sides
            verts.append(_surface(rows, index, theta, lift, plated))
            k = (j + 1) % sides
            if previous is None:
                faces.append((0, ring + k, ring + j))
            else:
                faces.append((previous + j, previous + k, ring + k, ring + j))
            mat_ids.append(slot)
        previous = ring
    pole = len(verts)
    verts.append(_surface(rows, len(rows) - 1, 0))
    for j in range(sides):
        faces.append((previous + j, previous + (j + 1) % sides, pole))
        mat_ids.append(0)
    return _mesh(root, name, verts, faces, materials, mat_ids)


def _setae(root, material):
    # A sparse row of upright setae stands above finer, reclining hairs.
    rng = Random(8774)
    verts, faces, roots = [], [], {}
    spacing = .016
    neighbors = tuple(product((-1, 0, 1), repeat=3))

    def bristle(rows, index, angle, length, rake, radius, fine=False):
        p = _surface(rows, index, angle)
        x, y, z = (floor(c / spacing) for c in p)
        if fine:
            for i, j, k in neighbors:
                for q in roots.get((x+i, y+j, z+k), ()):
                    if (q - p).length_squared < spacing**2:
                        return
        roots.setdefault((x, y, z), []).append(p)
        across = (_surface(rows, index, angle + .01) - _surface(rows, index, angle - .01)).normalized()
        aft = (_surface(rows, index + .01, angle) - _surface(rows, index - .01, angle)).normalized()
        normal = across.cross(aft).normalized()
        tangent = (rake * aft + rng.uniform(-.22, .22) * across)
        direction = (normal + tangent).normalized()
        u = direction.cross(across).normalized() * radius
        v = direction.cross(u)
        base = len(verts)
        # Start beneath the triangulated skin. The smooth interpolation
        # above can sit a few microns outside the actual mesh at a lip.
        for center, r in ((p - .011 * normal, 1.),
                          (p + length * (.30 * direction + .016 * tangent), .79),
                          (p + length * (.72 * direction + .093 * tangent), .36)):
            verts.extend((center + r*u, center + r*v, center - r*u, center - r*v))
        verts.append(p + length * (direction + .18 * tangent))
        faces.append((base+3, base+2, base+1, base))
        for j in range(4):
            a, b = base + j, base + (j + 1) % 4
            faces.append((a, b, b+4, a+4))
            faces.append((a+4, b+4, b+8, a+8))
            faces.append((a+8, b+8, base+12))

    for start, end, count in ((1.8, 4.42, 34), (5.66, 6.82, 30),
                              (7.86, 9.03, 27), (10.07, 10.78, 24), (12.02, 13.57, 25)):
        for i in range(count):
            angle = tau * (i + rng.random()) / count
            bristle(_GASTER, rng.uniform(start, end), angle, rng.uniform(.037, .099),
                    rng.uniform(.50, 1.8), rng.uniform(.0013, .0025))
    for start, end, count in ((2.7, 6.0, 25), (8., 10., 13), (12.2, 14.5, 16)):
        for _ in range(count):
            bristle(_THORAX, rng.uniform(start, end), rng.uniform(-1.7, 1.7),
                    rng.uniform(.037, .115), rng.uniform(.28, 1.22), rng.uniform(.0013, .0024))
    for _ in range(7):
        bristle(_SCALE, rng.uniform(5.8, 7.25), rng.uniform(0, tau),
                rng.uniform(.045, .093), rng.uniform(.6, 1.25), .0017)
    # Longer guard hairs follow the trailing edges of the dorsal plates.
    margins = (5.04, 7.35, 9.56, 11.46)
    for fold, count in zip(margins, (39, 34, 28, 20)):
        for i in range(count):
            angle = 3.8 * ((i + rng.random()) / count - .5)
            bristle(_GASTER, fold - rng.uniform(.18, .50), angle, rng.uniform(.051, .096),
                    rng.uniform(.67, 1.80), rng.uniform(.0016, .0027), fine=True)
    for rows, count, start, end, folds in (
        (_GASTER, 5400, 1.6, 12.9, margins),
        (_THORAX, 660, 2.4, 14.4, (7.12, 11.)),
    ):
        for _ in range(count):
            station = rng.uniform(start, end)
            exclusion = .18 if rows is _GASTER else .43
            if any(-exclusion < station - fold < .27 for fold in folds):
                continue
            bristle(rows, station, rng.uniform(-2.04, 2.04),
                    rng.uniform(.026, .049), rng.uniform(1.55, 3.4),
                    rng.uniform(.0014, .0023), fine=True)
    _mesh(root, 'Worker-trunk-setae', verts, faces, [material])


def build(root, m):
    """Attach the trunk, waist, gaster and macro bristles to one worker."""
    _loft(root, 'Worker-mesosoma', _THORAX, 48,
          [m['shell'], m['joint'], m['shell']], ((7.12, .70, .011), (11., .48, .009)))
    _loft(root, 'Worker-petiole-stalk', _WAIST, 28, [m['joint']])
    _loft(root, 'Worker-petiole-scale', _SCALE, 32, [m['shell']])
    _loft(root, 'Worker-gaster', _GASTER, 96, [m['shell'], m['joint'], m['band']],
          ((5.04, .44, .014), (7.35, .46, .012), (9.56, .49, .010), (11.46, .53, .009)),
          plated=True)
    _setae(root, m['hair'])

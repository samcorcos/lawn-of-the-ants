"""Myrmica rubra worker trunk. Millimetres, +X toward the head, +Z up.

Original profiles guided by the two waist nodes, raised paired propodeal
spines and longitudinal rugae visible in Antscan 10-19 (CASENT0745018).
The living posture, dimensions, striation layout and hairs are estimates.
No scanned triangles or textures are imported.
"""
from math import cos, sin, tau
from random import Random

from mathutils import Vector

import body
from head import Surface


# X, half width, dorsal and ventral heights. A low collar rises to the
# pronotum, then tapers to a notch before the paired spine bases.
_MESOSOMA = (
    (.662, .000, .954, .954), (.633, .097, 1.052, .855),
    (.569, .131, 1.074, .803), (.532, .170, 1.118, .764),
    (.487, .252, 1.206, .677), (.407, .321, 1.267, .628),
    (.315, .347, 1.288, .604), (.207, .334, 1.278, .598),
    (.125, .300, 1.258, .620), (.075, .273, 1.228, .625),
    (.027, .266, 1.216, .590), (-.077, .246, 1.174, .566),
    (-.166, .241, 1.118, .590), (-.203, .237, 1.101, .616),
    (-.261, .250, 1.135, .607), (-.364, .265, 1.161, .606),
    (-.444, .244, 1.135, .638), (-.497, .198, 1.040, .688),
    (-.549, .165, .953, .717), (-.586, .127, .901, .744),
    (-.614, .000, .815, .815),
)

# The stalk expands into a blunt angular node with a steep anterior face.
_PETIOLE = (
    (-.512, .000, .812, .812), (-.556, .085, .891, .747),
    (-.632, .065, .864, .739), (-.702, .062, .883, .750),
    (-.763, .077, .921, .764), (-.790, .097, .965, .749),
    (-.816, .117, 1.080, .756), (-.839, .133, 1.119, .770),
    (-.884, .144, 1.128, .787), (-.948, .143, 1.119, .805),
    (-.983, .128, 1.098, .821), (-1.012, .099, 1.031, .842),
    (-1.034, .074, .975, .848),
    (-1.063, .076, .969, .836), (-1.086, .000, .903, .903),
)
_POSTPETIOLE = (
    (-1.016, .000, .913, .913), (-1.053, .078, .989, .836),
    (-1.097, .097, 1.009, .831), (-1.151, .138, 1.081, .817),
    (-1.225, .182, 1.142, .792), (-1.276, .199, 1.159, .770),
    (-1.315, .194, 1.150, .770), (-1.349, .167, 1.116, .794),
    (-1.376, .115, 1.034, .829), (-1.398, .091, .998, .833),
    (-1.434, .000, .909, .909),
)
_GASTER = (
    (-1.348, .000, .910, .910), (-1.393, .148, 1.056, .779),
    (-1.451, .259, 1.182, .676), (-1.588, .404, 1.325, .563),
    (-1.747, .486, 1.409, .509), (-1.917, .504, 1.443, .484),
    (-2.079, .487, 1.417, .476), (-2.246, .445, 1.362, .481),
    (-2.384, .372, 1.271, .504), (-2.503, .288, 1.174, .533),
    (-2.598, .205, 1.050, .564), (-2.669, .121, .918, .615),
    (-2.722, .065, .826, .669), (-2.741, .000, .743, .743),
)


def _sculpt(mesh, sides, amplitude, count):
    """Displace the actual cuticle. Ridges wander, taper and join in pairs."""
    for v in list(mesh.vertices)[1:-1]:
        x = v.co.x
        angle = tau * ((v.index - 1) % sides) / sides
        # Tuck the relief into the neck and the undersides of the coxae.
        fade = min(1., (v.index - 1) // sides / 6,
                   (len(mesh.vertices) - 2 - v.index) // sides / 6)
        fade *= max(0., min(1., .73 + .80 * cos(angle)))
        # Branches spread around the shoulders then die away near the
        # collar. A second family breaks up long, evenly spaced grooves.
        shoulder = sin(7*x + 3*angle)
        phase = (count * angle + 3.8 * shoulder + 1.1 * sin(24*x - 8*angle)
                 + .55 * sin(45*x + 5*angle))
        fork = (count - 7) * angle - 16*x + 2.8 * sin(9*x + 6*angle)
        blend = .5 + .32 * sin(11*x + 4*angle) + .18 * cos(22*x - 5*angle)
        relief = blend * cos(phase) + (1 - blend) * cos(fork)
        strength = max(0., .54 + .39*sin(17*x + 9*angle) + .25*cos(37*x - 5*angle))
        lift = fade * amplitude * strength * ((.5 + .5*relief)**2 - .3)
        v.co.y += lift * sin(angle)
        v.co.z += lift * cos(angle)
    mesh.update()


def _spines(root, mat):
    spines = Surface()
    for sign in (-1, 1):
        spines.tube(
            [(-.350, sign * .127, 1.029), (-.424, sign * .169, 1.069),
             (-.481, sign * .187, 1.092), (-.552, sign * .206, 1.136),
             (-.652, sign * .241, 1.200), (-.698, sign * .259, 1.222),
             (-.712, sign * .264, 1.228)],
            [(.083, .101), (.085, .091), (.062, .066), (.041, .045),
             (.019, .023), .010, .002], 20)
    body._mesh(root, 'Rubra-propodeal-spines', spines.v, spines.f, [mat])


def _setae(root, mat, surfaces):
    # Root each hair on its own sculpted plate, avoiding the rolled lips.
    rng, hairs = Random(1019), Surface()
    for mesh, density in surfaces:
        roots = []
        candidates = [p.index for p in mesh.polygons if p.material_index == 0]
        rng.shuffle(candidates)
        for idx in candidates:
            poly = mesh.polygons[idx]
            p, n = poly.center, poly.normal
            if n.z < -.52 or abs(n.x) > .87 or poly.area < .00003:
                continue
            if any((q - p).length_squared < .033**2 for q in roots):
                continue
            erect = rng.random() < .29
            rake = rng.uniform(.25, 1.1) if erect else rng.uniform(1.3, 3.5)
            aft = Vector((-1., rng.uniform(-.28, .28), .08))
            d = (n + rake * (aft - aft.dot(n) * n)).normalized()
            length = rng.uniform(.044, .110) if erect else rng.uniform(.019, .042)
            hairs.bristle(p - .001 * n, d * length, rng.uniform(.0016, .0028))
            roots.append(p.copy())
            if len(roots) == density:
                break
    body._mesh(root, 'Rubra-trunk-setae', hairs.v, hairs.f, [mat])


def build(root, m):
    """Attach the red worker's trunk to the shared head and leg rig."""
    shell = m['shell']
    ridge = m.get('ridge', shell)
    joints = [shell, m['joint'], ridge]
    trunk = body._loft(root, 'Rubra-mesosoma', _MESOSOMA, 240, joints,
                       ((9.11, .50, .007), (13.04, .44, .006)))
    _sculpt(trunk.data, 240, .009, 44)
    _spines(root, ridge)
    waist = body._loft(root, 'Rubra-petiole', _PETIOLE, 80, joints)
    second = body._loft(root, 'Rubra-postpetiole', _POSTPETIOLE, 80, joints)
    # Flatten the dorsal table of the first node, leaving the second
    # more arched. Pinch each ventral keel below its lateral shoulders.
    for node, strength in ((waist, .17), (second, .10)):
        for v in node.data.vertices:
            a = tau * ((v.index - 1) % 80) / 80
            v.co.z += strength * abs(v.co.y) * abs(sin(a)) * max(0., cos(a))
            v.co.y *= 1. - strength * max(0., -cos(a))
        node.data.update()
    _sculpt(waist.data, 80, .008, 13)
    _sculpt(second.data, 80, .006, 12)
    # One broad anterior tergite and progressively shorter trailing plates.
    abdomen = body._loft(root, 'Rubra-gaster', _GASTER, 80,
                         [m.get('gaster', shell), m['joint'], m['band']],
                         ((6.86, .49, .012), (8.82, .47, .010), (10.68, .47, .008)),
                         plated=True)
    for v in abdomen.data.vertices:
        v.co.x += .25 * (v.co.z - .94) * min(1., max(0., (-v.co.x - 1.5) * 2.5))
    abdomen.data.update()
    _setae(root, m['hair'], [(trunk.data, 173), (waist.data, 25),
                             (second.data, 23), (abdomen.data, 335)])

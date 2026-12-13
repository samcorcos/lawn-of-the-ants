"""Frozen leg poses for the worker study, +X forward, Z up, millimetres.

At phase 0 all feet are planted. To walk on a flat patch, pass the fractional
cycle to build and translate the root +STRIDE mm per *whole* unwrapped cycle
(including fractions). Use distance / STRIDE as the continuous phase. No clock,
drivers or scene callbacks. Topology stays constant for intermediate sampling.

The fore femur and hind tibia are guided by the CASENT0178774 projected chords
in ../references/worker/README.md. The remaining lengths, offsets, knee poles, stance fraction
and deliberately short, slow walking stride are art estimates. The smoked-glass
measurements in ../references/worker describe a different gait.
"""
import math
from random import Random

import bpy
from mathutils import Vector as V

STRIDE = 0.94
STANCE = 0.58
UP = V((0, 0, 1))
FORWARD = V((1, 0, 0))

# attachment x, trochanter tip xy, femur, tibia, ankle xy, knee pole, foot heading, foot scale
PAIRS = (
    ("fore", .38, (.515, .434), .745, .755, (1.18, 1.056), .47, (.91, .41), .97),
    ("middle", -.04, (-.035, .445), .835, .835, (-.12, 1.48), -.30, (-.39, .92), 1.03),
    ("hind", -.31, (-.463, .446), 1.012, .996, (-1.485, 1.124), -.44, (-.94, .34), 1.23),
)


def _offset(t):
    # World-space foot travel is zero in stance, then a minimum-jerk step.
    # Subtract body translation in BOTH phases, so contact velocity is continuous.
    u = max(0.0, (t - STANCE) / (1.0 - STANCE))
    step = u * u * u * (10 + u * (-15 + 6 * u))
    lift = (4 * u * (1 - u)) ** 3
    return STRIDE * (.5 * STANCE - t + step), lift


def pose(pair, side, phase):
    """Joint centres from the acetabulum to the last tarsomere, in root space."""
    _, x, hip_xy, femur, tibia, xy, twist, heading, scale = PAIRS[pair]
    # Left front, right middle and left rear share one stance window.
    lead = (side == 1) != (pair == 1)
    t = (phase + (STANCE - .5) / 2 + (0 if lead else .5)) % 1
    dx, lift = _offset(t)
    base = V((x, side * .15, .71))
    coxa = V((x + .64 * (hip_xy[0] - x), side * .315, .546))
    hip = V((hip_xy[0], side * hip_xy[1], .509))
    ankle = V((xy[0] + dx, side * (xy[1] + .046 * lift), .039 + .158 * scale + .166 * lift))

    # Two-link inverse kinematics. Resolve the knee in the circle of sphere
    # intersection, using an outward pole so neither femur crosses the body.
    delta = ankle - hip
    length = delta.length
    if not abs(femur - tibia) < length < femur + tibia:
        raise ValueError("Foot outside the worker's reach")
    axis = delta / length
    tangent = UP.cross(axis).normalized()
    pole = tangent.cross(axis) * -math.cos(twist) + tangent * (side * math.sin(twist))
    along = (length * length + femur * femur - tibia * tibia) / (2 * length)
    knee = hip + axis * along + pole * math.sqrt(femur * femur - along * along)

    direction = V((heading[0], side * heading[1], 0)).normalized()
    joints = [base, coxa, hip, knee, ankle]
    # Long basitarsus slopes down to four progressively flatter distal joints.
    for run, drop in ((.222, .119), (.087, .025), (.064, .012), (.052, .006), (.085, -.004)):
        joints.append(joints[-1] + (direction * run - UP * drop) * scale)
    return joints, direction


class _Leg:
    """One mesh per leg, independently closed shells and named groups per part."""
    def __init__(self):
        self.points, self.faces, self.slots, self.groups = [], [], [], {}

    def sweep(self, name, stations, across, slot, sides=12, depth=1.0):
        # Each section has a centre and a radius. Parallel transport the broad
        # axis along the gently bent shaft so the highlight does not flip.
        first = len(self.points)
        start = len(self.faces)
        self.points.append(stations[0][0])
        for i, (centre, radius) in enumerate(stations[1:-1], 1):
            axis = (stations[i + 1][0] - stations[i - 1][0]).normalized()
            across = (across - axis * across.dot(axis)).normalized()
            high = axis.cross(across) * depth
            ring = len(self.points)
            for j in range(sides):
                angle = math.tau * j / sides
                self.points.append(centre + radius * (math.cos(angle) * across + math.sin(angle) * high))
                a, b = ring + j, ring + (j + 1) % sides
                self.faces.append((first, b, a) if i == 1 else (a - sides, b - sides, b, a))
        tip = len(self.points)
        self.points.append(stations[-1][0])
        self.faces.extend((ring + j, ring + (j + 1) % sides, tip) for j in range(sides))
        self.slots.extend([slot] * (len(self.faces) - start))
        self.groups.setdefault(name, []).extend(range(first, len(self.points)))

    def shaft(self, name, start, end, profile, slot, sides=14, bow=0, depth=1.0):
        axis = (end - start).normalized()
        width = UP.cross(axis).normalized()
        broad = axis.cross(width)
        lines = [(start.lerp(end, u) + broad * (4 * bow * u * (1 - u)), r) for u, r in profile]
        self.sweep(name, lines, width, slot, sides, depth)

    def setae(self, shaft, name, sides, count, seed, scale=1., first=1):
        # Root the bristles on the loft itself. Sample the same face and
        # bilinear coordinates in every pose, including the baked keys.
        rings = self.groups[shaft][1:-1]
        rng = Random(seed)
        for _ in range(count):
            i = rng.randrange(first, len(rings) // sides - 2)
            j = rng.randrange(sides)
            k = i * sides
            adj = (j + 1) % sides
            a, b = self.points[rings[k + j]], self.points[rings[k + adj]]
            c, d = self.points[rings[k + sides + j]], self.points[rings[k + sides + adj]]
            u, v = rng.random(), rng.random()
            point = a.lerp(b, u).lerp(c.lerp(d, u), v)
            axis = ((c - a) + (d - b)).normalized()
            normal = ((b - a) + (d - c)).cross(axis).normalized()
            base = point - normal * (.002 * scale)
            rake = axis * rng.uniform(.028, .057) * scale
            rise = normal * rng.uniform(.016, .042) * scale
            radius = rng.uniform(.0014, .0026) * scale
            self.sweep(name, [(base, 0), (point, radius),
                              (point + rake * .46 + rise * .65, radius * .58),
                              (point + rake + rise, 0)], axis, 3, 5)

    def link(self, name, root, materials):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.points, [], self.faces)
        for key in ('leg', 'joint', 'band', 'hair'):
            mesh.materials.append(materials[key])
        for poly, slot in zip(mesh.polygons, self.slots):
            poly.material_index = slot
            poly.use_smooth = True
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        (root.users_collection[0] if root.users_collection else bpy.context.collection).objects.link(obj)
        obj.parent = root
        for label, indices in self.groups.items():
            obj.vertex_groups.new(name=label).add(indices, 1.0, 'REPLACE')
        return obj


def _limb(pair, side, phase):
    leg = _Leg()
    chain, forward = pose(pair, side, phase)
    base, coxa, hip, knee, ankle = chain[:5]
    # The three sockets share a small patch of the underside. Broaden the
    # base against the body and flatten the profile toward the hinge. These
    # are profile estimates, keeping all joint centres in the original pose.
    width, taper, bend, depth = (
        (.104, .62, -.012, .84),
        (.090, .45, -.021, .80),
        (.115, .53, -.018, .86),
    )[pair]
    leg.shaft("Coxa", base, coxa, (
        (-.20, 0), (-.11, width * .7), (-.01, width * .92), (.12, width),
        (.27, width * .99), (.40, width * .92), (.58, width * .76),
        (.73, width * taper), (.84, .050), (.91, .054), (1., .048), (1.09, 0)),
        1, 16, bend, depth)
    # The short trochanter flares at the femur. Its thinner outer lip
    # catches light where the loaded leg folds back against the body.
    leg.shaft("Trochanter", coxa, hip, (
        (-.18, 0), (-.04, .033), (.11, .038), (.31, .036), (.52, .043),
        (.72, .051), (.86, .052), (.97, .039), (1.12, 0)),
        0, 14, -.010, 1.13)
    leg.shaft("Femur", hip, knee, (
        (-.029, 0), (.003, .034), (.048, .042), (.11, .048), (.20, .059),
        (.29, .067), (.40, .071), (.51, .070), (.62, .065), (.73, .054),
        (.82, .045), (.90, .039), (.943, .038), (.972, .044), (.994, .043),
        (1.021, .031), (1.037, 0)), 0, 16, .051, 1.29)
    leg.shaft("Knee", knee.lerp(hip, .06), knee.lerp(ankle, .07), (
        (-.15, 0), (.05, .028), (.29, .033), (.56, .030), (.75, .026), (1.06, 0)),
        1, 12)
    leg.shaft("Tibia", knee, ankle, (
        (-.028, 0), (-.01, .027), (.02, .034), (.053, .031), (.106, .027),
        (.18, .027), (.30, .029), (.41, .034), (.52, .038), (.63, .045),
        (.72, .049), (.80, .051), (.875, .049), (.93, .046), (.971, .050),
        (1.00, .038), (1.02, 0)), 0, 14, -.035, 1.14)
    # Different coats on the six limbs, stable throughout the walk.
    seed = 30 * (1 + side) + 3 * pair
    # Keep bristles off the embedded surface of the coxa.
    leg.setae("Coxa", "Coxal setae", 16, 28, seed + 10, .61, first=5)
    leg.setae("Trochanter", "Trochanter setae", 14, 12, seed + 11, .47)
    leg.setae("Femur", "Femoral setae", 16, 83, seed)
    leg.setae("Tibia", "Tibial setae", 14, 83, seed + 1)

    # Distal spur beside the first tarsomere, more hooked on the forelegs.
    out = UP.cross(forward)
    start = ankle.lerp(knee, .032) - out * (.021 * side)
    end = ankle - UP * (.105 if pair == 0 else .082) + forward * .05
    leg.sweep("Spur", [(start, 0), (start.lerp(end, .12), .015),
              (start.lerp(end, .57) - forward * .021, .009), (end, 0)], out, 2, 9)

    for n, (a, b) in enumerate(zip(chain[4:], chain[5:]), 1):
        r = (.031, .026, .024, .022, .024)[n - 1]
        leg.shaft(f"Tarsus {n}", a, b, (
            (-.08, 0), (.006, r * .62), (.16, r * .72), (.35, r * .77),
            (.57, r * .89), (.80, r * 1.12), (.91, r), (.98, r * .71),
            (1.055, 0)), 0 if n == 1 else 2, 10, .009 if n == 1 else .003)
    leg.setae("Tarsus 1", "Tarsal setae", 10, 21, seed + 2, .71)
    pivot = chain[-1]
    for k in (-1, 1):
        # Twin hooked ungues touch the substrate with the point only.
        stations = [(pivot + forward * d + out * (k * w) + UP * h, r) for d, w, h, r in (
            (-.019, .006, 0, 0), (0, .012, .002, .011), (.028, .021, .008, .010),
            (.051, .029, .002, .008), (.067, .031, -.017, .005), (.064, .032, -.039, 0))]
        leg.sweep("Claw " + ("A" if k < 0 else "B"), stations, out, 0, 9)
    return leg


def build(root, m, phase=0.0):
    """Create six parented leg meshes at a single instant, leaving playback alone."""
    objects = []
    for side, label in ((1, "L"), (-1, "R")):
        for pair, params in enumerate(PAIRS):
            name = f"GEO-Leg.{label}.{params[0]}"
            objects.append(_limb(pair, side, phase).link(name, root, m))
    return objects

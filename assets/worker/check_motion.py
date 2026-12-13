"""Reopen each saved motion scene and test evaluated geometry without rendering.

blender -b --factory-startup --disable-autoexec target/pair/rubra/rubra.blend --python-exit-code 2 -P check_motion.py

One scene unit is one mm. Tests claw contact with the clay (ignoring dust),
leg/socket contact, leg/capsule and appendage intersections at integer frames, excluding elbows.
The body origin is a balance proxy. No physics or subframe guarantees.
"""
import json
import math

import bpy
from mathutils.bvhtree import BVHTree

EPS = 1e-5


def run():
    if not __debug__ or not bpy.app.background:
        raise RuntimeError('Use background Blender with assertions enabled')
    scene = bpy.context.scene
    assert (scene.frame_start, scene.frame_end, scene.render.fps) == (1, 48, 24)
    objects = scene.objects
    root = objects[scene.name + ' · worker']
    neck = objects['Neck · sampling']
    trunk = objects['Thorax · weight transfer']
    assert neck.parent == trunk and trunk.parent == root
    deps = bpy.context.evaluated_depsgraph_get()
    rim = objects['GEO-wheel-thrown rim']
    clay = BVHTree.FromObject(rim, deps)
    capsule = objects['GEO-Head-Capsule']
    shell = BVHTree.FromObject(capsule, deps)
    mid = next(o for o in trunk.children if o.name.endswith('-mesosoma'))
    middle = BVHTree.FromObject(mid, deps)
    legs = [o for o in root.children if o.name.startswith('GEO-Leg.')]
    assert len(legs) == 6
    claws, sockets = {}, {}
    for leg in legs:
        coxa = leg.vertex_groups['Coxa'].index
        sockets[leg] = {v.index for v in leg.data.vertices if any(g.group == coxa for g in v.groups)}
        ids = [leg.vertex_groups[label].index for label in ('Claw A', 'Claw B')]
        claws[leg] = [[v.index for v in leg.data.vertices if any(g.group == i for g in v.groups)]
                      for i in ids]
    antennae = []
    for side in 'LR':
        base, tip = (objects['GEO-Head-' + part + '-' + side] for part in ('Scape', 'Funiculus'))
        assert base.parent == neck and tip.parent == base
        antennae.extend([base, tip])
    parts = legs + antennae
    faces = {o: [tuple(p.vertices) for p in o.data.polygons] for o in parts}
    planted, rotations, sweeps, x = {}, {}, {}, []
    rolls = []
    min_feet, min_z, drift = 6, math.inf, 0.
    for frame in range(1, 49):
        scene.frame_set(frame)
        deps = bpy.context.evaluated_depsgraph_get()
        origin = root.evaluated_get(deps).matrix_world.translation
        to_mid = mid.evaluated_get(deps).matrix_world.inverted()
        to_head = capsule.evaluated_get(deps).matrix_world.inverted()
        to_rim = rim.evaluated_get(deps).matrix_world.inverted()
        x.append(origin.x)
        rolls.append(trunk.rotation_euler.x)
        pause = 21 <= frame <= 29
        trees, angles = {}, []
        for part in parts:
            obj = part.evaluated_get(deps)
            vertices = [obj.matrix_world @ v.co for v in obj.data.vertices]
            low = min(v.z for v in vertices)
            assert low >= -EPS, (frame, part.name, low)
            tree = BVHTree.FromPolygons(vertices, faces[part])
            for other, previous in trees.items():
                if part.parent != other:
                    assert not tree.overlap(previous), (frame, part.name, other.name)
            trees[part] = tree
            if part in antennae:
                min_z = min(min_z, low)
                if pause:
                    q = obj.matrix_local.to_quaternion()
                    start = rotations.setdefault(part, q)
                    sweeps[part] = max(sweeps.get(part, 0.), start.rotation_difference(q).angle)
                continue
            limb = BVHTree.FromPolygons([to_head @ v for v in vertices], faces[part])
            assert not shell.overlap(limb), (frame, part.name, 'head contact')
            # Weight shifts move the trunk relative to the feet. Permit
            # intersection only inside the coxa at each attachment.
            socket = BVHTree.FromPolygons([to_mid @ v for v in vertices], faces[part])
            hits = socket.overlap(middle)
            assert hits, (frame, part.name, 'detached socket')
            assert all(sockets[part].issuperset(faces[part][i]) for i, _ in hits), (
                frame, part.name, 'trunk collision')
            a, b = [min((vertices[i] for i in ids), key=lambda v: v.z) for ids in claws[part]]
            if min(a.z, b.z) > EPS:
                planted.pop(part, None)
                continue
            assert max(a.z, b.z) < EPS, (frame, part.name, 'uneven claws')
            for point in (a, b):
                ray = to_rim @ point
                ray.z += .05
                depth = clay.ray_cast(ray, (0, 0, -1))[3]
                assert depth is not None and abs(depth-.05) < EPS, (frame, part.name, 'off rim')
            c, d = planted.setdefault(part, (a, b))
            drift = max(drift, (a-c).length, (b-d).length)
            offset = .5*(a+b) - origin
            angles.append(math.atan2(offset.y, offset.x))
        angles.sort()
        assert len(angles) >= 3 and (not pause or len(angles) == 6), (frame, angles)
        assert max(b-a for a, b in zip(angles, angles[1:]+[angles[0]+math.tau])) < math.pi, frame
        min_feet = min(min_feet, len(angles))
    assert min_feet == 3 and drift < EPS, (min_feet, drift)
    assert max(x[20:29])-min(x[20:29]) < EPS and abs(x[-1]-x[0]-31*.94/16) < EPS
    assert min(rolls) < -.025 and max(rolls) > .025
    assert max(abs(v) for v in rolls[20:29]) < EPS
    assert min(sweeps.values()) > .05, sweeps
    print(json.dumps(dict(worker=scene.name, frames=len(x), minimum_support=min_feet,
                          max_slip_mm=drift, antenna_min_z_mm=min_z,
                          minimum_joint_sweep_deg=math.degrees(min(sweeps.values())))))


if __name__ == '__main__':
    run()

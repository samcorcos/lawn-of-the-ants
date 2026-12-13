"""Sample the unloaded, straight, level walking study with Blender 5.3.

Run from this folder:
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python test_gait.py

Checks the posed meshes, including all leg hairs, against each other and the
fixed trunk and head shells. Excludes soft trunk/head hairs and intended overlap
within a single leg. The body origin is a support proxy, not a measured centre
of mass. Discrete surface intersections cannot exclude complete containment or
motion between samples. This does not test the rim, loads, turns or live gait.
"""
import json
import math
from pathlib import Path
import sys

STEPS = 200
EPS = 1e-6  # millimetres, includes float32 mesh rounding


def _geometry(obj):
    # Head pieces have independent local pivots. Compare in one common frame.
    return ([obj.matrix_world @ v.co for v in obj.data.vertices],
            [tuple(f.vertices) for f in obj.data.polygons])


def _group(obj, label):
    index = obj.vertex_groups[label].index
    return {v.index for v in obj.data.vertices if any(g.group == index for g in v.groups)}


def _collisions(obj, vertices, faces, shells, siblings):
    from mathutils.bvhtree import BVHTree

    tree = BVHTree.FromPolygons(vertices, faces)
    for name, other in siblings.items():
        if tree.overlap(other):
            raise AssertionError(f"{obj.name} crosses {name}")
    siblings[obj.name] = tree

    socket = _group(obj, "Coxa")
    for name, other in shells.items():
        hits = tree.overlap(other)
        if name in {"GEO-Worker-mesosoma", "GEO-Rubra-mesosoma"}:
            if not hits:
                raise AssertionError(f"{obj.name} missing its thoracic attachment")
            # Only the actual coxa faces are exempt, not the entire leg base.
            hits = [(a, b) for a, b in hits if not socket.issuperset(faces[a])]
        if hits:
            raise AssertionError(f"{obj.name} crosses {name} at faces {hits[0]}")


def _supported(points):
    # The origin lies strictly inside the convex hull iff no half-plane
    # through it contains all the planted foot centres.
    angles = sorted(math.atan2(p.y, p.x) for p in points)
    return len(angles) >= 3 and all(
        b - a < math.pi for a, b in zip(angles, angles[1:] + [angles[0] + math.tau])
    )


def run():
    import bpy
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree

    if not bpy.app.background or not __debug__:
        raise RuntimeError("Use background Blender with Python assertions enabled")
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import body
    import head
    import legs

    root = bpy.data.objects.new("Gait fixture", None)
    bpy.context.collection.objects.link(root)
    keys = ("shell", "joint", "hair", "leg", "band", "eye", "amber")
    materials = {k: bpy.data.materials.new(k) for k in keys}
    red = '--rubra' in sys.argv
    if red:
        import rubra
        rubra.build(root, materials)
    else:
        body.build(root, materials)
    head.build(root, materials, red=red)
    bpy.context.view_layer.update()
    shells = {
        o.name: BVHTree.FromPolygons(*_geometry(o)) for o in root.children_recursive
        if o.type == 'MESH' and materials['hair'] not in list(o.data.materials)
    }
    prefix = 'GEO-Rubra-' if red else 'GEO-Worker-'
    assert {prefix+'mesosoma', prefix+'gaster', 'GEO-Head-Capsule'} <= shells.keys()
    anchors, last, tripods = {}, {}, set()
    max_drift = max_length_error = max_motion = 0.
    min_support = 6
    for step in range(STEPS + 1):
        p = step / STEPS
        # Advance in world space only for measuring ground-relative foot slip.
        advance = Vector((p * legs.STRIDE, 0, 0))
        objects = legs.build(root, materials, p % 1)
        bpy.context.view_layer.update()
        assert len(objects) == 6 and all(o.parent == root for o in objects)
        support, siblings = {}, {}
        for obj in objects:
            _, label, pair_name = obj.name.split(".")
            row = next(i for i, spec in enumerate(legs.PAIRS) if spec[0] == pair_name)
            side = 1 if label == "L" else -1
            key = (side, row)
            joints, _ = legs.pose(row, side, p % 1)
            for i in (2, 3):
                length = (joints[i+1] - joints[i]).length
                error = abs(length - legs.PAIRS[row][i+1])
                max_length_error = max(max_length_error, error)
            vertices, faces = _geometry(obj)
            if step % 5 == 0:
                try:
                    _collisions(obj, vertices, faces, shells, siblings)
                except AssertionError as error:
                    raise AssertionError(f"phase {p}: {error}") from error
            if key in last:
                assert len(vertices) == len(last[key])
                motion = max((a-b).length for a, b in zip(vertices, last[key]))
                max_motion = max(max_motion, motion)
            last[key] = vertices
            assert min(v.z for v in vertices) >= -EPS, (p, key, "below plane")
            tips = [min((vertices[i] for i in _group(obj, name)), key=lambda v: v.z)
                    for name in ("Claw A", "Claw B")]
            if min(v.z for v in tips) <= EPS:
                assert max(v.z for v in tips) <= EPS, (p, key, "one claw hovering")
                support[key] = (tips[0] + tips[1]) * .5
                current = [tip + advance for tip in tips]
                original = anchors.setdefault(key, current)
                max_drift = max(max_drift, *((a-b).length for a, b in zip(current, original)))
            else:
                anchors.pop(key, None)
        assert _supported(support.values()), (p, "unstable support")
        if step == 0:
            assert len(support) == 6
        if len(support) == 3:
            tripods.add(frozenset(support))
        min_support = min(min_support, len(support))
        # Rebuild from the public API each phase, recycling only this fixture.
        for obj in objects:
            mesh = obj.data
            bpy.data.objects.remove(obj, do_unlink=True)
            bpy.data.meshes.remove(mesh)

    assert tripods == {frozenset(((s, 0), (-s, 1), (s, 2))) for s in (1, -1)}
    assert max_drift < EPS and max_length_error < EPS, (max_drift, max_length_error)
    assert max_motion < .04, ("unexpected jump between samples", max_motion)
    print(json.dumps(dict(
        poses=STEPS+1, bvh_poses=STEPS//5+1, fixed_shells=len(shells),
        stride_mm=legs.STRIDE, minimum_planted=min_support,
        max_planted_claw_drift_mm=max_drift, max_link_error_mm=max_length_error,
        max_vertex_step_mm=max_motion,
    ), sort_keys=True))


if __name__ == "__main__":
    run()

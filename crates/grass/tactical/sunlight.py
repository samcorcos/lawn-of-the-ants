"""Sample the fixed meadow sun at approximate worker height, above the soil."""
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
from scene import build


def bake():
    # Temporary food meshes disappear with stock and must not cast permanent shade.
    scene = build(empty=True)
    graph = bpy.context.evaluated_depsgraph_get()
    toward_sun = scene.objects['Key'].matrix_world.to_quaternion() @ Vector((0, 0, 1))
    blockers = []
    relief = []
    for obj in scene.objects:
        if obj.type != 'MESH' or obj.name.startswith('GEO-Yard-'):
            continue
        # Procedural geometry is authored in world coordinates.
        assert obj.matrix_world.is_identity, obj.name
        tree = BVHTree.FromObject(obj, graph)
        blockers.append(tree)
        if obj.name.startswith(('GEO-Nest-', 'GEO-Clay-')):
            relief.append(tree)
    assert blockers and toward_sun.z > 0
    # Average a 4 × 4 square of rays per texel, with row 0 at screen top.
    hits = bytearray(300 * 200)
    for y in range(800):
        for x in range(1200):
            # Workers cross the mounds and clay, rather than tunneling
            # through them. Leaves can occlude a worker from above.
            origin = (x + .5, 799.5 - y, 300.)
            z = 0.
            for tree in relief:
                hit = tree.ray_cast(origin, (0, 0, -1))[0]
                if hit is not None:
                    z = max(z, hit.z)
            point = (origin[0], origin[1], z + 6.)
            if not any(tree.ray_cast(point, toward_sun)[0] for tree in blockers):
                hits[(y // 4) * 300 + x // 4] += 1
    return bytes(round(255 * n / 16) for n in hits)


if __name__ == '__main__':
    path = ROOT / 'target' / 'sunlight.r8'
    path.parent.mkdir(exist_ok=True)
    path.write_bytes(bake())
    print(path)

"""Read an existing saved pair.py scene in Blender. No scene changes or renders."""
from math import radians

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

assert abs(bpy.context.scene.unit_settings.scale_length - .001) < 1e-8
pieces = bpy.data.objects
anchor = pieces['GEO-Head-Cornea-L']
unpitch = Matrix.Rotation(radians(-18), 3, 'Y')
trees = []
for key in ['Capsule', 'Cornea-L', 'Cornea-R', 'Ommatidia-L', 'Ommatidia-R']:
    part = pieces['GEO-Head-' + key]
    assert part.parent == anchor.parent and not part.modifiers
    assert part.scale == Vector((1, 1, 1)) and part.rotation_euler.to_matrix().is_identity
    offset = part.location - anchor.location
    vertices = [unpitch @ (v.co + offset) for v in part.data.vertices]
    trees.append(BVHTree.FromPolygons(vertices, [tuple(f.vertices) for f in part.data.polygons]))


def chord(x, z):
    # From each side take the outermost visible cuticle or facet.
    width = 0
    for side in (-1, 1):
        hits = [tree.ray_cast((x, side, z), (0, -side, 0), 1)[0] for tree in trees]
        width += max(side * p.y for p in hits if p is not None)
    return width


# Eye center in head.py. Probe the same offsets as the scan calipers.
x0, z0 = -.088, .179
eyes = [chord(x0 + i, z0 + j) for i in (0, -.015, .015) for j in (0, -.015, .015)]
behind = [max(chord(x0 - depth, k / 1000) for k in range(-140, 81, 10))
          for depth in (.15, .13, .17)]
for label, values in [('eye', eyes), ('behind', behind)]:
    print(f'{label} {values[0]:.4f} mm (range {min(values):.4f}–{max(values):.4f})')
print(f'width ratio {eyes[0] / behind[0]:.3f}')

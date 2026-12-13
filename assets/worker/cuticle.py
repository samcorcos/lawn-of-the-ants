"""Procedural worker look development for Blender 5.3 Cycles, 1 BU = 1 mm.

All numeric colors are scene-linear. Pore pitch is an art setting.
Bake procedural channels before game export. Eye facets are in the mesh.
"""

import bpy


def _node(tree, kind, x, y, label, **values):
    node = tree.nodes.new("ShaderNode" + kind)
    node.location = (x, y)
    node.label = label
    for socket, value in values.items():
        node.inputs[socket].default_value = value
    return node


def _coordinates():
    # Use lengths of the local unit axes in world space. This keeps the pits
    # a fixed size under nonuniform scale, without swimming during rigid motion.
    tree = bpy.data.node_groups.new("Worker | local millimetres", "ShaderNodeTree")
    for name in ("Millimetres", "Grain"):
        tree.interface.new_socket(name=name, in_out="OUTPUT", socket_type="NodeSocketVector")
    output = tree.nodes.new("NodeGroupOutput")
    output.location = (600, 240)
    link = tree.links.new
    scale = _node(tree, "CombineXYZ", -100, 0, "Object scale")
    for index, axis in enumerate("XYZ"):
        start = _node(tree, "VectorTransform", -640, -240*index, axis)
        start.vector_type = "VECTOR"
        start.convert_from = "OBJECT"
        start.convert_to = "WORLD"
        start.inputs["Vector"].default_value = tuple(float(index == j) for j in range(3))
        length = _node(tree, "VectorMath", -390, -240*index, "Axis length")
        length.operation = "LENGTH"
        link(start.outputs[0], length.inputs[0])
        link(length.outputs["Value"], scale.inputs[index])
        if index == 0:
            link(start.outputs[0], output.inputs["Grain"])
    coord = _node(tree, "TexCoord", -100, 370, "Local position")
    mul = _node(tree, "VectorMath", 160, 290, "Physical pitch")
    mul.operation = "MULTIPLY"
    link(coord.outputs["Object"], mul.inputs[0])
    link(scale.outputs[0], mul.inputs[1])
    link(mul.outputs[0], output.inputs["Millimetres"])
    return tree


def _surface(coords, name, dark, light, rough, grain, relief, *, eye=False, amber=False):
    mat = bpy.data.materials.new("MAT-worker_" + name)
    tree = mat.node_tree
    link = tree.links.new
    bsdf = tree.nodes["Principled BSDF"]
    bsdf.location = (420, 230)
    tree.nodes["Material Output"].location = (800, 230)
    p = bsdf.inputs
    mat.diffuse_color = tuple((a + b) * .5 for a, b in zip(dark, light)) + (1.0,)
    mat.roughness = sum(rough)*.5
    p["Base Color"].default_value = mat.diffuse_color
    p["Metallic"].default_value = 0.0
    p["IOR"].default_value = 1.45 if amber else 1.53
    p["Specular Tint"].default_value = (1.0, .955, .875, 1.0)
    basis = _node(tree, "Group", -1020, 190, "Local, 1 unit = 1 mm")
    basis.node_tree = coords
    point = basis.outputs["Millimetres"]
    if grain:
        p["Anisotropic"].default_value = grain
        link(basis.outputs["Grain"], p["Tangent"])

    # Pigment variation follows larger patches than the waxy surface finish.
    pigment = _node(tree, "TexNoise", -710, 460, "Pigment", Scale=13 if amber else 6.5,
                    Detail=3, Roughness=.55)
    link(point, pigment.inputs[0])
    ramp = _node(tree, "ValToRGB", -310, 480, "Pigment limits")
    lo, hi = ramp.color_ramp.elements
    lo.position, hi.position = .225, .775
    lo.color, hi.color = (*dark, 1), (*light, 1)
    link(pigment.outputs[0], ramp.inputs["Fac"])
    link(ramp.outputs["Color"], p["Base Color"])

    finish = _node(tree, "TexNoise", -710, 10, "Polish", Scale=35, Detail=2, Roughness=.48)
    link(point, finish.inputs[0])
    limits = _node(tree, "MapRange", -305, 85, "Roughness limits")
    limits.inputs["From Min"].default_value = .22
    limits.inputs["From Max"].default_value = .78
    limits.inputs["To Min"].default_value, limits.inputs["To Max"].default_value = rough
    link(finish.outputs[0], limits.inputs[0])
    link(limits.outputs[0], p["Roughness"])

    if relief:
        if amber:
            height = finish.outputs[0]
        else:
            cells = _node(tree, "TexVoronoi", -710, -400, "Punctures")
            cells.inputs["Scale"].default_value = 48
            cells.inputs["Randomness"].default_value = 1.0
            link(point, cells.inputs[0])
            profile = _node(tree, "MapRange", -305, -395, "Pit shoulder")
            profile.interpolation_type = "SMOOTHSTEP"
            profile.inputs["From Max"].default_value = .26
            link(cells.outputs["Distance"], profile.inputs[0])
            height = profile.outputs[0]
        bump = _node(tree, "Bump", 100, -365, "Relief in mm", Strength=.65, Distance=relief)
        link(height, bump.inputs["Height"])
        if name in ('chitin', 'rubra_shell', 'rubra_head', 'rubra_gaster'):
            # Shallow waviness at a different scale from the fine punctures.
            n = _node(tree, "TexNoise", -394, -694, "Plate texture", Scale=18, Detail=4)
            link(point, n.inputs[0])
            ripple = _node(tree, "Bump", 148, -605, "Microsculpture",
                           Strength=.67, Distance=.004 if name == 'rubra_shell' else .0019)
            link(n.outputs[0], ripple.inputs["Height"])
            link(bump.outputs[0], ripple.inputs["Normal"])
            link(ripple.outputs[0], p["Normal"])
        else:
            link(bump.outputs[0], p["Normal"])

    if amber:
        # A solid crumb with a tacky glaze.
        p["Transmission Weight"].default_value = .24
        p["Subsurface Weight"].default_value = .16
        p["Subsurface Scale"].default_value = .048
        p["Coat Weight"].default_value = .46
        p["Coat Roughness"].default_value = .067
        link(bump.outputs[0], p["Coat Normal"])
    elif eye:
        p["Coat Weight"].default_value = .16
        p["Coat Roughness"].default_value = .12
    elif name in ("chitin", "setae"):
        p["Sheen Weight"].default_value = .065 if name == "chitin" else .22
        p["Sheen Tint"].default_value = (.57, .47, .36, 1)
        p["Sheen Roughness"].default_value = .43
    # Only the thin extremities admit a little backlight. Keep the
    # pigmented trunk opaque enough to preserve its silhouette.
    if name in ('appendage', 'joint', 'rubra_leg', 'rubra_joint'):
        p['Transmission Weight'].default_value = .075 if name.startswith('rubra') else .04
        p['Subsurface Scale'].default_value = .026
        p['Subsurface Weight'].default_value = .13
    return mat


def make():
    """Return a fresh material palette, leaving scene and objects untouched."""
    coords = _coordinates()
    return {
        "shell": _surface(coords, "chitin", (.008, .0051, .0036), (.038, .024, .014),
                          (.245, .46), .22, .00155),
        "joint": _surface(coords, "joint", (.011, .004, .002), (.033, .014, .006),
                          (.42, .52), .07, .00036),
        "eye": _surface(coords, "facets", (.002, .0015, .0012), (.008, .005, .003),
                        (.175, .248), 0, 0, eye=True),
        "hair": _surface(coords, "setae", (.063, .040, .023), (.15, .11, .07),
                         (.41, .49), .18, 0),
        "leg": _surface(coords, "appendage", (.027, .010, .0039), (.128, .051, .018),
                        (.32, .49), .17, .0005),
        "band": _surface(coords, "seam", (.023, .012, .006), (.055, .033, .017),
                         (.39, .49), .19, .00029),
        "amber": _surface(coords, "amber", (.48, .086, .003), (1.0, .49, .035),
                          (.158, .298), 0, .009, amber=True),
    }


def rubra(m):
    """Warm pigmented cuticle and a darker polished gaster. Linear estimates."""
    coords = _coordinates()
    for key, dark, light, rough, relief in (
        ('shell', (.115, .034, .007), (.355, .112, .019), (.34, .56), .0018),
        ('head', (.037, .009, .003), (.147, .031, .006), (.37, .57), .002),
        ('ridge', (.110, .023, .005), (.29, .083, .02), (.31, .46), .0016),
        ('gaster', (.022, .005, .002), (.099, .023, .006), (.25, .36), .0009),
        ('band', (.054, .013, .004), (.162, .046, .012), (.32, .47), .0006),
        ('joint', (.075, .018, .003), (.201, .058, .012), (.40, .56), .0006),
        ('leg', (.123, .034, .006), (.39, .133, .025), (.27, .43), .0007),
        ('hair', (.147, .058, .013), (.31, .154, .061), (.37, .5), 0),
    ):
        m[key] = _surface(coords, 'rubra_' + key, dark, light, rough, .19, relief)
        if key == 'shell':
            p = m[key].node_tree.nodes['Principled BSDF'].inputs
            p['Subsurface Scale'].default_value = .019
            p['Subsurface Weight'].default_value = .08

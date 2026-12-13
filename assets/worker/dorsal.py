"""Orthographic shell normal XY, roughness and coverage. Projection in mm."""

import bpy


def prepare(scene, limbs):
    # Only static, dorsal surfaces. Avoid baking legs, feelers and their shadows.
    for obj in scene.objects:
        if obj.type == "MESH":
            obj.hide_render = not obj.name.startswith(
                (
                    "GEO-Worker-",
                    "GEO-Rubra-",
                    "GEO-Head-Capsule",
                    "GEO-Head-Clypeus",
                    "GEO-Head-Crown-setae",
                )
            )
    for obj in limbs:
        obj.hide_render = True
    for mat in bpy.data.materials:
        if not mat.name.startswith("MAT-worker_"):
            continue
        t = mat.node_tree
        p = t.nodes["Principled BSDF"].inputs
        n = p["Normal"]
        normal = (
            n.links[0].from_socket
            if n.is_linked
            else t.nodes.new("ShaderNodeNewGeometry").outputs["Normal"]
        )
        separate = t.nodes.new("ShaderNodeSeparateXYZ")
        t.links.new(normal, separate.inputs[0])
        combined = t.nodes.new("ShaderNodeCombineXYZ")
        for j in (0, 1):
            scale = t.nodes.new("ShaderNodeMath")
            scale.operation = "MULTIPLY_ADD"
            t.links.new(separate.outputs[j], scale.inputs[0])
            scale.inputs[1].default_value = 0.5
            scale.inputs[2].default_value = 0.5
            t.links.new(scale.outputs[0], combined.inputs[j])
        t.links.new(p["Roughness"].links[0].from_socket, combined.inputs[2])
        # Data only. Output raw values without illumination or tone mapping.
        emit = t.nodes.new("ShaderNodeEmission")
        t.links.new(combined.outputs[0], emit.inputs[0])
        t.links.new(emit.outputs[0], t.nodes["Material Output"].inputs["Surface"])
    scene.cycles.use_denoising = False
    scene.cycles.use_adaptive_sampling = False
    scene.render.filter_size = 1.25
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.look = "None"
    scene.view_settings.view_transform = "Raw"
    scene.view_settings.exposure = 0
    cam = scene.camera
    cam.data.dof.use_dof = False
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 6
    cam.location = (-0.5, 0, 8)
    cam.rotation_euler = (0, 0, 0)

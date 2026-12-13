"""A worn fired-clay lip and its immediate garden. One Blender unit is one mm.

No image maps or external dependencies. build() is additive. Preview shaders
use object-space textures and will need baking for a real-time renderer.
"""
import math
import random
import bpy
import bmesh
from mathutils import Vector, noise

TAU = math.tau


def _mesh(name, verts, faces, mats, ids=None, smooth=True):
    mesh = bpy.data.meshes.new('MESH-' + name)
    mesh.from_pydata(verts, [], faces)
    for material in mats:
        mesh.materials.append(material)
    if ids is not None:
        mesh.polygons.foreach_set("material_index", ids)
    if smooth:
        mesh.polygons.foreach_set("use_smooth", [True] * len(faces))
    mesh.update()
    obj = bpy.data.objects.new('GEO-' + name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def _material(name, rgb, roughness):
    mat = bpy.data.materials.new('MAT-' + name)
    mat.diffuse_color = (*rgb, 1)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = mat.diffuse_color
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['IOR'].default_value = 1.47
    return mat


def _variegate(mat, scale, depth, amount):
    """Soft granular shading for garden details outside the main focal plane."""
    tree = mat.node_tree
    surface = tree.nodes.get('Principled BSDF')
    texture = tree.nodes.new('ShaderNodeTexNoise')
    texture.location = (-790, 200)
    texture.inputs['Scale'].default_value = scale
    texture.inputs['Detail'].default_value = 3.
    coord = tree.nodes.new('ShaderNodeTexCoord')
    coord.location = (-1030,200)
    tree.links.new(coord.outputs['Object'], texture.inputs['Vector'])
    ramp = tree.nodes.new('ShaderNodeValToRGB')
    ramp.location = (-470,300)
    for stop, weight, position in zip(ramp.color_ramp.elements, (1.-amount,1.+amount), (.31,.69)):
        stop.color = (*(v * weight for v in mat.diffuse_color[:3]), 1.)
        stop.position = position
    tree.links.new(texture.outputs['Fac'], ramp.inputs[0])
    tree.links.new(ramp.outputs[0], surface.inputs['Base Color'])
    bump = tree.nodes.new('ShaderNodeBump')
    bump.location = (-345,-90)
    bump.inputs['Strength'].default_value = .57
    bump.inputs['Distance'].default_value = depth
    tree.links.new(texture.outputs['Fac'], bump.inputs['Height'])
    tree.links.new(bump.outputs[0], surface.inputs['Normal'])


def _clay(name, raw):
    mat = _material(name, (.53, .175, .075), .88)
    tree = mat.node_tree
    bsdf = tree.nodes.get('Principled BSDF')
    link = tree.links.new

    def node(kind, x, y, label):
        value = tree.nodes.new('ShaderNode' + kind)
        value.location = (x, y)
        value.label = label
        return value

    def ramp(socket, x, y, label, stops):
        r = node('ValToRGB', x, y, label)
        elements = r.color_ramp.elements
        for i, (pos, rgb) in enumerate(stops):
            e = elements[i] if i < 2 else elements.new(pos)
            e.position = pos
            e.color = (*rgb, 1.0)
        link(socket, r.inputs[0])
        return r.outputs[0]

    coords = node('TexCoord', -1740, 0, 'Clay space in mm').outputs['Object']

    def noise(scale, y, label):
        tex = node('TexNoise', -1460, y, label)
        link(coords, tex.inputs['Vector'])
        tex.inputs['Scale'].default_value = scale
        tex.inputs['Detail'].default_value = 3.0
        tex.inputs['Roughness'].default_value = .64
        return tex.outputs['Fac']

    kiln = noise(1.3, 600, 'Oxidation mottling')
    aggregate = noise(12, 260, 'Fine mineral inclusions')
    grit = noise(49, -125, 'Unglazed surface')
    palette = [
        (.23, (.368, .095, .043)), (.48, (.54, .165, .069)), (.76, (.632, .231, .105))
    ] if not raw else [
        (.23, (.320, .095, .034)), (.48, (.62, .21, .089)), (.76, (.77, .327, .16))
    ]
    earth = ramp(kiln, -1165, 595, 'Burnt sienna', palette)
    chips = ramp(aggregate, -1165, 277, 'Oxide and feldspar', [
        (.335, (.08, .05, .02)), (.43, (.76, .72, .62)),
        (.56, (1., .97, .92)), (.69, (1.19, 1.19, 1.19))])
    mixed = node('MixRGB', -814, 528, 'Mineral flecks')
    mixed.blend_type = 'MULTIPLY'
    mixed.inputs[0].default_value = .82
    link(earth, mixed.inputs[1])
    link(chips, mixed.inputs[2])

    texture = node('TexVoronoi', -1460, -502, 'Pinholes')
    link(coords, texture.inputs['Vector'])
    texture.inputs['Scale'].default_value = 4.3
    pores = ramp(texture.outputs['Distance'], -1165, -502, 'Open pores', [
        (.096, (.13, .08, .06)), (.166, (.97, .97, .96)), (.185, (1., 1., 1.))])
    finish = node('MixRGB', -513, 488, 'Fired body')
    finish.blend_type = 'MULTIPLY'
    finish.inputs[0].default_value = .88
    link(mixed.outputs[0], finish.inputs[1])
    link(pores, finish.inputs[2])
    link(finish.outputs[0], bsdf.inputs['Base Color'])
    rough = ramp(aggregate, -824, 253, 'Matte clay', [
        (.26, (.79,)*3), (.74, (.94,)*3)])
    link(rough, bsdf.inputs['Roughness'])
    previous = None
    for i, (source, strength, dist) in enumerate([
            (pores, .91, .048), (aggregate, .81, .038), (grit, .75, .012)]):
        b = node('Bump', -794 + i*203, -144 - 106*i, 'Grain ' + str(i))
        b.inputs['Distance'].default_value = dist * (1.3 if raw else 1)
        b.inputs['Strength'].default_value = strength
        link(source, b.inputs['Height'])
        if previous is not None:
            link(previous, b.inputs['Normal'])
        previous = b.outputs['Normal']
    link(previous, bsdf.inputs['Normal'])
    return mat


def _rim():
    # Dense sampling around the observed chip, coarser on the opposite wall.
    angles = [(-8+i*.025)/50 for i in range(640)]
    angles.extend(.16 + (TAU - .32) * k / 330 for k in range(330))
    verts, faces, ids = [], [], []
    profile = [(49.10,-11), (49.60,-5.5), (49.85,-3.5), (50,-2), (50,-.96)]
    profile += [(50,-.90+i*.035) for i in range(20)]
    profile += [(49.8+.2*math.cos(a), -.20+.2*math.sin(a))
                for a in [i*math.pi/24 for i in range(13)]]
    profile += [(49.80-i*.026,0) for i in range(1,14)]
    profile += [(49.4,0), (49.2,0), (45,0), (44.5,0), (44.32,0)]
    profile += [(44.28-.18*math.sin(a), -.18+.18*math.cos(a))
                for a in [i*math.pi/14 for i in range(8)]]
    profile += [(44.10,-.40),(44.10,-4.6),(43.9,-11)]
    cols = len(profile)
    raw = []
    for theta in angles:
        x = theta*50
        large = max(0, 1 - ((x+1.48)/.89)**2)
        little = max(0, 1 - ((x+.65)/.195)**2)
        lip = .021*math.sin(50*theta) + .012*math.cos(theta*253)
        for j, (r,z) in enumerate(profile):
            # Faceted scoop intersecting two faces of the rounded rim.
            jag = 0.
            if large + little > 0:
                q = Vector((x, z, r-50))
                jag = (.064 * noise.noise(3.5*q) + .027 * noise.noise(8.*q)
                       + .011 * noise.noise(17.*q))
            inset = (50-r)
            cut = (.362*large**.54 + .129*little + jag
                   + .036*math.sin(x*8)*large - .52*(-z) - inset)
            depth = max(0., cut) if large+little > 0 else 0.
            radius = r + lip - depth * .81
            verts.append((math.sin(theta)*radius, 47.3 - math.cos(theta)*radius,
                          z - depth*.39))
            raw.append(depth > .013)
    for i in range(len(angles)):
        for j in range(cols):
            a = i*cols+j
            b = ((i+1)%len(angles))*cols+j
            c = ((i+1)%len(angles))*cols+(j+1)%cols
            d = i*cols+(j+1)%cols
            faces.append((a,b,c,d))
            ids.append(int(raw[a] or raw[b] or raw[c] or raw[d]))
    obj = _mesh('wheel-thrown rim', verts, faces, [
        _clay('terracotta exterior', False), _clay('exposed fracture', True)], ids)
    for face, raw_face in zip(obj.data.polygons, ids):
        if raw_face:
            face.use_smooth = False
    return obj


def _scattered(name, chunks, materials, rng, detail=1):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1)
    bm.verts.index_update()
    points = [v.co.copy() for v in bm.verts]
    triangles = [tuple(v.index for v in face.verts) for face in bm.faces]
    bm.free()
    verts, faces, colors = [], [], []
    for center, size, index in chunks:
        ox,oy,oz = center
        rx,ry,rz = size
        start = len(verts)
        a = rng.random()*TAU
        ca,sa = math.cos(a),math.sin(a)
        for v in points:
            factor = rng.uniform(.74,1.17)
            verts.append((ox+factor*rx*(ca*v.x-sa*v.y),
                          oy+factor*ry*(sa*v.x+ca*v.y),oz+factor*rz*v.z))
        faces.extend(tuple(start+k for k in f) for f in triangles)
        colors.extend([index]*len(triangles))
    return _mesh(name, verts, faces, materials, colors, detail > 1)


def _dust(rng):
    mats = [_material('grog', (.266,.106,.053), .86),
            _material('crushed quartz', (.81,.63,.4), .66),
            _material('loam speck', (.058,.027,.013), .9),
            _material('feldspar', (.6,.328,.185), .79)]
    flecks = []
    for _ in range(1260):
        x,y = rng.uniform(-7,7),rng.uniform(-2.18,2.78)
        if abs(x)<2.3 and abs(y)<1.8 and rng.random()<.38:
            continue
        radius = .003 + .035*rng.random()**4
        flecks.append(((x,y,.0004),(radius,radius*rng.uniform(.6,1.5),radius*.5),rng.randrange(4)))
    return _scattered('mineral grit',flecks,mats,rng)


def _earth(rng):
    mats = [_material('loam', (.048,.021,.009), .93),
            _material('humus', (.027,.012,.006), .90),
            _material('stone', (.174,.132,.088), .81),
            _material('dry clod', (.099,.041,.017), .88)]
    for mat in mats:
        _variegate(mat, 6., .12, .68)
    floor = [(44*math.sin(i*TAU/128),47.3-44*math.cos(i*TAU/128),-1.52)
             for i in range(128)]
    _mesh('soil bed',floor,[tuple(range(len(floor)))],mats,smooth=False)
    chunks = []
    for _ in range(1040):
        x = rng.uniform(-17,11)
        y = rng.uniform(3.45,22) + x*x/87
        r = rng.uniform(.08,.69)
        chunks.append(((x,y,-1.35+rng.uniform(-.26,.18)),
                       (r,r*rng.uniform(.7,1.5),r*.83),rng.choice([0,0,1,1,1,2,3])))
    _scattered('earth and gravel',chunks,mats,rng,2)


def _grass(rng):
    # Thin folded ribbons with separately shaded ribs rather than flat planes.
    mats = [_material('grass olive',(.135,.246,.021),.44),
            _material('grass midrib',(.197,.293,.040),.48),
            _material('grass shadow',(.056,.133,.012),.43),
            _material('grass edge',(.239,.384,.054),.39),
            _material('grass young',(.14,.248,.030),.51)]
    for mat in mats:
        _variegate(mat, 3.1, .024, .29)
        node = mat.node_tree.nodes.get('Principled BSDF')
        node.inputs['Sheen Weight'].default_value = .11
        node.inputs['Subsurface Weight'].default_value = .09
        node.inputs['Subsurface Scale'].default_value = .065

    pts, faces, ids = [], [], []

    def blade_frame(fn, u, roll):
        tangent = (fn(u+.001) - fn(u-.001)).normalized()
        facing = Vector((.16,-1,.3))
        side = tangent.cross(facing).normalized()
        normal = side.cross(tangent).normalized()
        angle = roll * (.2 + u)
        edge = math.cos(angle)*side + math.sin(angle)*normal
        lift = math.cos(angle)*normal - math.sin(angle)*side
        return edge, lift

    def strand(fn, w, count, palette, roll):
        first = len(pts)
        profile = (-1, -.94, -.49, -.43, -.088, .088, .43, .49, .94, 1)
        cols = len(profile)
        for i in range(count+1):
            u = i/count
            center = fn(u)
            edge, lift = blade_frame(fn, u, roll)
            width = w*(1-.993*u**2.3)
            for f in profile:
                v = edge*f + lift*(.28*abs(f) + .053*(abs(f)<.09))
                pts.append(tuple(center + width*v))
            if i:
                k = first + (i-1)*cols
                for j, color in enumerate(palette):
                    faces.append((k+j,k+j+cols,k+j+cols+1,k+j+1))
                    ids.append(color)

    for _ in range(89):
        bx,by = rng.uniform(-19,10),rng.uniform(11,19)
        h = rng.uniform(5.4,12.4)
        dx,dy = rng.uniform(-7.1,7.5),rng.uniform(-3.0,4.5)
        v0 = Vector((bx,by,-1.66))
        bend = Vector((dx,dy,-h*.47))
        rise = Vector((0.,0.,h))
        strand(lambda u: v0+rise*u+bend*u*u,
               rng.uniform(.16,.58),16,rng.choice([
                   [1,0,4,0,1,0,1,4,1],[4,2,0,2,0,2,0,2,4],
                   [3,4,1,4,3,4,1,0,1]]),rng.uniform(-1.45,1.5))

    # Broad folded leaves interrupt the fine texture behind the worker.
    for x,y,h in [(-9.3,8.1,2.8),(2.4,8.2,2.75),(-6.1,9.7,1.65),(-1.6,8.4,1.35)]:
        base = Vector((x,y,-1.6))
        for k in range(6):
            angle = k * TAU / 6 + rng.uniform(-.23,.23)
            heading = Vector((math.cos(angle), math.sin(angle),0))
            side = Vector((-heading.y,heading.x,0))
            rise = Vector((0,0,h*rng.uniform(.65,1.15)))
            length = rng.uniform(1.24,2.68)
            first = len(pts)
            for i in range(18):
                u = i/17
                center = base + heading*length*u*u + rise*(2.05*u-1.08*u*u)
                width = .018 + .68 * math.sin(math.pi*u**2.35)**.81
                for f in (-1.,-.82,-.12,.12,.82,1.):
                    pts.append(tuple(center+side*width*f+Vector((0,0,.27*abs(f)*width))))
                if i:
                    a = first + (i-1)*6
                    for j, index in enumerate((2,2,0,2,2) if k%2 else (0,0,4,0,0)):
                        ids.append(index)
                        faces.append((a+j,a+j+6,a+j+7,a+j+1))

    # The long blade frames the worker in a loose arch well behind the feet.
    def arch(u):
        inv = 1-u
        return (inv**3*Vector((1.76,5.4,-1.64))
                + 3*inv**2*u*Vector((1.26,5.12,2.95))
                + 3*inv*u**2*Vector((-3.1,4.89,3.76))
                + u**3*Vector((-10.4,5.33,-1.18)))
    strand(arch,.31,76,[3,0,1,0,1,4,1,0,3],-.74)
    _mesh('arched meadow blades',pts,faces,mats,ids)

    dew = _material('dew',(.966,.989,1.),.046)
    clear = dew.node_tree.nodes.get('Principled BSDF')
    clear.inputs['Transmission Weight'].default_value = 1.
    clear.inputs['IOR'].default_value = 1.333
    for j,(u,r) in enumerate([(.248,.073),(.32,.127),(.362,.043),(.565,.083),(.682,.053)]):
        edge, lift = blade_frame(arch, u, -.74)
        point = arch(u) + (edge + .28*lift) * (.31*(1-.993*u**2.3)*.84) + lift*(r*.56)
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm,subdivisions=3,radius=r)
        mesh = bpy.data.meshes.new('MESH-dew')
        bm.to_mesh(mesh)
        bm.free()
        drop = bpy.data.objects.new('GEO-dew %d'%j,mesh)
        bpy.context.collection.objects.link(drop)
        drop.location = point
        drop.scale = (1.13,1.,.82)
        mesh.materials.append(dew)
        for face in mesh.polygons:
            face.use_smooth = True


def build():
    """Add only environment geometry and associated materials to the collection."""
    rng = random.Random(326)
    lip = _rim()
    _dust(rng)
    _earth(rng)
    _grass(rng)
    return lip

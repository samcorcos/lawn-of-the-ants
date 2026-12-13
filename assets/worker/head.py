"""Worker head study. Local dimensions in millimeters, +X toward the clypeus.

Measured anchors are the capsule, scape chord, socket spacing and eye axes.
Facet count, mandible articulation, setae and the exploratory pose are art
estimates. An external load depicts a solid morsel, not crop contents.
"""
import math
import random

import bpy
import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

TAU = math.tau
PITCH = Matrix.Rotation(math.radians(18), 3, 'Y')
CENTER = Vector((1.05, 0, .87))


def position(p):
    return CENTER + PITCH @ Vector(p)


class Surface:
    """Connected rings with end caps. Multiple hairs can share one mesh."""
    def __init__(self):
        self.v = []
        self.f = []

    def loft(self, rings):
        previous = None
        for row in rings:
            row = list(row)
            ids = tuple(range(len(self.v), len(self.v) + len(row)))
            self.v.extend(row)
            if previous is None:
                self.f.append(ids[::-1])
            else:
                for i in range(len(ids)):
                    self.f.append((previous[i - 1], previous[i], ids[i], ids[i - 1]))
            previous = ids
        self.f.append(previous)

    def tube(self, centers, radii, n=12, up=(0, 0, 1)):
        points = list(map(Vector, centers))
        rings = []
        normal = Vector(up)
        for i, (p, radius) in enumerate(zip(points, radii, strict=True)):
            axis = (points[min(i + 1, len(points)-1)] - points[max(i - 1, 0)]).normalized()
            if abs(axis.dot(normal)) > .98:
                normal = axis.orthogonal()
            u = normal.cross(axis).normalized()
            normal = axis.cross(u)
            w, h = radius if isinstance(radius, tuple) else (radius, radius)
            rings.append([p + u * (w * math.cos(TAU*j/n)) + normal * (h * math.sin(TAU*j/n))
                          for j in range(n)])
        self.loft(rings)

    def bristle(self, p, d, width):
        p, d = Vector(p), Vector(d)
        self.tube([p - d*.09, p + d*.43 + Vector((0, 0, d.length*.08)), p + d],
                  [width, width*.75, width*.09], 4)

    def commit(self, parent, name, mat, pivot=(0, 0, 0), smooth=True):
        pivot = position(pivot)
        mesh = bpy.data.meshes.new('GEO-Head-' + name)
        mesh.from_pydata([position(p) - pivot for p in self.v], [], self.f)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        if smooth:
            for face in bm.faces:
                face.smooth = True
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        obj = bpy.data.objects.new(mesh.name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.parent = parent
        obj.location = pivot
        mesh.materials.append(mat)
        return obj


# Station, half width, half depth and vertical offset. The broad occiput
# narrows at the genae before the short, raised median clypeal margin.
PROFILE = (
    (-.480, .023, .023, .012), (-.472, .145, .101, .015),
    (-.453, .237, .184, .022), (-.414, .330, .259, .022),
    (-.360, .397, .310, .019), (-.276, .449, .353, .009),
    (-.150, .477, .392, .000), (-.025, .480, .400, -.003),
    (.115, .462, .386, -.010), (.235, .426, .349, -.020),
    (.315, .388, .304, -.032), (.385, .333, .245, -.035),
    (.430, .262, .180, -.025), (.463, .176, .119, -.017),
    (.478, .096, .073, -.012), (.480, .047, .040, -.012),
)


def profile(x):
    i = next((i for i in range(len(PROFILE)-1) if PROFILE[i+1][0] >= x), len(PROFILE)-2)
    a, b, c, d = (PROFILE[j] for j in (max(0,i-1),i,i+1,min(len(PROFILE)-1,i+2)))
    dx = c[0] - b[0]
    t = (x - b[0]) / dx
    values = []
    for j in range(1,4):
        v = b[j] + t*t*(3-2*t)*(c[j]-b[j])
        v += dx*t*(1-t)**2*(c[j]-a[j]) / (c[0]-a[0])
        v -= dx*t*t*(1-t)*(d[j]-b[j]) / (d[0]-b[0])
        values.append(v)
    return values


def crown(x,y):
    w,h,z = profile(x)
    return z + h * max(0,1-abs(y/w)**2.45)**(1/2.45)


def capsule(root,m,rng):
    hull, hairs = Surface(), Surface()
    def signed(a):
        return math.copysign(abs(a)**(2/2.45), a)
    def section(x):
        w,h,z = profile(x)
        return [(x,w*signed(math.cos(a*TAU/64)),z+h*signed(math.sin(a*TAU/64))) for a in range(64)]
    stations = [a[0]+(b[0]-a[0])*n/3 for a,b in zip(PROFILE,PROFILE[1:]) for n in range(3)]
    hull.loft(section(x) for x in stations+[PROFILE[-1][0]])
    hull.commit(root,'Capsule',m['shell'],(-.46,0,-.059))
    # Scattered erect hairs above an oblique, closely appressed undercoat.
    for i in range(300):
        x = rng.uniform(-.441,.438)
        w, h, z = profile(x)
        y = rng.uniform(-.93,.93)*w
        if abs(y)>.34 and -.24<x<.05:
            continue
        up = rng.uniform(.042,.1) if i%9==0 else rng.uniform(.008,.018)
        hairs.bristle((x,y,crown(x,y)),(rng.uniform(-.047,-.023),y*.066,up),rng.uniform(.0012,.0021))
    hairs.commit(root,'Crown-setae',m['hair'])
    return hull


def eye(root,m,side,tag):
    # Fit to the capsule surface instead of burying a sphere in the cheek.
    def point(u,v,raise_by=0):
        x = -.088 + .124*u + .018*v
        z = .179 + .093*v - .024*u
        w,h,cz = profile(x)
        y = w*(1-abs((z-cz)/h)**2.45)**(1/2.45)
        return Vector((x, side*(y + raise_by), z))
    def ring(r,height,n=48):
        return [point(r*math.cos(TAU*i/n),r*math.sin(TAU*i/n),height) for i in range(n)]
    dome = Surface()
    dome.loft([ring(r,h) for r,h in [(1.08,-.016),(1.085,.001),(1.05,.009),
                                      (1,.011),(.80,.026),(.55,.039),(.28,.045),(.08,.047)]])
    dome.commit(root,'Cornea-'+tag,m['eye'])
    # Discrete, shallow convex facets on a close-packed lattice.
    facets = Surface()
    for row in range(-6,7):
        for col in range(-8,9):
            x,y = (col+.5*(row%2))*.141, row*.158
            if x*x+y*y>.91:
                continue
            def facet(radius,lift):
                ps=[]
                for j in range(6):
                    a = (j+.5)*TAU/6
                    u,v = x+radius*.081*math.cos(a),y+radius*.105*math.sin(a)
                    ps.append(point(u,v,.047-.036*(u*u+v*v)+lift))
                return ps
            facets.loft([facet(.87,-.004),facet(.983,.001),facet(.72,.0034),facet(.23,.0047)])
    facets.commit(root,'Ommatidia-'+tag,m['eye'])


def antenna(root,m,side,tag,rng):
    socket=Vector((.247,.175*side,crown(.247,.175)-.015))
    ball=Surface()
    ball.tube([socket+Vector((.22*t,0,t)) for t in [-.042,-.007,.012,.027,.045]],
              [.043,.073,.072,.050,.031],24)
    ball.commit(root,'Torulus-'+tag,m['joint'],socket)
    start=socket+Vector((.011,.007*side,.036))
    axis=Vector((.54+.045*side,.79*side,.337-.068*side)).normalized()
    elbow=start+axis*.93
    def pole(t):
        return start.lerp(elbow,t)+Vector((.009,0,.043))*math.sin(t*math.pi)
    rod=Surface()
    rod.tube([pole(t) for t in (-.022,0,.026,.059,.145,.32,.60,.84,.95,.982,1.006)],
             [.018,.038,.040,.024,.026,.028,.032,.037,.040,.038,.026],18)
    rod.commit(root,'Scape-'+tag,m['leg'],start)
    hairs=Surface()
    for i in range(62):
        t=rng.uniform(.13,.96)
        a = rng.uniform(0,TAU)
        radial=Vector((math.cos(a),0,math.sin(a)))
        radial=(radial-axis*axis.dot(radial)).normalized()
        hairs.bristle(pole(t)+radial*(.023+.014*t),
                      axis*.024+radial*rng.uniform(.011,.041),.0016)
    hairs.commit(root,'Scape-setae-'+tag,m['hair'],start)

    # The long basal scape bends sharply into a pedicel and ten flagellomeres.
    core, hairs = Surface(), Surface()
    node=elbow
    for i, length in enumerate((.108,.068,.071,.073,.074,.077,.080,.081,.084,.088,.131)):
        t=i/10
        direction=Vector((1,side*(.18-.43*t+.078*side),.25-.59*t-.05*side)).normalized()
        r=.027+.011*t**1.35
        where=lambda f:node + direction*(length*f)
        core.tube([where(f) for f in (-.045,.04,.15,.36,.78,.93,1.025)],
                  [r*.52,r*.72,r*.9,r,r*1.01,r*.9,r*(.16 if i==10 else .55)],14)
        for j in range(10):
            a=TAU*(j+rng.random())/10
            radial=Vector((0,math.cos(a),math.sin(a)))
            radial=(radial-direction*direction.dot(radial)).normalized()
            hairs.bristle(where(rng.uniform(.2,.8))+radial*(r*.91),
                          direction*.023+radial*rng.uniform(.012,.034),.0013)
        node=where(1)
    core.commit(root,'Funiculus-'+tag,m['leg'],elbow)
    hairs.commit(root,'Funiculus-setae-'+tag,m['hair'],elbow)


def mouth(root,m,rng,hull):
    shield, hairs, lip = Surface(), Surface(), Surface()
    # A broad upper shield tapers into a short labrum, above the moving jaws.
    shield.tube([(.287,0,.207),(.345,0,.177),(.402,0,.123),(.454,0,.064),(.483,0,.025)],
                [(.10,.053),(.136,.058),(.17,.054),(.16,.038),(.135,.019)],24)
    shield.commit(root,'Clypeus',m['shell'])
    lip.tube([(.442,0,-.027),(.477,0,-.045),(.509,0,-.055),(.527,0,-.067)],
             [(.109,.047),(.121,.047),(.093,.029),(.063,.014)],22)
    lip.commit(root,'Labrum',m['joint'])
    # Cast onto the foremost plate as the lateral margins meet the cheek.
    plates = [BVHTree.FromPolygons(part.v,part.f) for part in (hull,shield,lip)]
    for i in range(110):
        t=rng.random()
        y=rng.uniform(-.13,.13)
        z=.168-.16*t
        hits = [surface.ray_cast((1,y,z),(-1,0,0))[0] for surface in plates]
        x = max(hit.x for hit in hits if hit is not None)
        hairs.bristle((x-.001,y,z),(.039+.011*t,y*.059,-.038-.025*(i%7==0)),.00145)
    hairs.commit(root,'Clypeal-pubescence',m['hair'])
    for side,tag in ((1,'L'),(-1,'R')):
        jaw=Surface()
        def local(x,y,z):
            return Vector((x,side*y,z))
        base=local(.35,.265,-.045)
        jaw.tube([base,local(.405,.262,-.069),local(.464,.248,-.077),
                  local(.531,.215,-.089),local(.59,.176,-.100),local(.651,.139,-.098),
                  local(.683,.087,-.097),local(.684,.052,-.101)],
                 [(.063,.058),(.091,.082),(.088,.083),(.082,.071),(.066,.061),(.047,.042),
                  (.019,.024),(.004,.005)],18)
        for i in range(7):
            t=i/6
            p=local(.46+.18*t,.197-.082*t,-.087-.012*t)
            d=local(-.003+.012*t,-.054-.008*(i%3==0),-.011)
            jaw.tube([p,p+d*.48,p+d],[(.024,.029),(.015,.018),(.0015,.002)],9)
        jaw.commit(root,'Mandible-'+tag,m['leg'],base)
        # Paired lower mouthparts tucked under the lip.
        palp=Surface()
        p=local(.357,.087,-.145)
        for i in range(4):
            d=local(.051,.021-i*.015,-.031+.013*i)
            palp.tube([p-d*.08,p+d*.41,p+d*.85,p+d*1.05],[.014,.022,.018,.009],12)
            p+=d
        palp.commit(root,'Palp-'+tag,m['joint'])
    crumb=Surface()
    center=Vector((.744,0,-.120))
    def section(a):
        row=[]
        for i in range(32):
            b=TAU*i/32
            f=1+math.cos(a)*(.067*math.sin(4*b+3*a)+.058*math.cos(5*b-a)+.042*math.cos(7*a-3*b))
            row.append(center+Vector((.126*f*math.sin(a),.135*f*math.cos(a)*math.cos(b),
                                     .115*f*math.cos(a)*math.sin(b))))
        return row
    crumb.loft(section(a*1.48/12) for a in range(-12,13))
    crumb.commit(root,'Amber',m['amber'],center)


def build(root,m):
    rng=random.Random(11047)
    hull=capsule(root,m,rng)
    for side,tag in ((1,'L'),(-1,'R')):
        eye(root,m,side,tag)
        antenna(root,m,side,tag,rng)
    mouth(root,m,rng,hull)

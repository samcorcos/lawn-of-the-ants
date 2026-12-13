"""Original tactical food models. All lengths in yard design units."""
import bpy
from math import sin,cos,tau,pi
from random import Random
from mathutils import Vector

def _mat(name,rgb,rough=.4,metal=0,coat=0,mottle=None,scale=8,bump=.04,film=0,alpha=1):
    m=bpy.data.materials.new("MAT-yard-food-"+name)
    m.use_nodes=True
    m.diffuse_color=(*rgb,alpha)
    tree=m.node_tree
    p=tree.nodes.get('Principled BSDF')
    for key,value in [('Base Color',(*rgb,1)),('Roughness',rough),('Metallic',metal),
        ('Coat Weight',coat),('Coat Roughness',.19),('Thin Film Thickness',film),('Alpha',alpha)]:
        p.inputs[key].default_value=value
    if mottle:
        n=tree.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value=scale
        n.inputs['Detail'].default_value=4
        n.inputs['Roughness'].default_value=.67
        ramp=tree.nodes.new('ShaderNodeValToRGB')
        for stop,col,v in zip(ramp.color_ramp.elements,[rgb,mottle],[.24,.77]):
            stop.color=(*col,1)
            stop.position=v
        tree.links.new(n.outputs[0],ramp.inputs[0])
        tree.links.new(ramp.outputs[0],p.inputs['Base Color'])
        b=tree.nodes.new('ShaderNodeBump')
        b.inputs['Strength'].default_value=.46
        b.inputs['Distance'].default_value=bump
        tree.links.new(n.outputs[0],b.inputs['Height'])
        tree.links.new(b.outputs[0],p.inputs['Normal'])
    return m

def _object(name,data,mat=None):
    o=bpy.data.objects.new('GEO-food-'+name,data)
    bpy.context.collection.objects.link(o)
    if mat: data.materials.append(mat)
    return o

def _mesh(name,verts,faces,mat):
    mesh=bpy.data.meshes.new('geo-'+name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    for p in mesh.polygons: p.use_smooth=True
    return _object(name,mesh,mat)

def _egg(name,pos,r,mat,angle=0,fine=False):
    m,n=(28,18) if fine else (14,9)
    vs=[(0,0,-1)]
    fs=[]
    for j in range(1,n):
        b=pi*(j/n-.5)
        for i in range(m):
            a=tau*i/m
            vs.append((cos(b)*cos(a),cos(b)*sin(a),sin(b)))
    vs.append((0,0,1))
    for i in range(m):
        a=i+1;b=(i+1)%m+1
        fs.append((0,b,a))
        for j in range(n-2):
            fs.append((a,b,b+m,a+m))
            a+=m;b+=m
        fs.append((a,b,len(vs)-1))
    o=_mesh(name,vs,fs,mat)
    o.location=pos
    o.scale=r
    o.rotation_euler.z=angle
    return o

def _wire(name,pts,w,mat,taper=.22):
    d=bpy.data.curves.new('wire-'+name,'CURVE')
    d.dimensions='3D'
    d.bevel_depth=w; d.bevel_resolution=1; d.resolution_u=2
    d.use_fill_caps=True
    s=d.splines.new('POLY')
    s.points.add(len(pts)-1)
    for i,(p,v) in enumerate(zip(s.points,pts)):
        p.co=(*v,1)
        p.radius=1+(taper-1)*i/(len(pts)-1)
    return _object(name,d,mat)

def _place(x,y,z,a):
    return lambda u,v,h:(x+u*cos(a)-v*sin(a),y+u*sin(a)+v*cos(a),z+h)

def _plum(rng):
    violet=_mat('damskin',(.022,.003,.045),.36,0,.3,(.20,.009,.072),6,.11)
    wine=_mat('plum-rim',(.25,.002,.016),.26,0,.5,(.78,.025,.052),16,.27)
    peach=_mat('pulp',(.85,.115,.023),.25,0,.48,(1,.54,.064),18,.68)
    core=_mat('fibres',(.9,.24,.025),.34,0,.29,(1,.72,.18),20,.55)
    pit=_mat('plumstone',(.063,.009,.002),.44,0,.25,(.57,.19,.035),13,.59)
    sugar=_mat('nectar',(1,.36,.018),.13,0,.65)
    p=_place(600,155,0,-.29)
    # Radii, elevations, and the material on the band leading into each ring.
    bands=[(.01,-.8,violet),(.39,.2,violet),(.72,4,violet),(.98,16,violet),
           (1,23,violet),(.98,25,wine),(.91,25.3,wine),(.84,25.7,peach),
           (.70,25.8,peach),(.52,25.4,peach),(.37,24.6,core),(.30,21.3,core),(.01,18,pit)]
    n=96; v=[]; f=[]
    for j,(r,h,mat) in enumerate(bands):
        for i in range(n):
            a=tau*i/n
            b=r*(1+.053*sin(3*a+.9)+.028*cos(5*a)+.019*cos(9*a))
            x=42*b*cos(a)
            y=33*b*sin(a)+6*h/25
            jitter=0 if j<4 else .51*sin(23*a+.35*j)+rng.uniform(-.27,.27)
            v.append(p(x,y,h+min(1,h/25)*.22*y+jitter))
            if j:
                u=(j-1)*n+i; q=(j-1)*n+(i+1)%n
                f.append((u,q,q+n,u+n))
    plum=_mesh('plum',v,f,violet)
    for j,(_,_,mat) in enumerate(bands[1:]):
        plum.data.materials.append(mat)
        for i in range(n): plum.data.polygons[n*j+i].material_index=j+1
    _egg('stone',p(-1,6,24.5),(14.2,8.5,6.6),pit,-.28,True)
    for i in range(42):
        a=rng.random()*tau
        r=rng.uniform(.48,.82)
        _egg('pulp-facet',p(42*r*cos(a),33*r*sin(a)+6,27.1+7*r*sin(a)),
             (rng.uniform(.55,2.1),.42,.32),core,a-.29)
    for x,y,r in [(-29,-28,4.1),(-35,-28,1.6),(-38,-23,1.4),(29,19,2.75),(33,21,1.65)]:
        _egg('juice-bead',p(x,y,.3*r),(1.26*r,r,.57*r),sugar,-.2)
    _wire('plum-stem',[p(-36,5,22),p(-43,6,20),p(-49,4,18),p(-54,1,15)],1.4,pit,.6)

def _fly(rng):
    black=_mat('bluebottle-legs',(.011,.006,.009),.45)
    blue=_mat('bluebottle',(.001,.037,.033),.27,.67,.35,(.035,.54,.54),5,.16,360)
    chest=_mat('bluebottle-chest',(.01,.016,.028),.38,.38,.28,(.073,.23,.18),9,.082)
    red=_mat('compound-eye',(.09,.003,.002),.28,.06,.36,(.68,.054,.014),18,.08)
    film=_mat('opal-membrane',(.71,.83,.89),.28,.23,.5,film=290,alpha=.38)
    vein=_mat('wing-vein',(.15,.106,.073),.42)
    a=-.73;p=_place(170,534,0,a)
    _egg('fly-abdomen',p(-13,0,7.4),(14.8,9.1,7.7),blue,a,True)
    _egg('fly-thorax',p(4,0,8.6),(11.5,10.8,9.2),chest,a,True)
    _egg('fly-head',p(16.8,0,7.3),(6.9,8.3,7.6),black,a,True)
    for v in [-4,0,4]:
        _wire('scutum',[p(x,v,8.5+9.3*max(.01,1-(v/10.8)**2-((x-4)/11.5)**2)**.5)
                        for x in range(-5,13)],.52,black,.6)
    for side in [-1,1]:
        _egg('fly-eye',p(18,side*5,9.1),(6.1,5,6),red,a+.14*side,True)
        _wire('arista',[p(21,side*1.7,9),p(24,side*1.9,11),p(27,side*4,11)],.65,black)
        for root,tip in [(10,20),(3,4),(-3,-15)]:
            elbow=side*rng.uniform(13,18)
            _wire('folded-tarsus',[p(root,0,7),p(tip,elbow,6),p(tip+rng.uniform(-8,6),elbow*1.45,2),
                 p(tip-5,elbow*1.5,.74),p(tip-9,elbow*1.32,.39)],1,black)
        # Each wing has a slightly different axial fold and fine, branching venation.
        wa=side*(.75 if side>0 else .48)
        def wing(u,v):
            return p(3-u*cos(wa)+v*sin(wa),side*6+u*sin(wa)+v*cos(wa),
                   14-u*.28+v*.09*side)
        edge=[(0,0),(5,-3),(18,-6),(31,-6.7),(38,-4),(41,-1),(40,2),(36,5),
              (29,6.5),(13,5),(6,3.6)]
        vv=[wing(*v) for v in edge]
        _mesh('fly-wing',vv,[tuple(range(len(vv)))],film)
        _wire('wing-edge',vv+vv[:1],.31,vein,.55)
        for line in [[(1,0),(19,-1),(30,-2.1),(38,-4)],[(5,0),(20,2),(36,5)],
                     [(19,-1),(20,2)],[(11,-.6),(22,-5.8)],[(29,-2),(31,4.4)],
                     [(7,.5),(18,5.1)]]:
            _wire('wing-rib',[wing(*v) for v in line],.21,vein,.61)
        for i in range(17):
            u=rng.uniform(-23,14)
            w=(1-((u+13)/15)**2)**.5*9 if u<-4 else 10
            _wire('seta',[p(u,side*w*.82,9),p(u-2,side*(w+2),11)],.195,black,.01)

def _larva(rng):
    chart=_mat('lime',(.069,.18,.009),.38,0,.18,(.44,.71,.058),6,.08)
    line=_mat('larval-stripe',(.85,.81,.15),.38)
    olive=_mat('olive',(.029,.072,.003),.42)
    spot=_mat('spiracle',(.028,.012,.002),.23,0,.19)
    head=_mat('amber-head',(.105,.016,.002),.32,0,.36,(.56,.155,.009),5,.06)
    def point(i):
        q=-1.14+i*.19
        return 1030+35*sin(q),260+35*cos(q)-25,-q
    for i in range(12):
        x,y,a=point(i)
        p=_place(x,y,0,a)
        w=8.7-2.1*(abs(5.7-i)/6)**2
        _egg('fold',p(-2,0,w-.3),(4.3,w*.915,w*.929),olive,a)
        _egg('larval-segment',p(0,0,w-.35),(5.7,w,w),chart,a,True)
        for side in [-1,1]:
            _egg('larval-stripe',p(0,side*w*.56,w*1.71),(4.65,1.12,1.27),line,a)
            _egg('spiracle',p(0,side*w*.81,w*1.50),(1.08,.84,.89),spot,a)
            if i in (0,3,4,5,6,9,10,11):
                _egg('proleg',p(1,side*w*.86,2.1),(1.82,2.69,2.26),olive,a)
            for d in [-1,1]:
                _wire('larval-hair',[p(1.7*d,side*w*.87,w),p(3*d,side*(w+rng.uniform(2,4)),w*1.3)],
                        .17,olive,.05)
    x,y,a=point(12);p=_place(x,y,0,a)
    _egg('larval-head',p(0,0,6.5),(6.9,7.3,6.6),head,a,True)
    for side in [-1,1]:
        _egg('larval-eye',p(2.2,side*5.3,9.5),(1.17,1.45,.93),spot,a)
        _wire('feeler',[p(4,side*2,7),p(6,side*3,7),p(8.2,side*5.2,8),p(10,side*5.7,9)],.65,spot)
        _egg('larval-mandible',p(6,side*1.55,5.3),(2.4,1.65,2.3),spot,a)

def build():
    rng=Random(80318)
    _plum(rng)
    _fly(rng)
    _larva(rng)

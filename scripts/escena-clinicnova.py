"""Blender 5.3 · blender -b -t 6 -P scripts/escena-clinicnova.py -- ruta-de-salida [preview|giro]
Cada capa se exporta en WebP transparente. El archivo editable queda en la ruta de salida.
"""
import bpy as b, math, sys, os
from math import sin, cos, pi, radians
from mathutils import Vector
args = sys.argv[sys.argv.index('--')+1:]
out = os.path.abspath(args[0])
os.makedirs(out, exist_ok=True)
preview = "preview" in args
b.ops.wm.read_factory_settings(use_empty=True)
sc = b.context.scene
sc.render.engine='CYCLES'
sc.cycles.samples=6 if preview else 28
sc.cycles.use_denoising=True
sc.cycles.max_bounces=5
sc.render.film_transparent=True
sc.render.image_settings.file_format='WEBP'
sc.render.image_settings.color_mode='RGBA'
sc.render.image_settings.quality=93
sc.view_settings.view_transform='AgX'
sc.view_settings.look='AgX - Medium High Contrast'
sc.world=b.data.worlds.new("Estudio azul")
sc.world.use_nodes=True
world=sc.world.node_tree.nodes.get('Background')
world.inputs[0].default_value=(.56,.71,1,1)
world.inputs[1].default_value=.56
def material(name,color,rough=.27,metal=0,coat=.3):
    m=b.data.materials.new(name)
    m.use_nodes=True
    p=m.node_tree.nodes.get("Principled BSDF")
    p.inputs['Base Color'].default_value=(*color,1)
    p.inputs['Roughness'].default_value=rough
    p.inputs['Metallic'].default_value=metal
    p.inputs['Coat Weight'].default_value=coat
    p.inputs['Coat Roughness'].default_value=.16
    return m
milk=material('Porcelana',(.91,.97,1),.26)
pearl=material('Nieve',(.99,1,1),.19)
tile=material('Hielo',(.33,.56,.94),.29,.10,.14)
blue=material('Azul eléctrico',(.002,.051,.82),.25,.25,.13)
edge=material('Ultramar',(.006,.037,.39),.25,.25)
aqua=material('Celeste',(.005,.29,1),.25,.21)
silver=material('Aluminio',(.72,.83,1),.19,.94)
ink=material('Tinta',(.009,.027,.12),.23,.1)
mint=material('Menta',(.002,.55,.21),.22,.19)
roots=[]
def group(name,ang):
    global parent
    parent=b.data.objects.new(name,None)
    sc.collection.objects.link(parent)
    parent.rotation_euler=tuple(map(radians,ang))
    roots.append(parent)
    return parent
def finish(ob,m,bevel=0):
    ob.parent=parent
    ob.data.materials.append(m)
    for p in ob.data.polygons: p.use_smooth=True
    if bevel:
        q=ob.modifiers.new('Borde pulido','BEVEL')
        q.width=bevel
        q.segments=7
        q.harden_normals=True
        q=ob.modifiers.new('Normales','WEIGHTED_NORMAL')
        q.keep_sharp=True
    return ob
def shape(name,pts,z,d,bev,m):
    n=len(pts)
    mesh=b.data.meshes.new(name)
    mesh.from_pydata([(x,y,z+h) for h in [-d/2,d/2] for x,y in pts],[],
        [tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)])
    ob=b.data.objects.new(name,mesh)
    sc.collection.objects.link(ob)
    return finish(ob,m,bev)
def slab(name,x,y,z,w,h,d,r,bev,m,top=None):
    pts=[]
    for i,(a,k) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]):
        radius=top if top and k==1 else r
        for j in range(13):
            t=(i+j/12)*pi/2
            pts.append((x+a*(w/2-radius)+radius*cos(t),y+k*(h/2-radius)+radius*sin(t)))
    return shape(name,pts,z,d,bev,m)
def disk(x,y,z,r,d,m,bevel):
    b.ops.mesh.primitive_cylinder_add(vertices=128,radius=r,depth=d,location=(x,y,z))
    return finish(b.context.object,m,bevel)
def ring(x,y,z,r,t,m,axis=(0,0,0)):
    b.ops.mesh.primitive_torus_add(major_radius=r,minor_radius=t,major_segments=100,minor_segments=28,location=(x,y,z),rotation=axis)
    return finish(b.context.object,m)
def dot(x,y,z,r,m):
    b.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=32,radius=r,location=(x,y,z))
    return finish(b.context.object,m)
def stroke(coords,width,m):
    curve=b.data.curves.new('Trazo','CURVE')
    curve.dimensions='3D'
    curve.bevel_depth=width
    curve.bevel_resolution=6
    spline=curve.splines.new('POLY')
    spline.points.add(len(coords)-1)
    for p,c in zip(spline.points,coords):
        p.co=(*c,1)
        dot(*c,width,m)
    ob=b.data.objects.new('Trazo',curve)
    sc.collection.objects.link(ob)
    ob.parent=parent
    curve.materials.append(m)
cal=group('agenda',(-14,-24,-10))
slab('Lomo',0,0,-.17,4.02,3.8,.47,.49,.15,blue)
slab('Hojas',0,-.035,.035,3.98,3.75,.39,.47,.145,milk)
slab('Portada',0,1.35,.04,4.04,1.13,.53,.15,.13,blue,.48)
for x in [-1.10,1.10]:
    disk(x,1.53,.309,.205,.048,edge,.022)
    ring(x,1.53,.34,.166,.024,silver)
    ring(x,1.915,.006,.498,.116,silver,(0,pi/2,0))
for i in range(4):
    for j in range(3):
        x,y=(i-1.5)*.84,.23-j*.755
        on=(i,j)==(2,1)
        slab('Cita',x,y,.345 if on else .274,.686 if on else .61,.655 if on else .548,.225 if on else .122,.16,.075 if on else .053,blue if on else tile)
        if on: stroke([(x-.18,y,.47),(x-.046,y-.128,.47),(x+.19,y+.144,.47)],.054,pearl)
clock=group('reloj',(-12,23,12))
disk(0,0,-.08,1,.48,blue,.155)
disk(0,0,.135,.881,.128,pearl,.052)
ring(0,0,.17,.887,.045,aqua)
ring(0,0,.182,.841,.012,silver)
for i in range(12):
    a=2*pi*i/12
    dot(.724*sin(a),.724*cos(a),.198,.043 if i%3==0 else .023,blue if i%3==0 else ink)
stroke([(0,0,.242),(-.35,.245,.242)],.055,ink)
stroke([(0,0,.288),(.463,.34,.288)],.042,blue)
disk(0,0,.329,.101,.078,silver,.03)
disk(0,0,.372,.057,.024,ink,.01)
chat=group('mensaje',(12,-22,13))
slab('Bocadillo',0,.085,0,2.1,1.65,.685,.696,.296,mint)
shape('Cola',[(-.754,-.978),(-.605,-.48),(.18,-.53),(-.28,-.828)],-.01,.39,.113,mint)
for x in [-.48,0,.48]: dot(x,.095,.338,.156,pearl)
cross=group('cruz',(-18,-28,23))
shape('Salud',[(.31,1),(-.31,1),(-.31,.31),(-1,.31),(-1,-.31),(-.31,-.31),(-.31,-1),(.31,-1),(.31,-.31),(1,-.31),(1,.31),(.31,.31)],0,.59,.133,aqua)
b.ops.object.camera_add(location=(0,0,12))
cam=b.context.object
sc.camera=cam
cam.data.type='ORTHO'
def light(x,y,z,power,size,h,c):
    b.ops.object.light_add(type='AREA',location=(x,y,z))
    ob=b.context.object
    ob.rotation_euler=(Vector((0,0,0))-ob.location).to_track_quat('-Z','Y').to_euler()
    ob.data.shape='RECTANGLE'
    ob.data.energy=power
    ob.data.size=size
    ob.data.size_y=h
    ob.data.color=c
light(-2,6,4,595,4,2.4,(1,.98,.95))
light(5,2,2,415,2,6,(.7,.85,1))
light(1,4,-3,780,4,3,(.77,.91,1))
light(-2,-4,1,135,4,2,(.44,.68,1))
def render(obj,name,w,dim):
    for root in roots:
        for ob in root.children: ob.hide_render=root!=obj
    cam.data.ortho_scale=w
    sc.render.resolution_x=sc.render.resolution_y=480 if preview else dim
    sc.render.filepath=os.path.join(out,name+'.webp')
    b.ops.render.render(write_still=True)
if "giro" in args:
    sc.cycles.samples=10
    sc.render.image_settings.quality=81
    for i in range(1,33):
        t=i/32
        cal.rotation_euler=tuple(map(radians,(-14+14*t,-24+51*t,-10+22*t)))
        render(cal,'giro-%02d'%i,5.75,640)
else:
    for root,scale,dim in zip(roots,[5.75,2.24,2.53,2.5],[1200,512,512,256]):
        render(root,root.name,scale,dim)
    for root,(x,y,z),s in zip(roots,[(0,0,0),(-1.85,-1.23,1.6),(1.72,1.25,1.6),(-2.2,1.73,1)],[1,.77,.71,.26]):
        root.location=(x,y,z)
        root.scale=(s,s,s)
        for ob in root.children: ob.hide_render=False
    cam.data.ortho_scale=6.9
    sc.render.resolution_x=sc.render.resolution_y=1440
    b.ops.wm.save_as_mainfile(filepath=os.path.join(out,'ClinicNova.blend'))

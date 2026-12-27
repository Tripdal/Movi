"""Blender side: meshes, materials, baking, preview pictures and export."""
import math
import os
from pathlib import Path

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / '.cache' / 'art'
SOURCE = ROOT / 'art' / 'source'
OUT = ROOT / '.cache' / 'art' / 'export'
for folder in (CACHE, OUT):
    folder.mkdir(parents=True, exist_ok=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def linear(colour):
    """'#rrggbb' to linear light."""
    c = np.array([int(colour[i : i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def material(name, colour='#ffffff', roughness=0.8, metal=0.0, image=None, normal=None, normal_strength=1.0, rough_image=None,
             glow=None, glow_strength=1.0, vertex_colours=True, alpha=False, double=False, sheen=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = not double
    nodes, links = m.node_tree.nodes, m.node_tree.links
    b = nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = roughness
    b.inputs['Metallic'].default_value = metal
    b.inputs['Sheen Weight'].default_value = sheen
    base = (*linear(colour), 1)
    out = None

    def picture(path, data=False):
        n = nodes.new('ShaderNodeTexImage')
        n.image = path if isinstance(path, bpy.types.Image) else bpy.data.images.load(str(path), check_existing=True)
        if data:
            n.image.colorspace_settings.name = 'Non-Color'
        return n

    if image is not None:
        tex = picture(image)
        out = tex.outputs['Color']
        if alpha:
            links.new(tex.outputs['Alpha'], b.inputs['Alpha'])
    if vertex_colours:
        v = nodes.new('ShaderNodeVertexColor')
        v.layer_name = 'Color'
        if out is None:
            out = v.outputs['Color']
        else:
            out = _multiply(nodes, links, out, v.outputs['Color'])
    if colour.lower() != '#ffffff':
        if out is None:
            b.inputs['Base Color'].default_value = base
        else:
            out = _multiply(nodes, links, out, None, base)
    if out is not None:
        links.new(out, b.inputs['Base Color'])
    if normal is not None:
        n = nodes.new('ShaderNodeNormalMap')
        n.inputs['Strength'].default_value = normal_strength
        links.new(picture(normal, True).outputs['Color'], n.inputs['Color'])
        links.new(n.outputs['Normal'], b.inputs['Normal'])
    if rough_image is not None:
        split = nodes.new('ShaderNodeSeparateColor')
        links.new(picture(rough_image, True).outputs['Color'], split.inputs['Color'])
        links.new(split.outputs['Green'], b.inputs['Roughness'])
    if glow is not None:
        b.inputs['Emission Color'].default_value = (*linear(glow), 1)
        b.inputs['Emission Strength'].default_value = glow_strength
    return m


def _multiply(nodes, links, a, b, constant=None):
    mix = nodes.new('ShaderNodeMix')
    mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1
    links.new(a, mix.inputs[6])
    if b is not None:
        links.new(b, mix.inputs[7])
    else:
        mix.inputs[7].default_value = constant
    return mix.outputs[2]


def add_mesh(name, v, f, mat, normals=None, colours=None, uv=None):
    """`colours` and `uv` are per vertex, colours in linear light."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, p)) for p in v], [], [tuple(map(int, t)) for t in f])
    me.validate()
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    me.materials.append(mat)
    set_colours(o, np.ones((len(v), 3)) if colours is None else colours)
    if uv is not None:
        layer = me.uv_layers.new(name='UVMap')
        loops = np.empty(len(me.loops), int)
        me.loops.foreach_get('vertex_index', loops)
        layer.data.foreach_set('uv', np.asarray(uv, np.float32)[loops].ravel())
    me.shade_smooth()
    if normals is not None:
        me.normals_split_custom_set_from_vertices([tuple(map(float, n)) for n in normals])
    return o


def facing(v, f, outwards):
    """Turns triangles so that they look along `outwards`, one direction for all or one per vertex."""
    v, f = np.asarray(v), np.asarray(f)
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    wanted = np.broadcast_to(outwards, v.shape)[f[:, 0]]
    wrong = (n * wanted).sum(1) < 0
    f[wrong] = f[wrong][:, ::-1]
    return f


def positions(o):
    v = np.empty(len(o.data.vertices) * 3, np.float32)
    o.data.vertices.foreach_get('co', v)
    return v.reshape(-1, 3)


def set_colours(o, rgb):
    me = o.data
    layer = me.color_attributes.get('Color') or me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    rgba = np.ones((len(me.vertices), 4), np.float32)
    rgba[:, :3] = rgb
    layer.data.foreach_set('color', rgba.ravel())
    me.color_attributes.active_color = layer
    me.color_attributes.render_color_index = me.color_attributes.active_color_index


def get_colours(o, name='Color'):
    layer = o.data.color_attributes[name]
    rgba = np.empty(len(o.data.vertices) * 4, np.float32)
    layer.data.foreach_get('color', rgba)
    return rgba.reshape(-1, 4)[:, :3]


def sculpted(name, field, mat, triangles, colour=None, uv=None):
    """Turns a sculpt Field into a mesh with about `triangles` triangles. `colour` and `uv` are functions of the points."""
    v, f, _ = field.mesh()
    me = bpy.data.meshes.new('tmp')
    me.from_pydata([tuple(map(float, p)) for p in v], [], [tuple(map(int, t)) for t in f])
    o = bpy.data.objects.new('tmp', me)
    bpy.context.scene.collection.objects.link(o)
    if len(f) > triangles:
        d = o.modifiers.new('d', 'DECIMATE')
        d.ratio = triangles / len(f)
        apply(o)
    v = positions(o)
    f = np.array([p.vertices[:] for p in o.data.polygons])
    bpy.data.objects.remove(o, do_unlink=True)
    # Back onto the exact surface, with exact normals. This is what makes few triangles look smooth.
    n = field.normals(v)
    for _ in range(2):
        v = v - n * np.clip(field.sample(v), -field.step * 2, field.step * 2)[:, None]
    n = field.normals(v, 1.5)
    return add_mesh(name, v, f, mat, n, None if colour is None else colour(v), None if uv is None else uv(v))


def apply(o):
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    for m in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def join(objects, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    return o


def setup_cycles(samples=32, width=900, height=900):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.render.resolution_x, s.render.resolution_y = width, height
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'AgX - Medium High Contrast'
    return s


def bake_ao(objects, strength=0.75, distance=0.25, tint='#5a4a8a', samples=48, floor=None):
    """Soft contact shadows, painted into the vertex colours and tinted, because our shadows are never black."""
    s = setup_cycles(samples)
    if s.world is None:
        s.world = bpy.data.worlds.new('World')
    s.world.light_settings.distance = distance
    extra = None
    if floor is not None:
        bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, floor))
        extra = bpy.context.object
    s.render.bake.target = 'VERTEX_COLORS'
    dark = linear(tint) / linear(tint).max()
    for o in objects:
        colours = get_colours(o)
        ao = o.data.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT')
        o.data.color_attributes.active_color = ao
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.bake(type='AO')
        value = get_colours(o, 'AO')[:, :1]
        o.data.color_attributes.remove(o.data.color_attributes['AO'])
        shade = 1 - strength * (1 - np.clip(value, 0, 1))
        set_colours(o, colours * (shade + (1 - shade) * dark * 0.35))
    if extra:
        bpy.data.objects.remove(extra, do_unlink=True)


def light(hdri=None, strength=0.7, sun=(50, 0, 35), power=3.2, colour='#fff0d0'):
    s = bpy.context.scene
    s.world = s.world or bpy.data.worlds.new('World')
    s.world.use_nodes = True
    nodes, links = s.world.node_tree.nodes, s.world.node_tree.links
    back = nodes['Background']
    back.inputs['Strength'].default_value = strength
    if hdri:
        tex = nodes.new('ShaderNodeTexEnvironment')
        tex.image = bpy.data.images.load(str(hdri))
        links.new(tex.outputs['Color'], back.inputs['Color'])
    else:
        back.inputs['Color'].default_value = (*linear('#b9d4f0'), 1)
    data = bpy.data.lights.new('Sun', 'SUN')
    data.energy, data.angle, data.color = power, 0.09, linear(colour)
    o = bpy.data.objects.new('Sun', data)
    o.rotation_euler = [math.radians(a) for a in sun]
    s.collection.objects.link(o)


def shoot(name, target, distance, angles, width=700, height=900, lens=70, samples=40, ground='#a9b77a'):
    """Renders the scene from several angles (degrees around, degrees up) and puts the pictures side by side."""
    from PIL import Image

    s = setup_cycles(samples, width, height)
    if ground:
        bpy.ops.mesh.primitive_plane_add(size=60)
        plane = bpy.context.object
        plane.data.materials.append(material('ground', ground, 1, vertex_colours=False))
    camera = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera'))
    camera.data.lens = lens
    s.collection.objects.link(camera)
    s.camera = camera
    files = []
    for i, (around, up) in enumerate(angles):
        a, u = math.radians(around), math.radians(up)
        t = np.array(target)
        p = t + distance * np.array([math.sin(a) * math.cos(u), -math.cos(a) * math.cos(u), math.sin(u)])
        camera.location = p
        from mathutils import Vector

        camera.rotation_euler = Vector(t - p).to_track_quat('-Z', 'Y').to_euler()
        s.render.filepath = str(CACHE / f'_{name}_{i}.png')
        bpy.ops.render.render(write_still=True)
        files.append(s.render.filepath)
    sheet = Image.new('RGB', (width * len(files), height))
    for i, f in enumerate(files):
        sheet.paste(Image.open(f).convert('RGB'), (i * width, 0))
        os.remove(f)
    sheet.save(CACHE / f'{name}.png')
    bpy.data.objects.remove(camera, do_unlink=True)
    if ground:
        bpy.data.objects.remove(plane, do_unlink=True)


def export(name, objects, animations=False):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    path = OUT / f'{name}.glb'
    bpy.ops.export_scene.gltf(
        filepath=str(path), use_selection=True, export_apply=False, export_animations=animations,
        export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_morph=True, export_morph_normal=False,
        export_yup=True, export_image_format='AUTO')
    print(f'{name}.glb {path.stat().st_size // 1024} KB')
    return path

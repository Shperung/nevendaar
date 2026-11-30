"""Renders a rigged 3D unit into 8-direction sprite frames {unit}_{clip}_{dir}_{frame}.png.

Run headless:
  blender -b -P tools/render_sprites.py -- --unit skeleton --out art/sprites/skeleton3d \
    --clip idle=art/rigged/skeleton/idle.fbx:1 \
    --clip walk=art/rigged/skeleton/walk.fbx:12 \
    --clip attack=art/rigged/skeleton/attack.fbx:12

Each --clip is name=file[:frames]; the file (.fbx / .glb / .gltf / .blend) holds the mesh, the armature
and one animation (a Mixamo "With Skin" download). Loop clips (idle, walk) sample the action without
its last frame (it equals the first); one-shot clips include both ends. Root motion (horizontal travel
of the root bone) is removed, so clips downloaded without "In Place" work too. Meshes without a material
get the --texture concept projected from the front, or a flat --color.

Directions are screen facings, 0 = N (away from the camera), clockwise (AGENTS.md §4). The model is
expected to face -Y in Blender (Mixamo FBX and glTF imports do); --yaw corrects other models.
Scale and framing come from the first clip's first frame and are reused by every clip, so all clips
share one pixel scale and ground point. Then: node tools/trimFrames.ts, node tools/pack_atlas.ts.
"""

import argparse
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

LOOP_CLIPS = {"idle", "walk"}


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser(prog="render_sprites.py")
    p.add_argument("--unit", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--clip", action="append", required=True, help="name=file[:frames]")
    p.add_argument("--size", type=int, default=256, help="square frame size, px")
    p.add_argument("--elev", type=float, default=30.0, help="camera elevation, degrees")
    p.add_argument("--yaw", type=float, default=0.0, help="extra model rotation, degrees")
    p.add_argument("--room", type=float, default=1.6, help="frame height / model height")
    p.add_argument(
        "--color", default="8c7852", help="hex color for meshes without a material (untextured models)"
    )
    p.add_argument(
        "--texture", help="front concept image to project onto meshes without a material (overrides --color)"
    )
    args = p.parse_args(argv)
    clips = []
    for spec in args.clip:
        name, rest = spec.split("=", 1)
        head, sep, tail = rest.rpartition(":")
        if sep and tail.isdigit():
            clips.append((name, head, int(tail)))
        else:
            clips.append((name, rest, 1))
    args.clips = clips
    return args


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ext = os.path.splitext(path)[1].lower()
    if ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=path)
    elif ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == ".blend":
        bpy.ops.wm.open_mainfile(filepath=path)
    else:
        raise SystemExit(f"{path}: unsupported model format")


def action_range():
    """Frame range of the first animated armature, or None for a static model."""
    for obj in bpy.context.scene.objects:
        if obj.type == "ARMATURE" and obj.animation_data and obj.animation_data.action:
            start, end = obj.animation_data.action.frame_range
            return float(start), float(end)
    return None


def concept_image(path):
    """Loads the front concept and returns it with the figure's pixel box (x0, y0, x1, y1).

    The background (the corner color) is replaced by the nearest figure colors, so texels that the
    projection drops between thin parts (ribs, fingers) don't come out background-gray.
    """
    img = bpy.data.images.load(os.path.abspath(path))
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
    rgb = px[..., :3]
    mask = np.abs(rgb - rgb[0, 0]).max(axis=2) > 0.08
    ys, xs = np.nonzero(mask)
    box = (xs.min(), ys.min(), xs.max(), ys.max())
    mean = rgb[mask].mean(axis=0)
    for _ in range(16):
        acc = np.zeros_like(rgb)
        cnt = np.zeros(mask.shape, dtype=np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            acc += np.roll(rgb * mask[..., None], (dy, dx), axis=(0, 1))
            cnt += np.roll(mask, (dy, dx), axis=(0, 1))
        grow = ~mask & (cnt > 0)
        rgb[grow] = acc[grow] / cnt[grow, None]
        mask |= grow
    rgb[~mask] = mean
    img.pixels.foreach_set(px.ravel())
    img.update()
    return img, box


def paint_bare(hex_color, texture):
    """Gives meshes without any material one, so untextured models don't render white.

    With `texture` (the front concept the model was generated from) it is projected onto the rest pose
    straight from the front: the mesh's X/Z box maps onto the figure's box in the image, so every
    vertex takes the color of its spot on the concept (the back mirrors the front). Otherwise the
    material is a flat `hex_color`.
    """
    bare = [
        o for o in bpy.context.scene.objects
        if o.type == "MESH" and not any(s.material for s in o.material_slots)
    ]
    if not bare:
        return
    mat = bpy.data.materials.new("Bare")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.8
    if not texture:
        rgb = [int(hex_color[i : i + 2], 16) / 255 for i in (0, 2, 4)]
        # Hex is sRGB; the shader input is linear.
        bsdf.inputs["Base Color"].default_value = (*[c**2.2 for c in rgb], 1)
    else:
        img, (x0, y0, x1, y1) = concept_image(texture)
        tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = img
        mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        rest = {o: [o.matrix_world @ v.co for v in o.data.vertices] for o in bare}
        pts = [p for ps in rest.values() for p in ps]
        lo = Vector((min(p.x for p in pts), 0, min(p.z for p in pts)))
        hi = Vector((max(p.x for p in pts), 0, max(p.z for p in pts)))
        w, h = img.size
        for obj, ps in rest.items():
            uv = obj.data.uv_layers.new(name="Concept")
            for loop in obj.data.loops:
                p = ps[loop.vertex_index]
                # Front view from -Y: +X is screen right, +Z is up (image rows also run bottom-up).
                u = x0 + (p.x - lo.x) / (hi.x - lo.x) * (x1 - x0)
                v = y0 + (p.z - lo.z) / (hi.z - lo.z) * (y1 - y0)
                uv.data[loop.index].uv = ((u + 0.5) / w, (v + 0.5) / h)
    for obj in bare:
        obj.data.materials.clear()
        obj.data.materials.append(mat)


def root_bone():
    """Armature and its root bone (Mixamo Hips), whose horizontal travel is the clip's root motion."""
    for obj in bpy.context.scene.objects:
        if obj.type == "ARMATURE":
            roots = [b for b in obj.pose.bones if b.parent is None]
            if roots:
                return obj, roots[0]
    return None


def mesh_bounds():
    """World-space min/max corners of all evaluated meshes at the current frame."""
    deps = bpy.context.evaluated_depsgraph_get()
    lo = Vector((math.inf,) * 3)
    hi = Vector((-math.inf,) * 3)
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        ev = obj.evaluated_get(deps)
        for corner in ev.bound_box:
            w = ev.matrix_world @ Vector(corner)
            lo = Vector(map(min, lo, w))
            hi = Vector(map(max, hi, w))
    if math.isinf(lo.x):
        raise SystemExit("no mesh in the model")
    return lo, hi


def setup_scene(size, elev, height, ground_z):
    scene = bpy.context.scene
    for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            scene.render.engine = engine
            break
        except TypeError:
            continue
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"

    world = bpy.data.worlds.new("Ambient")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.32, 0.30, 0.28, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.6
    scene.world = world

    # Warm key light from the upper left, as in the painted sprites.
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy = 3.5
    sun.data.color = (1.0, 0.93, 0.82)
    sun.rotation_euler = (math.radians(50), 0, math.radians(-40))
    scene.collection.objects.link(sun)

    # Orthographic camera looking along +Y, tilted down by `elev`. A vertical segment of length h
    # shows as h·cos(elev) on screen, so ortho_scale = room · height keeps the same pixel scale for
    # every clip. The ground point (0, 0, ground_z) sits 4% above the bottom edge.
    cam = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = height
    e = math.radians(elev)
    view = Vector((0, math.cos(e), -math.sin(e)))
    up = Vector((0, math.sin(e), math.cos(e)))
    center = Vector((0, 0, ground_z)) + up * (0.46 * height)
    cam.location = center - view * 50
    cam.rotation_euler = (math.radians(90 - elev), 0, 0)
    cam.data.clip_end = 200
    scene.collection.objects.link(cam)
    scene.camera = cam


def pivot_all():
    """Parents every top-level object to an empty at the origin, the turntable for directions."""
    pivot = bpy.data.objects.new("Pivot", None)
    bpy.context.scene.collection.objects.link(pivot)
    for obj in list(bpy.context.scene.objects):
        if obj is pivot or obj.parent is not None or obj.type in ("CAMERA", "LIGHT"):
            continue
        obj.parent = pivot
    return pivot


def main():
    args = parse_args()
    os.makedirs(args.out, exist_ok=True)
    framing = None
    for name, path, frames in args.clips:
        load(os.path.abspath(path))
        rng = action_range()
        scene = bpy.context.scene
        if rng:
            scene.frame_set(int(rng[0]))
        if framing is None:
            lo, hi = mesh_bounds()
            framing = (hi.z - lo.z, lo.z)
            body = args.size * math.cos(math.radians(args.elev)) / args.room
            print(f"[render_sprites] body height ≈ {round(body)} px (bodyH)")
        model_h, ground_z = framing
        paint_bare(args.color, args.texture)
        pivot = pivot_all()
        setup_scene(args.size, args.elev, model_h * args.room, ground_z)
        root = root_bone()
        start = None

        for d in range(8):
            # Default facing -Y is S (dir 4); a facing θ clockwise from N needs a 180° − θ turn.
            pivot.rotation_euler = (0, 0, math.radians(180 - d * 45 + args.yaw))
            for i in range(frames):
                if rng and frames > 1:
                    span = rng[1] - rng[0]
                    t = rng[0] + span * (i / frames if name in LOOP_CLIPS else i / (frames - 1))
                    scene.frame_set(int(t), subframe=t - int(t))
                if root:
                    # Sprites play in place (the game moves the unit), so the root bone's horizontal
                    # travel since the clip start is cancelled by shifting the turntable back,
                    # measured in the turntable's own (unrotated) space.
                    pivot.location = (0, 0, 0)
                    bpy.context.view_layer.update()
                    arm, bone = root
                    local = pivot.matrix_world.inverted() @ (arm.matrix_world @ bone.head)
                    if start is None:
                        start = local.copy()
                    drift = pivot.matrix_world.to_3x3() @ Vector((local.x - start.x, local.y - start.y, 0))
                    pivot.location = -drift
                scene.render.filepath = os.path.join(
                    os.path.abspath(args.out), f"{args.unit}_{name}_{d}_{i:02d}.png"
                )
                bpy.ops.render.render(write_still=True)
        print(f"[render_sprites] {name}: 8 dirs × {frames} frames")


main()

import bpy
import bmesh
import math
import os
import sys
import json
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPEC_PATH = os.path.join(ROOT, "data", "bauhaus_house_spec.json")
OUT_BLEND = os.path.join(ROOT, "projects", "bauhaus_house_master.blend")
RENDER_DIR = os.path.join(ROOT, "renders")
os.makedirs(RENDER_DIR, exist_ok=True)

with open(SPEC_PATH, "r", encoding="utf-8") as f:
    SPEC = json.load(f)

W = SPEC["meta"]["dimensions_m"]["width"]
D = SPEC["meta"]["dimensions_m"]["depth"]
H = SPEC["meta"]["dimensions_m"]["ceiling_height"]

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ONLY_SHOT = None
SAMPLES = 64
RES_W, RES_H = 1280, 800
for i, a in enumerate(argv):
    if a == "--shot" and i + 1 < len(argv):
        ONLY_SHOT = argv[i + 1]
    elif a == "--samples" and i + 1 < len(argv):
        SAMPLES = int(argv[i + 1])
    elif a == "--res" and i + 1 < len(argv):
        RES_W, RES_H = map(int, argv[i + 1].split("x"))


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = SAMPLES
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.018
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.max_bounces = 10
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 6
    scene.cycles.transmission_bounces = 8
    scene.cycles.transparent_max_bounces = 12
    scene.cycles.sample_clamp_indirect = 10.0
    scene.render.resolution_x = RES_W
    scene.render.resolution_y = RES_H
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.25


def get_col(name):
    if name in bpy.data.collections:
        return bpy.data.collections[name]
    c = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(c)
    return c


def link_obj(obj, col_name="Architecture"):
    col = get_col(col_name)
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)
    return obj


MATS = {}


def make_pbr_mat(
    name,
    color=(0.8, 0.8, 0.8, 1.0),
    roughness=0.5,
    metallic=0.0,
    transmission=0.0,
    ior=1.45,
    coat=0.0,
    emission=None,
    emission_strength=0.0,
    bump_scale=0.0,
    bump_strength=0.05,
    tile_dims=None,
    grout_color=(0.35, 0.35, 0.35, 1.0),
    fluted=False,
    anisotropic=0.0,
    alpha=1.0,
):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = transmission
    elif "Transmission" in bsdf.inputs:
        bsdf.inputs["Transmission"].default_value = transmission
    bsdf.inputs["IOR"].default_value = ior
    if "Coat Weight" in bsdf.inputs and coat > 0:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.25
    if "Anisotropic" in bsdf.inputs and anisotropic > 0:
        bsdf.inputs["Anisotropic"].default_value = anisotropic
    if "Alpha" in bsdf.inputs and alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha

    if emission and emission_strength > 0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = emission
            bsdf.inputs["Emission Strength"].default_value = emission_strength
        elif "Emission" in bsdf.inputs:
            bsdf.inputs["Emission"].default_value = emission
            bsdf.inputs["Emission Strength"].default_value = emission_strength

    if tile_dims or bump_scale > 0 or fluted:
        tc = nt.nodes.new("ShaderNodeTexCoord")

    if tile_dims:
        tw, th = tile_dims
        brick = nt.nodes.new("ShaderNodeTexBrick")
        brick.offset = 0.0
        brick.inputs["Color1"].default_value = color
        brick.inputs["Color2"].default_value = (
            max(0, color[0] * 0.965),
            max(0, color[1] * 0.965),
            max(0, color[2] * 0.965),
            1.0,
        )
        brick.inputs["Mortar"].default_value = grout_color
        brick.inputs["Scale"].default_value = 1.0
        brick.inputs["Mortar Size"].default_value = 0.005
        brick.inputs["Mortar Smooth"].default_value = 0.12
        brick.inputs["Brick Width"].default_value = tw
        brick.inputs["Row Height"].default_value = th

        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 5.5
        noise.inputs["Detail"].default_value = 7.0
        noise.inputs["Roughness"].default_value = 0.62

        mix_c = nt.nodes.new("ShaderNodeMix")
        mix_c.data_type = "RGBA"
        mix_c.inputs["Factor"].default_value = 0.09
        nt.links.new(tc.outputs["Object"], brick.inputs["Vector"])
        nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
        nt.links.new(brick.outputs["Color"], mix_c.inputs["A"])
        nt.links.new(noise.outputs["Color"], mix_c.inputs["B"])
        nt.links.new(mix_c.outputs["Result"], bsdf.inputs["Base Color"])

        map_r = nt.nodes.new("ShaderNodeMapRange")
        map_r.inputs["To Min"].default_value = max(0.12, roughness - 0.08)
        map_r.inputs["To Max"].default_value = min(0.92, roughness + 0.08)
        nt.links.new(noise.outputs["Fac"], map_r.inputs["Value"])
        nt.links.new(map_r.outputs["Result"], bsdf.inputs["Roughness"])

        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.045
        bump.inputs["Distance"].default_value = 0.0025
        nt.links.new(brick.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    elif fluted:
        wave = nt.nodes.new("ShaderNodeTexWave")
        wave.wave_type = "BANDS"
        wave.bands_direction = "X"
        wave.inputs["Scale"].default_value = 30.0
        nt.links.new(tc.outputs["Object"], wave.inputs["Vector"])
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.45
        bump.inputs["Distance"].default_value = 0.008
        nt.links.new(wave.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    elif bump_scale > 0:
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = bump_scale
        noise.inputs["Detail"].default_value = 6.0
        nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = bump_strength
        bump.inputs["Distance"].default_value = 0.004
        nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    MATS[name] = m
    return m


def make_arch_glass(name, tint=(0.97, 0.99, 1.0, 1.0), roughness=0.015, transparency_mix=0.93):
    """Crystal-clear architectural Low-E glass: subtle 7% reflection, 100% transparent to sunlight & view."""
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    mix_cam = nt.nodes.new("ShaderNodeMixShader")
    trans = nt.nodes.new("ShaderNodeBsdfTransparent")
    gloss = nt.nodes.new("ShaderNodeBsdfGlossy")
    lp = nt.nodes.new("ShaderNodeLightPath")
    trans.inputs["Color"].default_value = tint
    gloss.inputs["Color"].default_value = (0.95, 0.98, 1.0, 1.0)
    gloss.inputs["Roughness"].default_value = roughness

    mix_subtle = nt.nodes.new("ShaderNodeMixShader")
    mix_subtle.inputs["Fac"].default_value = 1.0 - transparency_mix
    nt.links.new(trans.outputs["BSDF"], mix_subtle.inputs[1])
    nt.links.new(gloss.outputs["BSDF"], mix_subtle.inputs[2])

    nt.links.new(lp.outputs["Is Camera Ray"], mix_cam.inputs["Fac"])
    nt.links.new(trans.outputs["BSDF"], mix_cam.inputs[1])
    nt.links.new(mix_subtle.outputs["Shader"], mix_cam.inputs[2])
    nt.links.new(mix_cam.outputs["Shader"], out.inputs["Surface"])

    MATS[name] = m
    return m


def build_materials():
    make_pbr_mat("tile_light_matte", (0.58, 0.58, 0.57, 1), roughness=0.38, tile_dims=(1.8, 0.9), grout_color=(0.38, 0.38, 0.37, 1))
    make_pbr_mat("tile_dark_matte", (0.11, 0.12, 0.13, 1), roughness=0.46, tile_dims=(1.5, 0.75), grout_color=(0.06, 0.06, 0.07, 1))
    make_pbr_mat("tile_warm_matte", (0.60, 0.58, 0.54, 1), roughness=0.44, tile_dims=(1.8, 0.9), grout_color=(0.42, 0.40, 0.37, 1))

    make_pbr_mat("wall_white", (0.89, 0.89, 0.87, 1), roughness=0.80, bump_scale=42.0, bump_strength=0.012)
    make_pbr_mat("wall_proj", (0.95, 0.95, 0.95, 1), roughness=0.94)
    make_pbr_mat("wall_charcoal", (0.085, 0.088, 0.095, 1), roughness=0.62, bump_scale=36.0, bump_strength=0.018)
    make_pbr_mat("ceiling_white", (0.92, 0.92, 0.91, 1), roughness=0.86)

    make_pbr_mat("metal_black", (0.02, 0.021, 0.024, 1), roughness=0.30, metallic=0.88)
    make_pbr_mat("chrome", (0.93, 0.94, 0.96, 1), roughness=0.05, metallic=1.0)
    make_pbr_mat("brushed_steel", (0.77, 0.79, 0.81, 1), roughness=0.22, metallic=0.96, anisotropic=0.78, bump_scale=180.0, bump_strength=0.015)
    make_pbr_mat("gunmetal", (0.11, 0.12, 0.14, 1), roughness=0.25, metallic=0.92)

    make_arch_glass("glass_clear", (0.96, 0.985, 0.995, 1.0), roughness=0.015)
    make_pbr_mat("glass_frosted", (0.88, 0.90, 0.91, 1), roughness=0.36, transmission=0.86, ior=1.50)
    make_pbr_mat("glass_smoked", (0.26, 0.23, 0.20, 1), roughness=0.04, transmission=0.78, ior=1.52)
    make_pbr_mat("glass_reeded", (0.90, 0.93, 0.95, 1), roughness=0.14, transmission=0.88, ior=1.52, fluted=True)
    make_pbr_mat("mirror", (0.96, 0.97, 0.98, 1), roughness=0.01, metallic=1.0)

    make_pbr_mat("cab_white", (0.87, 0.87, 0.85, 1), roughness=0.34, coat=0.08)
    make_pbr_mat("cab_black", (0.022, 0.023, 0.026, 1), roughness=0.30, coat=0.10)
    make_pbr_mat("cab_gray", (0.26, 0.27, 0.29, 1), roughness=0.40)
    make_pbr_mat("stone_white", (0.90, 0.90, 0.88, 1), roughness=0.20, coat=0.12, bump_scale=18.0, bump_strength=0.01)
    make_pbr_mat("stone_black", (0.03, 0.032, 0.036, 1), roughness=0.20, coat=0.12, bump_scale=16.0, bump_strength=0.014)
    make_pbr_mat("ceramic_white", (0.93, 0.93, 0.93, 1), roughness=0.10, coat=0.20)

    make_pbr_mat("leather_black", (0.022, 0.023, 0.026, 1), roughness=0.38, coat=0.16, bump_scale=75.0, bump_strength=0.028)
    make_pbr_mat("fabric_gray", (0.34, 0.34, 0.36, 1), roughness=0.88, bump_scale=95.0, bump_strength=0.04)
    make_pbr_mat("fabric_light", (0.82, 0.81, 0.79, 1), roughness=0.90, bump_scale=95.0, bump_strength=0.04)
    make_pbr_mat("fabric_sheer", (0.94, 0.94, 0.93, 1), roughness=0.85, transmission=0.35, ior=1.2)
    make_pbr_mat("fabric_dark", (0.11, 0.11, 0.12, 1), roughness=0.88, bump_scale=95.0, bump_strength=0.04)
    make_pbr_mat("rug_dark", (0.10, 0.10, 0.11, 1), roughness=0.95, bump_scale=170.0, bump_strength=0.08)

    # Organic sculptural greenery & exterior skyline materials
    make_pbr_mat("olive_leaf", (0.16, 0.23, 0.14, 1), roughness=0.55, bump_scale=30.0, bump_strength=0.03)
    make_pbr_mat("olive_leaf_silver", (0.24, 0.30, 0.21, 1), roughness=0.58, bump_scale=32.0, bump_strength=0.03)
    make_pbr_mat("wood_bark", (0.14, 0.11, 0.09, 1), roughness=0.85, bump_scale=45.0, bump_strength=0.08)
    make_pbr_mat("hedge_green", (0.09, 0.15, 0.08, 1), roughness=0.72, bump_scale=38.0, bump_strength=0.06)
    make_pbr_mat("skyline_tower_day", (0.32, 0.35, 0.39, 1), roughness=0.25, metallic=0.45)
    make_pbr_mat("skyline_tower_dark", (0.16, 0.18, 0.22, 1), roughness=0.30, metallic=0.55)
    make_pbr_mat("skyline_window_glow", (1.0, 0.88, 0.68, 1), emission=(1.0, 0.86, 0.62, 1), emission_strength=1.8)
    make_pbr_mat("exterior_basalt", (0.14, 0.145, 0.155, 1), roughness=0.55, bump_scale=24.0, bump_strength=0.03)

    make_pbr_mat("bauhaus_red", (0.68, 0.07, 0.06, 1), roughness=0.42)
    make_pbr_mat("bauhaus_blue", (0.04, 0.16, 0.58, 1), roughness=0.42)
    make_pbr_mat("bauhaus_yellow", (0.82, 0.62, 0.05, 1), roughness=0.42)

    make_pbr_mat("led_warm", (1.0, 0.86, 0.66, 1), emission=(1.0, 0.83, 0.60, 1), emission_strength=6.8)
    make_pbr_mat("led_soft", (1.0, 0.82, 0.56, 1), emission=(1.0, 0.78, 0.52, 1), emission_strength=4.2)
    make_pbr_mat("led_neutral", (1.0, 0.96, 0.90, 1), emission=(1.0, 0.96, 0.90, 1), emission_strength=7.5)
    make_pbr_mat("led_rgb_cyan", (0.15, 0.65, 1.0, 1), emission=(0.18, 0.68, 1.0, 1), emission_strength=4.2)
    make_pbr_mat("screen_tv", (0.035, 0.04, 0.048, 1), roughness=0.08, emission=(0.11, 0.13, 0.16, 1), emission_strength=1.2)
    make_pbr_mat("screen_gaming", (0.05, 0.08, 0.13, 1), roughness=0.10, emission=(0.16, 0.34, 0.54, 1), emission_strength=2.2)
    make_pbr_mat("screen_proj", (0.86, 0.89, 0.94, 1), roughness=0.90, emission=(0.48, 0.52, 0.58, 1), emission_strength=1.05)


def add_box(name, loc, dim, mat, col="Furniture", rot=(0, 0, 0), bevel=0.006, segs=3):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=dim, verts=bm.verts)
    if bevel > 0 and min(dim) > bevel * 2.5:
        bmesh.ops.bevel(bm, geom=bm.edges, offset=bevel, segments=segs, affect="EDGES", clamp_overlap=True)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(MATS[mat] if isinstance(mat, str) else mat)
    return link_obj(obj, col)


def add_cyl(name, loc, radius, depth, mat, col="Furniture", rot=(0, 0, 0), segs=28):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=radius, radius2=radius, depth=depth)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(MATS[mat] if isinstance(mat, str) else mat)
    return link_obj(obj, col)


def add_sphere(name, loc, radius, mat, col="Decor", scale=(1.0, 1.0, 1.0), segs=18):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=segs // 2, radius=radius)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj.location = loc
    obj.data.materials.append(MATS[mat] if isinstance(mat, str) else mat)
    return link_obj(obj, col)


def add_anti_glare_downlight(name, x, y, z=None):
    """Deep-cup anti-glare recessed architectural downlight."""
    cz = (H - 0.008) if z is None else z
    add_cyl(f"{name}_Rim", (x, y, cz), 0.048, 0.014, "metal_black", col="Lighting")
    add_cyl(f"{name}_Cup", (x, y, cz + 0.006), 0.036, 0.022, "cab_black", col="Lighting")
    add_cyl(f"{name}_LED", (x, y, cz + 0.012), 0.024, 0.006, "led_warm", col="Lighting")


def add_sculptural_olive_tree(name, x, y, col="Balcony"):
    """2.1m multi-branch sculptural Mediterranean olive tree in matte black cylinder planter."""
    # Planter + soil
    add_cyl(f"{name}_Pot", (x, y, 0.24), 0.22, 0.48, "cab_black", col=col)
    add_cyl(f"{name}_PotRim", (x, y, 0.485), 0.225, 0.018, "metal_black", col=col)
    add_cyl(f"{name}_Soil", (x, y, 0.44), 0.20, 0.05, "wood_bark", col=col)

    # Organic branching woody trunks
    branches = [
        ((x, y, 0.88), 0.028, 0.90, (0.06, -0.05, 0.1)),
        ((x - 0.07, y + 0.04, 1.38), 0.018, 0.62, (0.28, -0.35, 0.3)),
        ((x + 0.09, y - 0.03, 1.46), 0.017, 0.68, (-0.22, 0.38, -0.2)),
        ((x + 0.02, y + 0.08, 1.56), 0.015, 0.54, (0.35, 0.14, 0.5)),
        ((x - 0.12, y - 0.06, 1.62), 0.013, 0.42, (-0.30, -0.25, 0.1)),
    ]
    for k, (loc, r, d, rot) in enumerate(branches):
        add_cyl(f"{name}_Branch_{k}", loc, r, d, "wood_bark", col=col, rot=rot, segs=12)

    # Layered airy clusters of olive foliage (varied silvery-olive & deep olive tones)
    clusters = [
        (x - 0.18, y + 0.10, 1.68, 0.16, (1.15, 0.95, 0.65), "olive_leaf"),
        (x - 0.06, y + 0.18, 1.84, 0.17, (1.10, 1.05, 0.68), "olive_leaf_silver"),
        (x + 0.18, y - 0.08, 1.76, 0.18, (1.20, 0.92, 0.64), "olive_leaf"),
        (x + 0.12, y + 0.12, 1.94, 0.16, (1.05, 1.05, 0.65), "olive_leaf_silver"),
        (x - 0.10, y - 0.12, 1.88, 0.15, (1.15, 0.90, 0.62), "olive_leaf"),
        (x + 0.01, y + 0.02, 2.04, 0.15, (1.12, 1.08, 0.60), "olive_leaf_silver"),
        (x + 0.24, y + 0.04, 1.62, 0.13, (1.05, 0.95, 0.62), "olive_leaf"),
        (x - 0.22, y - 0.05, 1.55, 0.13, (1.10, 0.90, 0.58), "olive_leaf_silver"),
        (x + 0.04, y - 0.16, 1.64, 0.14, (1.08, 0.95, 0.62), "olive_leaf"),
    ]
    for k, (cx, cy, cz, rad, sc, mat) in enumerate(clusters):
        add_sphere(f"{name}_Leaf_{k}", (cx, cy, cz), rad, mat, col=col, scale=sc)


def add_wall_with_openings(wall_spec, openings):
    ax, ay = wall_spec["a"]
    bx, by = wall_spec["b"]
    t = wall_spec["t"]
    h = wall_spec["h"]
    kind = wall_spec["kind"]

    dx, dy = bx - ax, by - ay
    length = math.hypot(dx, dy)
    angle = math.atan2(dy, dx)
    ux, uy = dx / length, dy / length

    cuts = []
    for op in openings:
        if op["wall"] == wall_spec["id"]:
            px, py = op["pos"]
            s_center = (px - ax) * ux + (py - ay) * uy
            half_w = op["w"] / 2.0
            cuts.append((max(0.04, s_center - half_w), min(length - 0.04, s_center + half_w), op["sill"], op["sill"] + op["h"], op))
    cuts.sort(key=lambda c: c[0])

    wall_mat = "wall_white"
    if kind == "projection_wall":
        wall_mat = "wall_proj"
    elif kind in ("glass_kitchen", "glass_study", "glass_sliding", "glass_pocket"):
        wall_mat = "glass_clear"
    elif kind == "frosted_glass":
        wall_mat = "glass_frosted"

    def place_seg(s0, s1, z0, z1, mat_name, thick=t, tag="seg"):
        seg_l = s1 - s0
        seg_h = z1 - z0
        if seg_l < 0.01 or seg_h < 0.01:
            return
        sm = (s0 + s1) / 2.0
        cx, cy = ax + ux * sm, ay + uy * sm
        add_box(
            f"{wall_spec['id']}_{tag}_{s0:.2f}",
            (cx, cy, (z0 + z1) / 2.0),
            (seg_l, thick, seg_h),
            mat_name,
            col="Walls",
            rot=(0, 0, angle),
            bevel=0.003,
            segs=2,
        )

    # Pocket Folding Panoramic Glass Door Wall (Living <-> South Balcony): 90% open stacked into side pockets!
    if kind == "glass_pocket":
        place_seg(0, length, h - 0.14, h, "wall_white", thick=t + 0.04, tag="header")
        place_seg(0, length, h - 0.18, h - 0.14, "metal_black", thick=t, tag="toptrack")
        cur = 0.0
        for s0, s1, z0, z1, op in cuts:
            if s0 > cur + 0.02:
                # Pocket housing wall stub (conceals retracted leaves!)
                place_seg(cur, s0, 0.0, h - 0.14, "wall_white", thick=t + 0.04, tag="pocketstub")
            place_seg(s0 - 0.02, s0 + 0.02, 0.0, z1, "metal_black", thick=t, tag="jambL")
            place_seg(s1 - 0.02, s1 + 0.02, 0.0, z1, "metal_black", thick=t, tag="jambR")
            # Show folded/retracted ultra-slim glass leaves tucked cleanly at left & right edges (~0.48m each, leaving 5.2m+ wide open!)
            leaf_w = 0.46
            for side_s0 in (s0 + 0.03, s1 - leaf_w - 0.03):
                place_seg(side_s0, side_s0 + leaf_w, 0.01, z1 - 0.03, "glass_clear", thick=0.016, tag="pleaf")
                place_seg(side_s0, side_s0 + 0.025, 0.01, z1 - 0.03, "metal_black", thick=0.028, tag="pfL")
                place_seg(side_s0 + leaf_w - 0.025, side_s0 + leaf_w, 0.01, z1 - 0.03, "metal_black", thick=0.028, tag="pfR")
                place_seg(side_s0, side_s0 + leaf_w, z1 - 0.055, z1 - 0.03, "metal_black", thick=0.028, tag="pfT")
            cur = s1
        if length > cur + 0.02:
            place_seg(cur, length, 0.0, h - 0.14, "wall_white", thick=t + 0.04, tag="pocketstubR")
        return

    if kind in ("glass_kitchen", "glass_study", "glass_sliding", "frosted_glass"):
        place_seg(0, length, h - 0.06, h, "metal_black", thick=t, tag="toprail")
        cur = 0.0
        for s0, s1, z0, z1, op in cuts:
            if s0 > cur + 0.02:
                place_seg(cur, s0, 0.0, 0.035, "metal_black", thick=t, tag="botrail")
                place_seg(cur, s0, 0.035, h - 0.06, wall_mat, thick=0.014, tag="pane")
                n_div = max(1, int((s0 - cur) / 0.95))
                for k in range(n_div + 1):
                    ms = cur + (s0 - cur) * k / n_div
                    place_seg(ms - 0.014, ms + 0.014, 0.0, h, "metal_black", thick=t, tag="mull")
            place_seg(s0 - 0.02, s0 + 0.02, 0.0, z1, "metal_black", thick=t, tag="jambL")
            place_seg(s1 - 0.02, s1 + 0.02, 0.0, z1, "metal_black", thick=t, tag="jambR")
            if op["type"] in ("sliding_glass", "door_frosted", "door_glass"):
                leaf_w = (s1 - s0) * 0.48
                leaf_mat = "glass_frosted" if op["type"] == "door_frosted" else ("glass_reeded" if op["type"] == "door_glass" else wall_mat)
                place_seg(s0 + 0.02, s0 + leaf_w, 0.015, z1 - 0.03, leaf_mat, thick=0.016, tag="leaf")
                place_seg(s0 + 0.02, s0 + 0.045, 0.015, z1 - 0.03, "metal_black", thick=0.028, tag="leafF1")
                place_seg(s0 + leaf_w - 0.025, s0 + leaf_w, 0.015, z1 - 0.03, "metal_black", thick=0.028, tag="leafF2")
            cur = s1
        if length > cur + 0.02:
            place_seg(cur, length, 0.0, 0.035, "metal_black", thick=t, tag="botrail")
            place_seg(cur, length, 0.035, h - 0.06, wall_mat, thick=0.014, tag="pane")
            n_div = max(1, int((length - cur) / 0.95))
            for k in range(n_div + 1):
                ms = cur + (length - cur) * k / n_div
                place_seg(ms - 0.014, ms + 0.014, 0.0, h, "metal_black", thick=t, tag="mull")
        if kind == "glass_study":
            place_seg(0.05, length - 0.05, h - 0.14, h - 0.04, "cab_black", thick=0.14, tag="blindbox")
        return

    cur = 0.0
    for s0, s1, z0, z1, op in cuts:
        if s0 > cur + 0.01:
            place_seg(cur, s0, 0.0, h, wall_mat, tag="solid")
        if z0 > 0.01:
            place_seg(s0, s1, 0.0, z0, wall_mat, tag="sill")
        if z1 < h - 0.01:
            place_seg(s0, s1, z1, h, wall_mat, tag="lintel")
        frame_t = t + 0.018
        place_seg(s0, s0 + 0.035, z0, z1, "metal_black", thick=frame_t, tag="fL")
        place_seg(s1 - 0.035, s1, z0, z1, "metal_black", thick=frame_t, tag="fR")
        place_seg(s0, s1, z1 - 0.035, z1, "metal_black", thick=frame_t, tag="fT")
        if op["type"] in ("window", "window_floor"):
            place_seg(s0, s1, z0, z0 + 0.035, "metal_black", thick=frame_t, tag="fB")
            place_seg(s0 + 0.035, s1 - 0.035, z0 + 0.035, z1 - 0.035, "glass_clear", thick=0.016, tag="wglass")
            # Ultra-slim architectural mullions (spaced ~2.4m for panoramic curtain wall!)
            span = s1 - s0
            spacing = 2.45 if span >= 6.0 else 1.35
            n_panes = max(2, int(round(span / spacing)))
            for k in range(1, n_panes):
                ms = s0 + span * k / n_panes
                place_seg(ms - 0.014, ms + 0.014, z0, z1, "metal_black", thick=0.065, tag="wmull")
        elif op["type"] == "door_entry":
            place_seg(s0 + 0.035, s1 - 0.035, 0.01, z1 - 0.035, "cab_black", thick=0.06, tag="entrydoor")
            place_seg(s0 + 0.14, s0 + 0.17, 0.85, 1.55, "chrome", thick=0.11, tag="handle")
        cur = s1
    if length > cur + 0.01:
        place_seg(cur, length, 0.0, h, wall_mat, tag="solid")


def build_exterior_skyline():
    """High-rise architectural terrace ledge, low hedge & sleek modern distant city skyline."""
    col = "Exterior"
    # Exterior cantilevered basalt ledge outside South & West facades
    add_box("Ext_South_Ledge", (W / 2.0, -0.75, -0.09), (W + 3.0, 1.50, 0.12), "exterior_basalt", col=col, bevel=0.008)
    add_box("Ext_West_Ledge", (-0.75, D / 2.0, -0.09), (1.50, D + 2.0, 0.12), "exterior_basalt", col=col, bevel=0.008)
    # Slim outer parapet railing & architectural planter border
    add_box("Ext_South_ParapetRail", (W / 2.0, -1.42, 0.38), (W + 2.4, 0.04, 0.04), "metal_black", col=col, bevel=0.004)
    add_box("Ext_South_ParapetGlass", (W / 2.0, -1.42, 0.18), (W + 2.4, 0.015, 0.36), "glass_clear", col=col, bevel=0.0)
    # Architectural clipped boxwood hedges in matte dark basalt planters along outer ledge
    for hx in (2.2, 5.8, 9.6, 13.8):
        add_box(f"Ext_Planter_{hx}", (hx, -0.98, 0.05), (2.4, 0.36, 0.22), "exterior_basalt", col=col, bevel=0.008)
        add_box(f"Ext_HedgeBox_{hx}", (hx, -0.98, 0.25), (2.28, 0.26, 0.22), "hedge_green", col=col, bevel=0.04, segs=3)
        for k in range(11):
            jx = hx - 1.05 + k * 0.21
            jy = -0.98 + (0.03 if k % 2 == 0 else -0.03)
            jz = 0.34 + (0.025 if k % 3 == 0 else 0.0)
            add_sphere(f"Ext_Hedge_{hx}_{k}", (jx, jy, jz), 0.11, "olive_leaf" if k % 2 == 0 else "hedge_green", col=col, scale=(1.15, 0.85, 0.65), segs=12)

    # Distant architectural horizon ground & sleek modern city skyline (South & West!)
    add_box("Ext_City_Ground", (W / 2.0, -28.0, -26.0), (140.0, 80.0, 0.5), "skyline_tower_dark", col=col, bevel=0.0)
    south_towers = [
        (-16.0, -34.0, 9.0, 7.5, 42.0, "skyline_tower_day"),
        (-4.5, -42.0, 10.5, 8.0, 56.0, "skyline_tower_dark"),
        (6.8, -36.0, 8.2, 7.2, 48.0, "skyline_tower_day"),
        (17.5, -44.0, 11.0, 8.5, 58.0, "skyline_tower_dark"),
        (29.0, -35.0, 9.5, 7.0, 44.0, "skyline_tower_day"),
        (1.0, -26.0, 6.2, 5.8, 30.0, "skyline_tower_dark"),
        (12.2, -28.0, 6.8, 6.0, 33.0, "skyline_tower_day"),
    ]
    for idx, (tx, ty, tw, td, th, mat) in enumerate(south_towers):
        add_box(f"Skyline_S_{idx}", (tx, ty, th / 2.0 - 26.0), (tw, td, th), mat, col=col, bevel=0.05, segs=1)
        # Subtle glowing horizontal architectural window bands visible at night
        for fl in range(5):
            fz = -4.0 + fl * 3.8
            add_box(f"Skyline_Win_S_{idx}_{fl}", (tx, ty + td / 2.0 + 0.05, fz), (tw * 0.76, 0.06, 0.32), "skyline_window_glow", col="SkylineLights", bevel=0.0)

    west_towers = [
        (-30.0, -4.0, 8.0, 9.5, 46.0, "skyline_tower_day"),
        (-38.0, 8.5, 9.0, 10.5, 54.0, "skyline_tower_dark"),
        (-26.0, 16.0, 7.2, 8.0, 38.0, "skyline_tower_day"),
    ]
    for idx, (tx, ty, tw, td, th, mat) in enumerate(west_towers):
        add_box(f"Skyline_W_{idx}", (tx, ty, th / 2.0 - 26.0), (tw, td, th), mat, col=col, bevel=0.05, segs=1)
        for fl in range(4):
            fz = -2.0 + fl * 3.8
            add_box(f"Skyline_Win_W_{idx}_{fl}", (tx + tw / 2.0 + 0.05, ty, fz), (0.06, td * 0.74, 0.32), "skyline_window_glow", col="SkylineLights", bevel=0.0)


def build_architecture():
    for r in SPEC["rooms"]:
        x0, y0, x1, y1 = r["rect"]
        add_box(
            f"floor_{r['id']}",
            ((x0 + x1) / 2.0, (y0 + y1) / 2.0, -0.05),
            (x1 - x0, y1 - y0, 0.10),
            r["floor_type"],
            col="Floors",
            bevel=0.0,
        )

    add_box("Ceiling_Slab", (W / 2.0, D / 2.0, H + 0.06), (W + 0.4, D + 0.4, 0.12), "ceiling_white", col="Ceiling", bevel=0.0)

    for w in SPEC["walls"]:
        if w["kind"] == "screen_bauhaus":
            continue
        add_wall_with_openings(w, SPEC["openings"])

    # Seamless flush TV wall surround (X=7.6, Y=1.90..5.00, TV centered at Y=3.80)
    add_box("TV_Wall_Surround_L", (7.50, 2.24, H / 2), (0.06, 0.68, H), "wall_white", col="Walls", bevel=0.002)
    add_box("TV_Wall_Surround_R", (7.50, 4.98, H / 2), (0.06, 0.04, H), "wall_white", col="Walls", bevel=0.002)
    add_box("TV_Wall_Surround_T", (7.50, 3.80, 2.46), (0.06, 2.44, 0.78), "wall_white", col="Walls", bevel=0.002)
    add_box("TV_Wall_Surround_B", (7.50, 3.80, 0.36), (0.06, 2.44, 0.72), "wall_white", col="Walls", bevel=0.002)
    add_box("TV_Wall_Recess_Back", (7.52, 3.80, 1.40), (0.02, 2.34, 1.34), "wall_charcoal", col="Walls", bevel=0.0)

    # 10.0m South Balcony curtain cove + soft tucked sheer panels + 3000K warm linear wash
    for cx in (1.06, 10.74):
        for f in range(5):
            add_cyl(f"BalcCurtain_{cx}_{f}", (cx + (f - 2) * 0.055, 0.17, 1.40), 0.036, 2.74, "fabric_sheer", col="Decor")
    add_box("Balc_Curtain_Cove_LED", (5.90, 0.16, H - 0.035), (9.90, 0.03, 0.02), "led_warm", col="Lighting", bevel=0.0)

    # West Living Window soft tucked sheer panels + warm cove LED
    for cy in (2.56, 5.74):
        for f in range(4):
            add_cyl(f"WestCurtain_{cy}_{f}", (0.17, cy + (f - 1.5) * 0.055, 1.40), 0.036, 2.72, "fabric_sheer", col="Decor")
    add_box("West_Curtain_Cove_LED", (0.16, 4.15, H - 0.035), (0.03, 3.30, 0.02), "led_warm", col="Lighting", bevel=0.0)

    # Master South Window curtains + warm cove LED
    for cx in (12.42, 15.98):
        for f in range(4):
            add_cyl(f"MCurtain_{cx}_{f}", (cx + (f - 1.5) * 0.06, 0.17, 1.40), 0.04, 2.72, "fabric_light", col="Decor")
    add_box("Master_Curtain_Cove_LED", (14.20, 0.16, H - 0.035), (3.70, 0.03, 0.02), "led_warm", col="Lighting", bevel=0.0)

    # Deep-cup anti-glare architectural downlights across ceiling
    for lx, ly in [
        (2.40, 0.95), (5.20, 0.95), (8.55, 0.95), (10.42, 0.95),
        (1.60, 4.10), (6.40, 9.50), (6.10, 11.30), (8.30, 11.30),
        (9.68, 11.85), (11.08, 11.85), (9.20, 5.68), (11.15, 8.10),
        (9.05, 8.10), (14.20, 3.15), (15.50, 7.42), (9.70, 3.45),
    ]:
        add_anti_glare_downlight(f"DL_{lx:.1f}_{ly:.1f}", lx, ly)

    build_exterior_skyline()


def build_panoramic_balcony():
    """South 11.8m Panoramic Balcony: West concealed pocket-door laundry + Central panorama + East lounge & storage."""
    col = "Balcony"

    # A) West End Concealed Matte Black Pocket-Door Stacked Laundry Monolith (X=0.46, Y=0.95)
    # Outer architectural matte black frame & recessed pocket walls (pocket door shown half-retracted to reveal appliances!)
    add_box("Laundry_TopCab", (0.46, 0.95, 2.38), (0.68, 1.48, 0.62), "cab_black", col=col, bevel=0.005)
    add_box("Laundry_SideS", (0.46, 0.22, 1.34), (0.70, 0.04, 2.68), "cab_black", col=col, bevel=0.004)
    add_box("Laundry_SideN", (0.46, 1.68, 1.34), (0.70, 0.04, 2.68), "cab_black", col=col, bevel=0.004)
    add_box("Laundry_Back", (0.12, 0.95, 1.34), (0.04, 1.48, 2.68), "cab_black", col=col, bevel=0.0)
    # Narrow utility detergent & broom side bay (north half of laundry monolith, Y=1.32..1.66)
    add_box("Laundry_NarrowDoor", (0.80, 1.47, 1.04), (0.025, 0.36, 2.04), "cab_black", col=col, bevel=0.003)
    # Retracted pocket door panel neatly peeking out on south pocket slot (shows pocket door mechanism!)
    add_box("Laundry_PocketDoor_Retracted", (0.58, 0.265, 1.04), (0.58, 0.024, 2.04), "metal_black", col=col, bevel=0.003)
    # Lower 10kg Front-Load Washer + Middle Pull-Out Folding Tray + Upper 10kg Heat-Pump Dryer
    add_box("Balc_Washer_Body", (0.46, 0.78, 0.44), (0.62, 0.62, 0.85), "cab_black", col=col, bevel=0.012)
    add_cyl("Balc_Washer_Ring", (0.775, 0.78, 0.44), 0.22, 0.025, "gunmetal", col=col, rot=(0, math.pi / 2, 0))
    add_cyl("Balc_Washer_Glass", (0.785, 0.78, 0.44), 0.18, 0.025, "glass_smoked", col=col, rot=(0, math.pi / 2, 0))
    add_box("Balc_Washer_Panel", (0.778, 0.78, 0.78), (0.015, 0.56, 0.11), "metal_black", col=col, bevel=0.003)
    add_box("Balc_Washer_LED", (0.788, 0.90, 0.78), (0.006, 0.12, 0.025), "led_rgb_cyan", col="Lighting", bevel=0.0)
    # Pull-out folding shelf between washer & dryer
    add_box("Balc_FoldShelf", (0.54, 0.78, 0.90), (0.72, 0.64, 0.045), "stone_white", col=col, bevel=0.004)
    # Upper Heat-Pump Dryer
    add_box("Balc_Dryer_Body", (0.46, 0.78, 1.36), (0.62, 0.62, 0.85), "cab_black", col=col, bevel=0.012)
    add_cyl("Balc_Dryer_Ring", (0.775, 0.78, 1.36), 0.22, 0.025, "gunmetal", col=col, rot=(0, math.pi / 2, 0))
    add_cyl("Balc_Dryer_Glass", (0.785, 0.78, 1.36), 0.18, 0.025, "glass_smoked", col=col, rot=(0, math.pi / 2, 0))
    add_box("Balc_Dryer_Panel", (0.778, 0.78, 1.70), (0.015, 0.56, 0.11), "metal_black", col=col, bevel=0.003)
    # Soft 3000K interior utility light strip
    add_box("Laundry_InnerLED", (0.72, 0.78, 2.04), (0.02, 0.60, 0.015), "led_warm", col="Lighting", bevel=0.0)

    # B) East End Concealed Floor-to-Ceiling Matte White Utility Storage Monolith (X=11.34, Y=0.95)
    add_box("Balc_EastStorage_Body", (11.36, 0.95, 1.36), (0.64, 1.48, 2.66), "cab_white", col=col, bevel=0.004)
    # Precision architectural 3mm vertical door shadow reveals (3 sleek floor-to-ceiling doors)
    for dy_door in (0.48, 0.95, 1.42):
        add_box(f"Balc_EastDoor_{dy_door:.2f}", (11.03, dy_door, 1.36), (0.022, 0.455, 2.64), "cab_white", col=col, bevel=0.003)
    add_box("Balc_EastStorage_LED", (11.04, 0.95, 0.03), (0.03, 1.42, 0.015), "led_soft", col="Lighting", bevel=0.0)

    # C) East-Central Panoramic Sunshine Lounge (2 Bauhaus Chrome Outdoor Lounge Chairs + Side Table + Olive Tree)
    def build_outdoor_lounge_chair(prefix, cx, cy, rot_deg):
        r = math.radians(rot_deg)
        add_box(f"{prefix}_Seat", (cx, cy, 0.34), (0.62, 0.58, 0.055), "fabric_dark", col=col, rot=(-0.12, 0, r), bevel=0.015)
        add_box(f"{prefix}_Back", (cx - 0.24 * math.sin(r), cy + 0.24 * math.cos(r), 0.56), (0.62, 0.055, 0.36), "fabric_dark", col=col, rot=(0.24, 0, r), bevel=0.015)
        add_box(f"{prefix}_Cushion", (cx - 0.14 * math.sin(r), cy + 0.14 * math.cos(r), 0.47), (0.42, 0.12, 0.26), "fabric_light", col=col, rot=(0.22, 0, r), bevel=0.035)
        for dx_arm in (-0.33, 0.33):
            ax = cx + dx_arm * math.cos(r)
            ay = cy + dx_arm * math.sin(r)
            add_box(f"{prefix}_ArmTop_{dx_arm}", (ax, ay, 0.52), (0.026, 0.62, 0.026), "chrome", col=col, rot=(0, 0, r), bevel=0.006)
            add_box(f"{prefix}_Runner_{dx_arm}", (ax, ay, 0.022), (0.026, 0.64, 0.026), "chrome", col=col, rot=(0, 0, r), bevel=0.006)
            add_cyl(f"{prefix}_PostF_{dx_arm}", (ax + 0.28 * math.sin(r), ay - 0.28 * math.cos(r), 0.27), 0.012, 0.50, "chrome", col=col)
            add_cyl(f"{prefix}_PostB_{dx_arm}", (ax - 0.28 * math.sin(r), ay + 0.28 * math.cos(r), 0.27), 0.012, 0.50, "chrome", col=col)

    build_outdoor_lounge_chair("BalcLoungeL", 7.70, 0.96, -18)
    build_outdoor_lounge_chair("BalcLoungeR", 9.40, 0.96, 20)

    # Minimalist matte black steel round side table + ceramic espresso cup + architecture book
    add_cyl("BalcTable_Top", (8.55, 0.92, 0.44), 0.23, 0.022, "metal_black", col=col)
    add_cyl("BalcTable_Stem", (8.55, 0.92, 0.22), 0.016, 0.42, "metal_black", col=col)
    add_cyl("BalcTable_Base", (8.55, 0.92, 0.015), 0.16, 0.02, "metal_black", col=col)
    add_cyl("Balc_CoffeeCup", (8.48, 0.88, 0.49), 0.036, 0.075, "ceramic_white", col=col)
    add_box("Balc_ArtBook", (8.62, 0.96, 0.465), (0.18, 0.24, 0.026), "bauhaus_red", col=col, rot=(0, 0, 0.25), bevel=0.003)

    # D) 2.1m Sculptural Olive Tree at East Panorama Golden Point (X=10.42, Y=0.95)
    add_sculptural_olive_tree("Balc_OliveTree", 10.42, 0.95, col=col)


def build_living_room():
    col = "Living"
    # Recessed 98" OLED TV + 150mm suspended retractable pull-out cabinet (X=7.46, Y=3.80)
    ty_tv = 3.80
    add_box("TV_98_Frame", (7.48, ty_tv, 1.40), (0.04, 2.18, 1.24), "metal_black", col=col, bevel=0.004)
    add_box("TV_98_Screen", (7.455, ty_tv, 1.40), (0.01, 2.13, 1.19), "screen_tv", col=col, bevel=0.0)
    # Gallery-grade Bauhaus geometric screensaver artwork
    add_box("TV_Art_Rect1", (7.448, ty_tv - 0.36, 1.44), (0.005, 0.44, 0.64), "bauhaus_red", col=col, bevel=0.0)
    add_box("TV_Art_Rect2", (7.448, ty_tv + 0.32, 1.26), (0.005, 0.56, 0.36), "bauhaus_blue", col=col, bevel=0.0)
    add_cyl("TV_Art_Circ", (7.448, ty_tv + 0.36, 1.62), 0.14, 0.005, "bauhaus_yellow", col=col, rot=(0, math.pi / 2, 0))
    add_box("TV_Art_Line", (7.448, ty_tv, 1.56), (0.005, 1.68, 0.025), "cab_white", col=col, bevel=0.0)

    add_box("TV_Cab_Body", (7.33, ty_tv, 0.31), (0.34, 2.55, 0.32), "cab_black", col=col, bevel=0.006)
    add_box("TV_Cab_Pullout", (7.07, ty_tv, 0.31), (0.28, 0.92, 0.24), "cab_gray", col=col, bevel=0.005)
    add_box("TV_Cab_Pullout_Front", (6.92, ty_tv, 0.31), (0.025, 0.95, 0.28), "cab_black", col=col, bevel=0.004)
    add_box("TV_Cab_LED_Under", (7.36, ty_tv, 0.145), (0.04, 2.50, 0.012), "led_soft", col="Lighting", bevel=0.0)

    # Low-back Bauhaus modular sofa (150mm slender chrome legs, X=3.45, Y=3.95)
    sx, sy = 3.45, 3.95
    add_box("Sofa_Base", (sx, sy, 0.21), (1.00, 2.72, 0.12), "leather_black", col=col, bevel=0.018)
    for lx in (sx - 0.43, sx + 0.43):
        for ly in (sy - 1.26, sy, sy + 1.26):
            add_cyl(f"Sofa_Leg_{lx:.2f}_{ly:.2f}", (lx, ly, 0.075), 0.014, 0.15, "chrome", col=col)
    for k, cy in enumerate((sy - 0.86, sy, sy + 0.86)):
        add_box(f"Sofa_Seat_{k}", (sx + 0.05, cy, 0.335), (0.86, 0.83, 0.145), "leather_black", col=col, bevel=0.035)
    add_box("Sofa_Back", (sx - 0.39, sy, 0.47), (0.20, 2.72, 0.42), "leather_black", col=col, bevel=0.028)
    add_box("Sofa_Arm_S", (sx, sy - 1.28, 0.41), (0.98, 0.16, 0.30), "leather_black", col=col, bevel=0.022)
    add_box("Sofa_Arm_N", (sx, sy + 1.28, 0.41), (0.98, 0.16, 0.30), "leather_black", col=col, bevel=0.022)
    # Soft throw blanket & sculptural pillows
    add_box("Sofa_Throw", (sx + 0.06, sy - 1.02, 0.425), (0.76, 0.46, 0.03), "fabric_light", col=col, rot=(0.04, 0, 0.08), bevel=0.012)
    add_box("Pillow_1", (sx - 0.22, sy - 0.86, 0.50), (0.14, 0.44, 0.34), "fabric_light", col=col, rot=(0, 0.22, 0.15), bevel=0.045)
    add_box("Pillow_2", (sx - 0.22, sy + 0.78, 0.50), (0.14, 0.44, 0.34), "fabric_gray", col=col, rot=(0, 0.20, -0.18), bevel=0.045)
    add_box("Pillow_Bauhaus", (sx - 0.20, sy + 0.14, 0.48), (0.12, 0.36, 0.30), "bauhaus_red", col=col, rot=(0, 0.25, 0.1), bevel=0.045)

    # Wassily Chrome Chair cleanly at north conversation corner (X=4.95, Y=5.75, zero blockage of south balcony!)
    wx, wy = 4.95, 5.75
    r_w = math.radians(28)
    add_box("Wassily_Seat", (wx, wy, 0.37), (0.54, 0.52, 0.025), "leather_black", col=col, rot=(0, 0.10, r_w), bevel=0.004)
    add_box("Wassily_Back", (wx - 0.22 * math.cos(r_w), wy - 0.22 * math.sin(r_w), 0.58), (0.025, 0.52, 0.26), "leather_black", col=col, rot=(0, -0.18, r_w), bevel=0.004)
    for dy_arm in (-0.28, 0.28):
        ax_o = wx - dy_arm * math.sin(r_w)
        ay_o = wy + dy_arm * math.cos(r_w)
        add_box(f"Wassily_Arm_{dy_arm}", (ax_o, ay_o, 0.56), (0.58, 0.07, 0.02), "leather_black", col=col, rot=(0, 0, r_w), bevel=0.003)
        add_cyl(f"Wassily_PostF_{dy_arm}", (ax_o + 0.24 * math.cos(r_w), ay_o + 0.24 * math.sin(r_w), 0.29), 0.012, 0.58, "chrome", col=col)
        add_cyl(f"Wassily_PostB_{dy_arm}", (ax_o - 0.24 * math.cos(r_w), ay_o - 0.24 * math.sin(r_w), 0.36), 0.012, 0.72, "chrome", col=col)
        add_box(f"Wassily_Runner_{dy_arm}", (ax_o, ay_o, 0.02), (0.54, 0.022, 0.022), "chrome", col=col, rot=(0, 0, r_w), bevel=0.005)

    # Low black sintered-stone coffee table (X=5.15, Y=3.95)
    tx, ty = 5.15, 3.95
    add_box("CoffeeTable_Top", (tx, ty, 0.30), (0.90, 1.30, 0.045), "stone_black", col=col, bevel=0.008)
    for lx in (tx - 0.39, tx + 0.39):
        for ly in (ty - 0.58, ty + 0.58):
            add_cyl(f"CT_Leg_{lx:.2f}_{ly:.2f}", (lx, ly, 0.14), 0.012, 0.28, "chrome", col=col)
    add_box("ArtBook", (tx - 0.10, ty + 0.24, 0.34), (0.28, 0.36, 0.035), "cab_white", col=col, rot=(0, 0, 0.12), bevel=0.003)
    add_cyl("Bauhaus_Vase_Blue", (tx + 0.18, ty - 0.26, 0.42), 0.065, 0.20, "bauhaus_blue", col=col)
    add_cyl("Coffee_Tray", (tx - 0.08, ty - 0.22, 0.335), 0.14, 0.02, "brushed_steel", col=col)

    # Framed Bauhaus Artwork cleanly mounted on solid Corridor South wall (X=9.20, Y=5.10)
    ax, ay, az = 9.20, 5.10, 1.54
    add_box("Art_Frame", (ax, ay, az), (0.88, 0.035, 1.16), "metal_black", col=col, bevel=0.003)
    add_box("Art_Canvas", (ax, ay + 0.018, az), (0.82, 0.01, 1.10), "cab_white", col=col, bevel=0.0)
    add_cyl("Art_Circle_Red", (ax - 0.12, ay + 0.025, az + 0.16), 0.20, 0.008, "bauhaus_red", col=col, rot=(math.pi / 2, 0, 0))
    add_box("Art_Block_Blue", (ax + 0.18, ay + 0.025, az - 0.20), (0.28, 0.008, 0.38), "bauhaus_blue", col=col, bevel=0.0)
    add_box("Art_Bar_Yellow", (ax - 0.06, ay + 0.026, az - 0.34), (0.52, 0.008, 0.11), "bauhaus_yellow", col=col, bevel=0.0)
    add_box("Art_Line_Blk", (ax + 0.04, ay + 0.027, az + 0.02), (0.03, 0.008, 0.82), "metal_black", col=col, bevel=0.0)

    # Twin recessed deep-cup magnetic track rails
    for tr_x in (3.45, 5.85):
        add_box(f"MagTrack_{tr_x}", (tr_x, 3.85, H - 0.018), (0.048, 3.80, 0.032), "metal_black", col="Lighting", bevel=0.0)
        for spot_y in (2.40, 3.35, 4.35, 5.30):
            add_box(f"TrackCup_{tr_x}_{spot_y}", (tr_x, spot_y, H - 0.038), (0.042, 0.24, 0.028), "cab_black", col="Lighting", bevel=0.002)
            add_box(f"TrackSpot_{tr_x}_{spot_y}", (tr_x, spot_y, H - 0.046), (0.026, 0.20, 0.010), "led_neutral", col="Lighting", bevel=0.0)


def build_foyer_and_guest_bath():
    col = "FoyerBath"
    # Wide Foyer (X: 4.6..7.6, Y: 9.8..12.8)
    add_box("Entry_Thin_Rug", (6.20, 12.05, 0.003), (1.40, 0.90, 0.006), "rug_dark", col=col, bevel=0.002)
    add_box("Entry_Rug_Stripe", (6.20, 12.05, 0.0065), (1.20, 0.08, 0.002), "cab_white", col=col, bevel=0.0)

    # 200mm floating shoe cabinet + coats + drop-off counter (X=4.90, Y=11.25)
    add_box("ShoeCab_Lower", (4.90, 11.25, 0.60), (0.42, 2.30, 0.80), "cab_white", col=col, bevel=0.005)
    add_box("ShoeCab_DropCounter", (4.90, 11.25, 1.02), (0.42, 2.30, 0.04), "stone_black", col=col, bevel=0.003)
    add_box("ShoeCab_BackPanel", (4.70, 11.25, 1.48), (0.03, 2.30, 0.90), "cab_black", col=col, bevel=0.0)
    add_box("ShoeCab_Upper", (4.90, 11.25, 2.40), (0.42, 2.30, 0.84), "cab_white", col=col, bevel=0.005)
    add_cyl("Coat_Rail", (4.92, 11.85, 1.84), 0.012, 0.85, "chrome", col=col, rot=(math.pi / 2, 0, 0))
    add_box("Coat_Black", (4.92, 12.00, 1.46), (0.14, 0.24, 0.68), "fabric_dark", col=col, bevel=0.03)
    add_box("Coat_Gray", (4.92, 11.70, 1.49), (0.14, 0.22, 0.62), "fabric_gray", col=col, bevel=0.03)
    add_box("Drop_ToteBag", (4.94, 10.80, 1.18), (0.16, 0.34, 0.28), "leather_black", col=col, bevel=0.02)
    add_box("Drop_Scarf", (4.94, 10.40, 1.07), (0.20, 0.26, 0.06), "fabric_light", col=col, bevel=0.02)
    for sy in (10.45, 10.75, 11.25, 11.55):
        add_box(f"Shoe_{sy}", (4.94, sy, 0.055), (0.27, 0.10, 0.10), "cab_black" if sy < 11.1 else "cab_white", col=col, bevel=0.02)
    add_box("ShoeCab_LED_Bot", (4.95, 11.25, 0.195), (0.03, 2.24, 0.012), "led_warm", col="Lighting", bevel=0.0)
    add_box("ShoeCab_LED_Niche", (4.95, 11.25, 1.93), (0.03, 2.24, 0.012), "led_warm", col="Lighting", bevel=0.0)

    # Bauhaus Reeded-Glass Screen (X=4.70..6.15, Y=9.96, leaving 1.45m super-wide entry passage!)
    sc_x, sc_y = 5.425, 9.96
    for px in (4.71, 5.07, 5.425, 5.78, 6.14):
        add_box(f"Screen_Post_{px:.2f}", (px, sc_y, 1.38), (0.028, 0.28, 2.74), "metal_black", col=col, bevel=0.003)
    for sz in (0.16, 0.94, 1.58, 2.20, 2.72):
        add_box(f"Screen_Shelf_{sz}", (sc_x, sc_y, sz), (1.45, 0.28, 0.024), "metal_black", col=col, bevel=0.002)
    add_box("Screen_Glass_L", (5.07, sc_y, 1.57), (0.68, 0.014, 1.24), "glass_reeded", col=col, bevel=0.0)
    add_box("Screen_Glass_R", (5.78, sc_y, 1.88), (0.68, 0.014, 0.58), "glass_reeded", col=col, bevel=0.0)
    add_cyl("Screen_Obj_Yel", (5.60, sc_y, 1.06), 0.06, 0.20, "bauhaus_yellow", col=col)

    # T-Shaped 3-Way Guest Bath (ZERO cross-traffic)
    # A) External Dry Vanity (X=8.30, Y=12.38)
    add_box("GBath_Vanity_Body", (8.30, 12.38, 0.52), (1.22, 0.50, 0.68), "cab_black", col=col, bevel=0.006)
    add_box("GBath_Vanity_Top", (8.30, 12.38, 0.87), (1.24, 0.52, 0.035), "stone_white", col=col, bevel=0.004)
    add_box("GBath_Sink_Basin", (8.30, 12.36, 0.89), (0.58, 0.36, 0.02), "ceramic_white", col=col, bevel=0.005)
    add_cyl("GBath_Faucet", (8.30, 12.58, 0.99), 0.016, 0.20, "gunmetal", col=col)
    add_box("GBath_MirrorCab", (8.30, 12.54, 1.72), (1.22, 0.20, 1.06), "cab_black", col=col, bevel=0.004)
    add_box("GBath_MirrorFace", (8.20, 12.435, 1.72), (0.90, 0.015, 1.00), "mirror", col=col, bevel=0.002)
    for k, (bx, bz, bh, bmat) in enumerate([(8.74, 1.32, 0.14, "cab_white"), (8.82, 1.30, 0.10, "bauhaus_red"), (8.78, 1.62, 0.16, "cab_black")]):
        add_cyl(f"Cosmetic_{k}", (bx, 12.48, bz), 0.022, bh, bmat, col=col)
    add_box("GBath_Mirror_LED", (8.30, 12.45, 1.18), (1.20, 0.02, 0.015), "led_neutral", col="Lighting", bevel=0.0)

    # B) Independent Squat Toilet Room (X: 9.0..10.35, Y: 10.90..12.80)
    add_box("Squat_Rim", (9.68, 12.02, 0.015), (0.56, 0.66, 0.03), "ceramic_white", col=col, bevel=0.008)
    add_box("Squat_Basin", (9.68, 12.02, 0.022), (0.26, 0.44, 0.02), "cab_gray", col=col, bevel=0.005)
    add_box("Squat_FlushPlate", (9.68, 12.66, 1.15), (0.24, 0.02, 0.16), "metal_black", col=col, bevel=0.003)

    # C) Independent Frosted Glass Shower Room (X: 10.35..11.8, Y: 10.90..12.80)
    add_cyl("Shower_Pipe", (11.58, 11.90, 1.55), 0.014, 1.35, "gunmetal", col=col)
    add_cyl("Shower_RainHead", (11.30, 11.90, 2.25), 0.15, 0.018, "gunmetal", col=col)
    add_box("Shower_Niche_Box", (11.62, 11.90, 1.25), (0.14, 0.74, 0.36), "metal_black", col=col, bevel=0.004)
    add_box("Shower_Niche_LED", (11.60, 11.90, 1.41), (0.04, 0.70, 0.012), "led_warm", col="Lighting", bevel=0.0)
    add_cyl("Bottle_Shampoo", (11.59, 11.72, 1.18), 0.038, 0.20, "cab_white", col=col)
    add_cyl("Bottle_BodyWash", (11.59, 11.90, 1.19), 0.040, 0.22, "cab_black", col=col)
    add_cyl("Bottle_Cond", (11.59, 12.08, 1.17), 0.036, 0.18, "cab_gray", col=col)


def build_kitchen_and_dining():
    col = "KitchenDining"
    # Brushed 304 Stainless Steel Dining Table (X=4.20, Y=7.75)
    dx, dy = 4.20, 7.75
    add_box("Steel_Dining_Top", (dx, dy, 0.74), (1.95, 0.92, 0.042), "brushed_steel", col=col, bevel=0.006)
    for lx in (dx - 0.86, dx + 0.86):
        add_box(f"Steel_Dining_Leg_{lx:.2f}", (lx, dy, 0.36), (0.045, 0.82, 0.72), "metal_black", col=col, bevel=0.004)
    add_box("Table_Laptop", (dx + 0.48, dy + 0.10, 0.77), (0.34, 0.24, 0.014), "gunmetal", col=col, bevel=0.002)
    add_box("Table_Laptop_Scr", (dx + 0.48, dy + 0.22, 0.88), (0.34, 0.01, 0.22), "screen_gaming", col=col, rot=(0.20, 0, 0), bevel=0.002)
    add_cyl("Table_Bowl", (dx - 0.32, dy - 0.08, 0.79), 0.12, 0.06, "ceramic_white", col=col)
    for cx in (dx - 0.62, dx, dx + 0.62):
        for side, cy in ((-1, dy - 0.62), (1, dy + 0.62)):
            add_box(f"DChair_Seat_{cx:.1f}_{side}", (cx, cy, 0.45), (0.44, 0.42, 0.032), "leather_black", col=col, bevel=0.006)
            add_box(f"DChair_Back_{cx:.1f}_{side}", (cx, cy + side * 0.20, 0.70), (0.44, 0.032, 0.30), "leather_black", col=col, bevel=0.006)
            for sleg in (-0.20, 0.20):
                add_cyl(f"DChair_Leg_{cx:.1f}_{side}_{sleg}", (cx + sleg, cy - side * 0.16, 0.225), 0.011, 0.45, "chrome", col=col)
                add_box(f"DChair_Foot_{cx:.1f}_{side}_{sleg}", (cx + sleg, cy, 0.015), (0.022, 0.42, 0.022), "chrome", col=col, bevel=0.004)
    add_box("Dining_Linear_Housing", (dx, dy, H - 0.025), (1.68, 0.08, 0.035), "metal_black", col="Lighting", bevel=0.002)
    add_box("Dining_Linear_Light", (dx, dy, H - 0.045), (1.62, 0.045, 0.012), "led_neutral", col="Lighting", bevel=0.0)

    # Sideboard against solid West dining wall (X=0.34, Y=7.75) + Plumbed Robot Vacuum Station!
    add_box("Sideboard_BaseL", (0.34, 8.22, 0.45), (0.46, 0.96, 0.90), "cab_black", col=col, bevel=0.005)
    add_box("Sideboard_Counter", (0.34, 7.75, 0.92), (0.48, 2.00, 0.035), "stone_white", col=col, bevel=0.004)
    add_box("Sideboard_Upper", (0.34, 7.75, 1.94), (0.42, 2.00, 0.98), "cab_black", col=col, bevel=0.005)
    add_box("Sideboard_GlassDoor", (0.555, 7.75, 1.94), (0.015, 1.92, 0.90), "glass_smoked", col=col, bevel=0.0)
    add_box("Sideboard_LED", (0.34, 7.75, 1.44), (0.03, 1.92, 0.015), "led_warm", col="Lighting", bevel=0.0)
    add_box("Espresso_Machine", (0.36, 8.15, 1.12), (0.28, 0.24, 0.34), "brushed_steel", col=col, bevel=0.008)
    add_box("Robot_Dock", (0.30, 7.15, 0.28), (0.38, 0.44, 0.54), "cab_white", col=col, bevel=0.015)
    add_cyl("Robot_Vacuum", (0.50, 7.15, 0.048), 0.175, 0.095, "ceramic_white", col=col)
    add_cyl("Robot_Lidar", (0.50, 7.15, 0.105), 0.045, 0.025, "metal_black", col=col)

    # Kitchen (X: 0..4.6, Y: 9.20..12.80)
    add_box("Kit_BaseRun", (2.85, 12.36, 0.42), (3.30, 0.64, 0.84), "cab_black", col=col, bevel=0.004)
    add_box("Kit_CounterTop", (2.85, 12.36, 0.855), (3.34, 0.66, 0.03), "stone_white", col=col, bevel=0.003)
    add_box("Kit_Dishwasher", (1.60, 12.03, 0.43), (0.58, 0.03, 0.78), "gunmetal", col=col, bevel=0.004)
    add_box("Kit_DW_Handle", (1.60, 12.005, 0.76), (0.44, 0.025, 0.02), "chrome", col=col, bevel=0.002)
    add_box("Kit_Sink", (2.65, 12.36, 0.86), (0.76, 0.44, 0.02), "gunmetal", col=col, bevel=0.004)
    add_cyl("Kit_Faucet", (2.65, 12.62, 1.05), 0.016, 0.36, "metal_black", col=col)
    add_box("Kit_Cooktop", (3.95, 12.36, 0.875), (0.76, 0.48, 0.012), "metal_black", col=col, bevel=0.002)
    add_box("Kit_Oven_Face", (3.95, 12.03, 0.44), (0.59, 0.035, 0.59), "metal_black", col=col, bevel=0.004)
    add_box("Kit_Oven_Glass", (3.95, 12.01, 0.42), (0.46, 0.015, 0.38), "glass_smoked", col=col, bevel=0.002)
    add_box("Kit_Oven_Handle", (3.95, 11.99, 0.66), (0.48, 0.025, 0.02), "chrome", col=col, bevel=0.002)
    add_box("Kit_WallCab", (3.95, 12.50, 2.15), (1.10, 0.36, 0.88), "cab_white", col=col, bevel=0.004)
    add_box("Kit_Hood", (3.95, 12.40, 1.65), (0.86, 0.46, 0.10), "metal_black", col=col, bevel=0.004)
    add_box("Kit_UnderCab_LED", (2.85, 12.42, 1.67), (3.25, 0.025, 0.012), "led_neutral", col="Lighting", bevel=0.0)

    # West Wall Flush Fridge + Grouped Appliance Tower (Microwave / Air Fryer / Rice Cooker)
    add_box("Kit_Fridge_Housing", (0.46, 11.35, 1.25), (0.66, 0.94, 2.50), "cab_black", col=col, bevel=0.004)
    add_box("Kit_Fridge_DoorL", (0.80, 11.57, 1.06), (0.04, 0.43, 2.02), "cab_white", col=col, bevel=0.005)
    add_box("Kit_Fridge_DoorR", (0.80, 11.13, 1.06), (0.04, 0.43, 2.02), "cab_white", col=col, bevel=0.005)
    add_box("Kit_AppTower_Bot", (0.46, 10.15, 0.42), (0.64, 1.24, 0.84), "cab_black", col=col, bevel=0.004)
    add_box("Kit_AppTower_Top", (0.46, 10.15, 2.18), (0.64, 1.24, 0.72), "cab_black", col=col, bevel=0.004)
    add_box("Kit_AppTower_Back", (0.14, 10.15, 1.32), (0.04, 1.24, 1.00), "cab_gray", col=col, bevel=0.0)
    add_box("Kit_AppShelf_1", (0.46, 10.15, 0.85), (0.64, 1.22, 0.03), "stone_white", col=col, bevel=0.003)
    add_box("Kit_AppShelf_2", (0.46, 10.15, 1.34), (0.60, 1.22, 0.03), "metal_black", col=col, bevel=0.003)
    add_box("App_Microwave", (0.48, 10.15, 1.52), (0.42, 0.54, 0.32), "metal_black", col=col, bevel=0.006)
    add_box("App_MW_Glass", (0.695, 10.10, 1.52), (0.015, 0.36, 0.22), "glass_smoked", col=col, bevel=0.002)
    add_box("App_AirFryer", (0.50, 10.48, 1.04), (0.32, 0.30, 0.34), "cab_black", col=col, bevel=0.025)
    add_cyl("App_RiceCooker", (0.50, 9.82, 0.99), 0.14, 0.24, "ceramic_white", col=col)


def build_master_suite_and_bedrooms():
    col = "MasterSuite"
    # Master Bedroom (X: 11.8..16.6, Y: 0..6.20): 29.76 m2!
    mx, my = 13.00, 3.15
    add_box("MasterBed_StorageBox", (mx, my, 0.17), (2.10, 1.90, 0.34), "leather_black", col=col, bevel=0.015)
    add_box("MasterBed_Mattress", (mx, my, 0.42), (2.04, 1.86, 0.22), "fabric_light", col=col, bevel=0.035)
    add_box("MasterBed_Duvet", (mx + 0.22, my, 0.465), (1.42, 1.94, 0.18), "fabric_light", col=col, bevel=0.045)
    add_box("MasterBed_Throw", (mx + 0.68, my, 0.485), (0.52, 1.96, 0.16), "fabric_dark", col=col, bevel=0.038)
    add_box("MasterBed_Headboard", (11.98, my, 0.58), (0.14, 2.04, 1.12), "leather_black", col=col, bevel=0.028)
    for py in (my - 0.44, my + 0.44):
        add_box(f"MasterBed_Pillow_{py:.1f}", (12.26, py, 0.60), (0.36, 0.72, 0.16), "fabric_light", col=col, rot=(0, -0.25, 0), bevel=0.045)
    for s in (-1, 1):
        add_box(f"MasterBed_Nightstand_{s}", (12.15, my + s * 1.24, 0.38), (0.42, 0.48, 0.38), "cab_black", col=col, bevel=0.008)
    add_box("Master_AccentWall", (11.91, my, 1.42), (0.04, 3.20, 2.76), "wall_charcoal", col=col, bevel=0.004)
    add_box("Master_Bed_LED", (11.94, my, 1.22), (0.02, 3.05, 0.02), "led_soft", col="Lighting", bevel=0.0)

    # Wife's Dedicated Vanity + Glowing 3-Tone Mirror (X=16.15, Y=3.15)
    vx, vy = 16.15, 3.15
    add_box("Vanity_Desk", (vx, vy, 0.72), (0.50, 1.55, 0.16), "stone_white", col=col, bevel=0.006)
    add_cyl("Vanity_Mirror_Halo", (16.46, vy, 1.32), 0.37, 0.025, "led_neutral", col="Lighting", rot=(0, math.pi / 2, 0))
    add_cyl("Vanity_Mirror_Frame", (16.44, vy, 1.32), 0.35, 0.025, "metal_black", col=col, rot=(0, math.pi / 2, 0))
    add_cyl("Vanity_Mirror_Glass", (16.425, vy, 1.32), 0.33, 0.015, "mirror", col=col, rot=(0, math.pi / 2, 0))
    add_cyl("Vanity_Stool_Seat", (15.52, vy, 0.45), 0.21, 0.10, "fabric_light", col=col)
    add_cyl("Vanity_Stool_Base", (15.52, vy, 0.21), 0.016, 0.42, "chrome", col=col)
    add_cyl("Vanity_Stool_Ring", (15.52, vy, 0.02), 0.18, 0.02, "chrome", col=col)
    add_cyl("Perfume_1", (16.14, vy - 0.38, 0.86), 0.028, 0.11, "glass_smoked", col=col)
    add_cyl("Perfume_2", (16.16, vy - 0.26, 0.85), 0.022, 0.09, "bauhaus_red", col=col)
    add_box("Jewelry_Tray", (16.12, vy + 0.36, 0.815), (0.18, 0.26, 0.03), "cab_black", col=col, bevel=0.004)

    # Master South Window Reading Lounge Chair (X=14.80, Y=1.05)
    lx, ly = 14.80, 1.05
    r_m = math.radians(-35)
    add_box("MLounge_Seat", (lx, ly, 0.36), (0.64, 0.62, 0.10), "fabric_light", col=col, rot=(0.08, 0, r_m), bevel=0.025)
    add_box("MLounge_Back", (lx + 0.24 * math.sin(r_m), ly - 0.24 * math.cos(r_m), 0.58), (0.64, 0.10, 0.36), "fabric_light", col=col, rot=(-0.22, 0, r_m), bevel=0.025)
    for dx_l in (-0.30, 0.30):
        add_box(f"MLounge_Leg_{dx_l}", (lx + dx_l * math.cos(r_m), ly + dx_l * math.sin(r_m), 0.18), (0.024, 0.60, 0.34), "chrome", col=col, rot=(0, 0, r_m), bevel=0.005)

    # Spacious 2.60m-wide U-Shaped Smoked-Gray Transparent Glass Wardrobe (1.36m center aisle!! X: 11.8..14.4, Y: 6.20..8.65)
    def build_glass_wardrobe_bay(name, cx, cy, sx, sy, door_side, open_door=False):
        add_box(f"{name}_Top", (cx, cy, 2.68), (sx, sy, 0.04), "cab_gray", col=col, bevel=0.002)
        add_box(f"{name}_Bot", (cx, cy, 0.06), (sx, sy, 0.12), "cab_gray", col=col, bevel=0.002)
        add_box(f"{name}_Shelf", (cx, cy, 2.10), (sx - 0.04, sy - 0.04, 0.025), "cab_gray", col=col, bevel=0.0)
        add_box(f"{name}_Drawer", (cx, cy, 0.38), (sx - 0.06, sy - 0.06, 0.52), "cab_gray", col=col, bevel=0.003)
        if door_side in ("+x", "-x"):
            add_cyl(f"{name}_Rod", (cx, cy, 1.94), 0.012, sy - 0.12, "chrome", col=col, rot=(math.pi / 2, 0, 0))
            for k in range(6):
                hy = cy - sy * 0.38 + k * (sy * 0.76 / 5.0)
                cmat = ("fabric_dark", "fabric_light", "fabric_gray")[k % 3]
                add_box(f"{name}_Cloth_{k}", (cx, hy, 1.46), (0.34, 0.07, 0.86), cmat, col=col, bevel=0.018)
            led_x = cx + (sx / 2.0 - 0.06) * (1 if door_side == "+x" else -1)
            add_box(f"{name}_SensorLED", (led_x, cy, 1.40), (0.018, 0.022, 2.28), "led_soft", col="Lighting", bevel=0.0)
            dx_door = cx + (sx / 2.0) * (1 if door_side == "+x" else -1)
            rot_z = math.radians(30) if open_door else 0.0
            add_box(f"{name}_GlassDoor", (dx_door, cy, 1.37), (0.016, sy - 0.06, 2.54), "glass_smoked", col=col, rot=(0, 0, rot_z), bevel=0.0)
            add_box(f"{name}_FrameL", (dx_door, cy - sy / 2.0 + 0.02, 1.37), (0.028, 0.028, 2.56), "metal_black", col=col, bevel=0.002)
            add_box(f"{name}_FrameR", (dx_door, cy + sy / 2.0 - 0.02, 1.37), (0.028, 0.028, 2.56), "metal_black", col=col, bevel=0.002)
        else:
            add_cyl(f"{name}_Rod", (cx, cy, 1.94), 0.012, sx - 0.12, "chrome", col=col, rot=(0, math.pi / 2, 0))
            for k in range(5):
                hx = cx - sx * 0.36 + k * (sx * 0.72 / 4.0)
                cmat = ("fabric_light", "fabric_dark", "fabric_gray")[k % 3]
                add_box(f"{name}_Cloth_{k}", (hx, cy, 1.46), (0.07, 0.34, 0.86), cmat, col=col, bevel=0.018)
            add_box(f"{name}_SensorLED", (cx, cy - sy / 2.0 + 0.06, 1.40), (0.022, 0.018, 2.28), "led_soft", col="Lighting", bevel=0.0)
            dy_door = cy - sy / 2.0
            add_box(f"{name}_GlassDoor", (cx, dy_door, 1.37), (sx - 0.06, 0.016, 2.54), "glass_smoked", col=col, bevel=0.0)
            add_box(f"{name}_FrameL", (cx - sx / 2.0 + 0.02, dy_door, 1.37), (0.028, 0.028, 2.56), "metal_black", col=col, bevel=0.002)
            add_box(f"{name}_FrameR", (cx + sx / 2.0 - 0.02, dy_door, 1.37), (0.028, 0.028, 2.56), "metal_black", col=col, bevel=0.002)

    build_glass_wardrobe_bay("UCloset_W", 12.16, 7.22, 0.48, 1.54, "+x", open_door=True)
    build_glass_wardrobe_bay("UCloset_N", 13.10, 8.33, 1.40, 0.48, "-y", open_door=False)
    build_glass_wardrobe_bay("UCloset_E", 14.04, 7.22, 0.48, 1.54, "-x", open_door=False)

    # Spacious Master Bath (NO shower, X: 14.4..16.6, Y: 6.20..8.65)
    add_box("Master_SmartToilet_Base", (16.08, 7.95, 0.22), (0.64, 0.38, 0.44), "ceramic_white", col=col, bevel=0.06)
    add_box("Master_SmartToilet_Lid", (16.10, 7.95, 0.46), (0.60, 0.37, 0.06), "ceramic_white", col=col, bevel=0.02)
    add_box("Master_SmartToilet_LED", (15.76, 7.95, 0.46), (0.015, 0.14, 0.012), "led_rgb_cyan", col="Lighting", bevel=0.0)
    add_box("MBath_Vanity", (16.12, 6.95, 0.52), (0.48, 1.15, 0.68), "cab_black", col=col, bevel=0.006)
    add_box("MBath_Top", (16.12, 6.95, 0.87), (0.50, 1.17, 0.035), "stone_white", col=col, bevel=0.004)
    add_box("MBath_Mirror", (16.42, 6.95, 1.66), (0.08, 1.08, 0.96), "mirror", col=col, bevel=0.003)
    add_box("MBath_Mirror_LED", (16.44, 6.95, 1.66), (0.02, 1.12, 1.00), "led_soft", col="Lighting", bevel=0.0)

    # Secondary Bedroom (X: 7.6..11.8, Y: 1.90..5.00)
    sx, sy = 10.60, 3.30
    add_box("SecBed_Box", (sx, sy, 0.17), (2.05, 1.58, 0.34), "fabric_gray", col="Bedrooms", bevel=0.015)
    add_box("SecBed_Matt", (sx, sy, 0.42), (1.98, 1.54, 0.22), "fabric_light", col="Bedrooms", bevel=0.03)
    add_box("SecBed_Head", (11.62, sy, 0.56), (0.14, 1.68, 1.08), "fabric_gray", col="Bedrooms", bevel=0.025)
    add_box("Second_Wardrobe", (7.98, 3.45, 1.36), (0.56, 2.20, 2.72), "cab_white", col="Bedrooms", bevel=0.005)

    # Guest Bedroom (X: 11.8..16.6, Y: 8.65..12.80)
    gx, gy = 13.75, 11.25
    add_box("GuestBed_Box", (gx, gy, 0.17), (1.60, 2.06, 0.34), "fabric_dark", col="Bedrooms", bevel=0.015)
    add_box("GuestBed_Matt", (gx, gy, 0.42), (1.56, 2.00, 0.22), "fabric_light", col="Bedrooms", bevel=0.03)
    add_box("GuestBed_Head", (gx, 12.25, 0.56), (1.70, 0.14, 1.08), "fabric_dark", col="Bedrooms", bevel=0.025)
    add_box("Guest_Wardrobe", (16.15, 10.75, 1.36), (0.58, 2.20, 2.72), "cab_white", col="Bedrooms", bevel=0.005)


def build_study():
    col = "Study"
    gx, gy = 9.05, 6.85
    add_box("Gaming_Desk_Top", (gx, gy, 0.75), (2.20, 0.76, 0.04), "stone_black", col=col, bevel=0.006)
    for lx in (gx - 1.02, gx + 1.02):
        add_box(f"Gaming_Leg_{lx:.2f}", (lx, gy, 0.37), (0.04, 0.68, 0.74), "chrome", col=col, bevel=0.004)
    for mx, rot_m in ((gx - 0.38, -0.14), (gx + 0.38, 0.14)):
        add_box(f"Monitor_Frame_{mx:.1f}", (mx, gy - 0.16, 1.08), (0.70, 0.03, 0.41), "metal_black", col=col, rot=(0, 0, rot_m), bevel=0.004)
        add_box(f"Monitor_Screen_{mx:.1f}", (mx, gy - 0.14, 1.08), (0.67, 0.01, 0.38), "screen_gaming", col=col, rot=(0, 0, rot_m), bevel=0.0)
        add_cyl(f"Monitor_Stand_{mx:.1f}", (mx, gy - 0.22, 0.90), 0.018, 0.30, "metal_black", col=col)
    add_box("Gaming_Keyboard", (gx - 0.10, gy + 0.12, 0.78), (0.44, 0.15, 0.02), "metal_black", col=col, bevel=0.003)
    add_box("Gaming_Desk_RGB", (gx, gy - 0.36, 0.75), (2.10, 0.02, 0.018), "led_rgb_cyan", col="Lighting", bevel=0.0)
    add_box("Gaming_PC_Suspended", (gx + 0.80, gy, 0.50), (0.24, 0.48, 0.44), "metal_black", col=col, bevel=0.006)

    add_box("Ergo_Seat", (gx, gy + 0.68, 0.46), (0.52, 0.50, 0.07), "leather_black", col=col, bevel=0.022)
    add_box("Ergo_Back", (gx, gy + 0.92, 0.82), (0.50, 0.08, 0.68), "leather_black", col=col, bevel=0.022)
    add_cyl("Ergo_Stem", (gx, gy + 0.68, 0.25), 0.028, 0.38, "chrome", col=col)
    add_cyl("Ergo_Base", (gx, gy + 0.68, 0.05), 0.32, 0.04, "metal_black", col=col)

    add_box("Ceiling_Projector", (8.25, 8.35, H - 0.14), (0.36, 0.34, 0.14), "cab_white", col=col, bevel=0.012)
    add_cyl("Projector_Lens", (8.44, 8.35, H - 0.14), 0.045, 0.04, "metal_black", col=col, rot=(0, math.pi / 2, 0))
    add_box("Proj_Image_Glow", (10.40, 8.15, 1.54), (0.008, 2.40, 1.35), "screen_proj", col=col, bevel=0.0)


def build_lighting(night_mode=False):
    for o in list(bpy.data.objects):
        if o.type == "LIGHT":
            bpy.data.objects.remove(o, do_unlink=True)

    # Toggle exterior skyline glowing windows visibility for day vs night
    sky_col = bpy.data.collections.get("SkylineLights")
    if sky_col:
        for obj in sky_col.objects:
            obj.hide_render = not night_mode
            obj.hide_viewport = not night_mode

    bpy.context.scene.view_settings.exposure = -0.05 if night_mode else -0.45

    world = bpy.data.worlds.new("BauhausWorld")
    bpy.context.scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    if not night_mode:
        sky = nt.nodes.new("ShaderNodeTexSky")
        sky.sky_type = "NISHITA"
        sky.sun_elevation = math.radians(24)
        sky.sun_rotation = math.radians(208)
        sky.air_density = 1.25
        sky.dust_density = 0.90
        bg.inputs["Strength"].default_value = 0.42
        nt.links.new(sky.outputs["Color"], bg.inputs["Color"])
    else:
        bg.inputs["Color"].default_value = (0.015, 0.025, 0.055, 1.0)
        bg.inputs["Strength"].default_value = 0.55

    def add_area(name, loc, sx, sy, energy, color=(1.0, 0.94, 0.86), rot=(0, 0, 0), spread=math.radians(90)):
        ld = bpy.data.lights.new(name=name, type="AREA")
        ld.shape = "RECTANGLE"
        ld.size = sx
        ld.size_y = sy
        ld.energy = energy
        ld.color = color
        ld.spread = spread
        obj = bpy.data.objects.new(name, ld)
        obj.location = loc
        obj.rotation_euler = rot
        obj.visible_camera = False
        obj.visible_glossy = False
        link_obj(obj, "Lights")
        return obj

    mult = 1.65 if night_mode else 0.55
    # Panoramic South Balcony architectural lights (cove wash + olive spotlight + laundry work light)
    add_area("L_Balc_Cove", (5.90, 0.28, H - 0.08), 9.6, 0.14, 95 * mult, (1.0, 0.84, 0.64), spread=math.radians(100))
    add_area("L_Balc_Lounge", (8.60, 0.96, H - 0.06), 1.8, 0.35, 55 * mult, (1.0, 0.90, 0.76), spread=math.radians(72))
    add_area("L_Balc_Olive", (10.42, 0.95, H - 0.06), 0.35, 0.35, 42 * mult, (1.0, 0.92, 0.80), spread=math.radians(52))
    add_area("L_Balc_Laundry", (0.95, 0.85, H - 0.06), 0.50, 1.10, 42 * mult, (1.0, 0.95, 0.88), spread=math.radians(80))

    # 270° Panoramic Grand Living Room & Dining
    add_area("L_Living1", (3.45, 3.85, H - 0.06), 0.14, 3.6, 110 * mult, (1.0, 0.94, 0.86), spread=math.radians(74))
    add_area("L_Living2", (5.85, 3.85, H - 0.06), 0.14, 3.6, 115 * mult, (1.0, 0.90, 0.78), spread=math.radians(74))
    add_area("L_Living_WestCove", (0.28, 4.15, H - 0.08), 0.14, 3.2, 50 * mult, (1.0, 0.84, 0.64), spread=math.radians(105))
    add_area("L_Dining", (4.20, 7.75, H - 0.06), 1.65, 0.14, 125 * mult, (1.0, 0.94, 0.86), spread=math.radians(82))

    # Foyer, Guest Bath, Kitchen
    add_area("L_Foyer", (6.10, 11.30, H - 0.06), 0.55, 0.55, 85 * mult, (1.0, 0.91, 0.80), spread=math.radians(82))
    add_area("L_GBath_Dry", (8.30, 11.30, H - 0.06), 0.55, 0.55, 92 * mult, (1.0, 0.96, 0.92), spread=math.radians(85))
    add_area("L_GBath_Hall", (10.30, 10.35, H - 0.06), 1.20, 0.35, 55 * mult, (1.0, 0.95, 0.90), spread=math.radians(90))
    add_area("L_GBath_WC", (9.68, 11.85, H - 0.06), 0.40, 0.40, 50 * mult, (1.0, 0.95, 0.90), spread=math.radians(85))
    add_area("L_GBath_Shw", (11.08, 11.85, H - 0.06), 0.45, 0.45, 65 * mult, (1.0, 0.94, 0.86), spread=math.radians(85))
    add_area("L_Kitchen1", (1.60, 11.00, H - 0.06), 0.55, 0.55, 95 * mult, (1.0, 0.97, 0.94), spread=math.radians(92))
    add_area("L_Kitchen2", (3.50, 11.00, H - 0.06), 0.55, 0.55, 95 * mult, (1.0, 0.97, 0.94), spread=math.radians(92))

    # Study, Corridors, Master Suite, Bedrooms
    add_area("L_Study", (9.05, 8.10, H - 0.06), 0.85, 0.85, 80 * mult, (1.0, 0.96, 0.92), spread=math.radians(88))
    add_area("L_Study_RGB", (9.05, 6.75, 0.95), 1.80, 0.12, 22 * mult, (0.25, 0.72, 1.0), rot=(math.radians(-65), 0, 0))
    add_area("L_Master_Bed", (14.20, 3.15, H - 0.06), 1.30, 1.30, 110 * mult, (1.0, 0.89, 0.76), spread=math.radians(88))
    add_area("L_Master_Vanity", (15.85, 3.15, 2.05), 0.40, 0.95, 58 * mult, (1.0, 0.96, 0.92), spread=math.radians(85))
    add_area("L_Closet_Sensor", (13.10, 7.42, 2.42), 0.90, 1.40, 92 * mult, (1.0, 0.82, 0.58), spread=math.radians(110))
    add_area("L_Master_Bath", (15.50, 7.42, H - 0.06), 0.65, 1.05, 78 * mult, (1.0, 0.92, 0.82), spread=math.radians(92))
    add_area("L_Second_Bed", (9.70, 3.45, H - 0.06), 0.95, 0.95, 80 * mult, (1.0, 0.92, 0.84), spread=math.radians(95))
    add_area("L_Guest_Bed", (14.10, 10.70, H - 0.06), 1.00, 1.00, 80 * mult, (1.0, 0.92, 0.84), spread=math.radians(95))
    add_area("L_Corridor", (9.50, 5.68, H - 0.06), 2.60, 0.25, 58 * mult, (1.0, 0.88, 0.72), spread=math.radians(95))

    if not night_mode:
        # Gentle invisible bounce fill (no blown-out highlights, crisp Nishita sun shadows!)
        add_area("SkyFill_Balc", (5.90, 0.35, 1.45), 9.2, 2.1, 48, (1.0, 0.97, 0.93), rot=(math.radians(90), 0, 0), spread=math.radians(120))
        add_area("SkyFill_West", (0.35, 4.15, 1.45), 3.0, 2.0, 38, (1.0, 0.96, 0.92), rot=(math.radians(90), 0, math.radians(-90)), spread=math.radians(120))
        add_area("SkyFill_Master", (14.20, 0.35, 1.45), 3.4, 2.0, 55, (1.0, 0.97, 0.92), rot=(math.radians(90), 0, 0), spread=math.radians(115))


def set_camera(loc, target, lens=22.0):
    cam = bpy.data.objects.get("MainCam")
    if not cam:
        cd = bpy.data.cameras.new("MainCam")
        cam = bpy.data.objects.new("MainCam", cd)
        link_obj(cam, "Cameras")
        bpy.context.scene.camera = cam
    cam.location = Vector(loc)
    direction = Vector(target) - Vector(loc)
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = lens
    cam.data.clip_start = 0.05
    cam.data.clip_end = 250.0
    return cam


def render_shots():
    ceil_obj = bpy.data.objects.get("Ceiling_Slab")
    shots = [
        {"id": "01_cutaway", "file": "01_全屋俯视剖切.png", "loc": (8.3, -9.8, 17.5), "target": (8.3, 6.2, 0.2), "lens": 28.0, "hide_ceiling": True, "night": False},
        {"id": "02_living", "file": "02_客厅落地窗与嵌入式抽拉电视.png", "loc": (1.40, 6.20, 1.38), "target": (6.65, 2.35, 1.08), "lens": 18.0, "hide_ceiling": False, "night": False},
        {"id": "03_foyer_bath", "file": "03_入户玄关与三分离客卫.png", "loc": (6.85, 9.35, 1.44), "target": (6.55, 12.15, 1.15), "lens": 17.5, "hide_ceiling": False, "night": False},
        {"id": "04_kitchen_dining", "file": "04_半开放玻璃厨房与不锈钢餐桌.png", "loc": (6.65, 6.25, 1.42), "target": (2.35, 10.05, 1.08), "lens": 19.5, "hide_ceiling": False, "night": False},
        {"id": "05_master_suite", "file": "05_主卧U形透明感应衣帽间与梳妆台.png", "loc": (13.35, 0.65, 1.40), "target": (14.30, 4.45, 1.12), "lens": 18.0, "hide_ceiling": False, "night": False},
        {"id": "06_closet_mbath", "file": "06_U形茶灰透明衣帽间与无淋浴主卫.png", "loc": (13.10, 5.95, 1.40), "target": (13.10, 8.20, 1.32), "lens": 17.5, "hide_ceiling": False, "night": False},
        {"id": "07_study", "file": "07_书房投影大白墙与电竞区.png", "loc": (7.92, 9.45, 1.40), "target": (9.80, 7.20, 1.12), "lens": 18.0, "hide_ceiling": False, "night": False},
        {"id": "08_living_night", "file": "08_夜间无主灯氛围客厅.png", "loc": (1.40, 6.20, 1.38), "target": (6.65, 2.35, 1.08), "lens": 18.0, "hide_ceiling": False, "night": True},
        {"id": "09_panoramic_balcony", "file": "09_南向全景阳台与客厅一体化视野.png", "loc": (6.95, 0.95, 1.38), "target": (2.15, 2.25, 1.12), "lens": 17.0, "hide_ceiling": False, "night": False},
    ]

    cur_night = False
    for s in shots:
        if ONLY_SHOT and s["id"] != ONLY_SHOT:
            continue
        if s["night"] != cur_night:
            build_lighting(night_mode=s["night"])
            cur_night = s["night"]
        if ceil_obj:
            ceil_obj.hide_render = s["hide_ceiling"]
            ceil_obj.hide_viewport = s["hide_ceiling"]
        set_camera(s["loc"], s["target"], s["lens"])
        out_path = os.path.join(RENDER_DIR, s["file"])
        bpy.context.scene.render.filepath = out_path
        print(f"Rendering [{s['id']}] -> {out_path} ...")
        bpy.ops.render.render(write_still=True)

    if cur_night:
        build_lighting(night_mode=False)
    if ceil_obj:
        ceil_obj.hide_render = False
        ceil_obj.hide_viewport = False
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    print("Saved master Blender scene:", OUT_BLEND)


def main():
    reset_scene()
    build_materials()
    build_architecture()
    build_panoramic_balcony()
    build_living_room()
    build_foyer_and_guest_bath()
    build_kitchen_and_dining()
    build_master_suite_and_bedrooms()
    build_study()
    build_lighting(night_mode=False)
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    render_shots()


if __name__ == "__main__":
    main()

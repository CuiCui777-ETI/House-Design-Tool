import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

// ==================== 全局状态 ====================
let SPEC = null;
let PRESETS = { layouts: [], styles: [], furniture_templates: [] };
let MODELS_CFG = { activeModelId: "local_engine", models: [] };
let SKILLS_DATA = { skills: [] };

let activeLayoutId = "panoramic_south_flagship";
let activeStyleKey = "bauhaus_bw";
let W = 16.6;
let D = 12.8;
let H = 2.85;

let scene, camera, renderer, controls, raycaster, pointer;
let worldGroup = null;
let interactiveMeshes = [];
let CAMERAS = {};

// 当前待发送参考图（多模态以图建模）
let pendingImage = null; // { dataUrl, meta }

const animState = {
  night: false,
  balconyDoorOpen: true,
  tvDrawer: true,
  closetOpen: true,
  studyBlind: false,
  robotPath: false,
  showCeiling: false,
  camLerp: null,
};

const refs = {
  sunLight: null,
  hemiLight: null,
  scatterLights: [],
  emissiveMats: [],
  balconyDoorPanels: [],
  tvDrawerMesh: null,
  closetDoorPivot: null,
  closetLedMat: null,
  closetPointLight: null,
  studyBlindMesh: null,
  studyBlindBaseH: 2.65,
  studyProjMat: null,
  robotPathGroup: null,
  ceilingGroup: null,
  hoveredMesh: null,
  hoveredOrigEmissive: null,
  pinnedMeta: null,
  activeStyle: null,
};

// ==================== 风格色板规范化 ====================
function normalizeStyle(raw) {
  const p = raw?.palette || {};
  const pbr = raw?.pbr || {};
  const lt = raw?.lighting || {};
  return {
    id: raw?.id || raw?.key || "bauhaus_bw",
    name: raw?.name || "现代包豪斯黑白极简",
    subtitle: raw?.subtitle || raw?.badge || "95% 黑白灰 + 5% 原色点缀",
    description: raw?.description || "",
    swatches: Array.isArray(raw?.swatches) && raw.swatches.length
      ? raw.swatches
      : [p.wall || "#F2F2F0", p.metal_frame || p.metal || "#1A1B1E", p.accent_primary || p.accent || "#C9302C"],
    palette: {
      floor_light: p.floor_light || p.floorLight || "#D8D9DA",
      floor_dark: p.floor_dark || p.floorDark || "#3B3E42",
      floor_warm: p.floor_warm || p.floorWarm || "#D5D1C8",
      wall: p.wall || "#F2F2F0",
      wall_accent: p.wall_accent || p.wallAccent || "#1E1F22",
      ceiling: p.ceiling || "#F8F8F6",
      metal_frame: p.metal_frame || p.metal || "#1A1B1E",
      metal_chrome: p.metal_chrome || p.chrome || "#E6E8EC",
      cabinet_light: p.cabinet_light || "#EDEDEB",
      cabinet_dark: p.cabinet_dark || "#1D1E21",
      accent_primary: p.accent_primary || p.accent || "#C9302C",
      accent_secondary: p.accent_secondary || "#1E5AA8",
      accent_tertiary: p.accent_tertiary || "#E2B714",
      glass_tint: p.glass_tint || "#D8E8F0",
      glass_smoked: p.glass_smoked || "#4A433D",
      bg_day: p.bgDay || lt.day_ambient || "#F1F3F6",
      bg_night: p.bgNight || lt.night_ambient || "#0A0C10",
    },
    pbr: {
      floor_roughness: pbr.floor_roughness ?? 0.36,
      floor_metalness: pbr.floor_metalness ?? 0.02,
      wall_roughness: pbr.wall_roughness ?? 0.82,
      wall_metalness: pbr.wall_metalness ?? 0.0,
      frame_roughness: pbr.frame_roughness ?? 0.34,
      frame_metalness: pbr.frame_metalness ?? 0.86,
    },
    lighting: {
      day_sun: lt.day_sun || p.sunColor || "#FFF9F0",
      night_warm: lt.night_warm || "#FFCC88",
      day_ambient: lt.day_ambient || "#F5F7FA",
      night_ambient: lt.night_ambient || "#141923",
      day_kelvin: lt.day_kelvin || p.lightKelvin || 4000,
    },
  };
}

function getStyleByKey(key) {
  const found = (PRESETS.styles || []).find((s) => s.id === key || s.key === key);
  return normalizeStyle(found || (PRESETS.styles && PRESETS.styles[0]) || {});
}

// ==================== 动态计算户型机位 ====================
function isSouthBalconySpec(spec) {
  const bal = (spec?.rooms || []).find((r) => r.id === "r_balcony");
  return Boolean(bal && (bal.rect[2] - bal.rect[0]) > 6.0);
}

function computeCameras(spec) {
  const w = spec?.meta?.dimensions_m?.width || 16.6;
  const d = spec?.meta?.dimensions_m?.depth || 12.8;
  const southBal = isSouthBalconySpec(spec);

  if (southBal) {
    return {
      cutaway: { pos: [w * 0.50, 15.8, 9.6], target: [w * 0.50, 0.3, -d * 0.48] },
      balcony: { pos: [6.95, 1.45, -0.95], target: [2.15, 1.08, -2.35] },
      balcony_panoramic: { pos: [6.95, 1.45, -0.95], target: [2.15, 1.08, -2.35] },
      balcony_laundry: { pos: [2.65, 1.50, -1.55], target: [0.46, 1.15, -0.95] },
      living: { pos: [1.55, 1.54, -6.15], target: [6.45, 1.05, -2.05] },
      foyer: { pos: [6.45, 1.55, -12.35], target: [7.0, 1.0, -9.9] },
      kitchen: { pos: [6.45, 1.55, -7.35], target: [2.35, 1.02, -11.2] },
      dining: { pos: [6.75, 1.52, -5.85], target: [2.6, 0.85, -7.85] },
      master: { pos: [15.55, 1.50, -0.85], target: [13.0, 1.05, -3.4] },
      closet: { pos: [13.10, 1.52, -5.55], target: [13.10, 1.25, -8.3] },
      mbath: { pos: [14.95, 1.52, -6.35], target: [16.08, 0.96, -7.75] },
      study: { pos: [7.95, 1.52, -9.45], target: [9.95, 1.12, -7.35] },
    };
  }
  return {
    cutaway: { pos: [w * 0.50, 14.8, 8.2], target: [w * 0.50, 0.3, -d * 0.50] },
    balcony: { pos: [1.15, 1.58, -4.6], target: [0.95, 0.9, -0.8] },
    balcony_panoramic: { pos: [1.15, 1.58, -4.6], target: [0.95, 0.9, -0.8] },
    balcony_laundry: { pos: [1.35, 1.52, -2.6], target: [0.85, 1.05, -0.54] },
    living: { pos: [2.55, 1.48, -4.55], target: [7.0, 1.05, -1.50] },
    foyer: { pos: [6.45, 1.55, -10.75], target: [7.0, 1.0, -8.35] },
    kitchen: { pos: [6.6, 1.55, -5.1], target: [2.4, 1.0, -9.2] },
    dining: { pos: [6.6, 1.48, -4.2], target: [3.2, 0.65, -6.1] },
    master: { pos: [15.35, 1.48, -0.70], target: [13.2, 1.05, -3.5] },
    closet: { pos: [13.10, 1.50, -4.15], target: [13.10, 1.25, -6.75] },
    mbath: { pos: [15.35, 1.52, -4.15], target: [15.85, 0.95, -6.15] },
    study: { pos: [7.85, 1.52, -7.85], target: [9.95, 1.1, -5.75] },
  };
}

// ==================== 程序化 PBR 纹理 ====================
function shiftHex(hex, delta) {
  const c = new THREE.Color(hex);
  c.r = Math.max(0, Math.min(1, c.r + delta));
  c.g = Math.max(0, Math.min(1, c.g + delta));
  c.b = Math.max(0, Math.min(1, c.b + delta));
  return "#" + c.getHexString();
}

function makeTileTexture(baseHex, groutHex, repeatX, repeatY) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3600; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const a = (Math.random() - 0.5) * 14;
    ctx.fillStyle = a > 0 ? `rgba(255,255,255,${a / 255})` : `rgba(0,0,0,${-a / 255})`;
    ctx.fillRect(x, y, 2 + Math.random() * 4, 2 + Math.random() * 4);
  }
  ctx.strokeStyle = groutHex;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(1, 1, 510, 254);
  ctx.strokeRect(1, 257, 510, 254);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWallTexture(baseHex, styleId) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  if (styleId === "ando_concrete") {
    for (let i = 0; i < 4500; i++) {
      const a = (Math.random() - 0.5) * 20;
      ctx.fillStyle = a > 0 ? `rgba(255,255,255,${a / 255})` : `rgba(0,0,0,${-a / 255})`;
      ctx.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
    }
    ctx.strokeStyle = "rgba(0,0,0,0.16)";
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, 508, 252);
    ctx.strokeRect(2, 258, 508, 252);
    ctx.fillStyle = "rgba(25,28,32,0.38)";
    for (const bx of [86, 256, 426]) {
      for (const by of [64, 192, 320, 448]) {
        ctx.beginPath();
        ctx.arc(bx, by, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (styleId === "cyber_steel") {
    for (let y = 0; y < 512; y += 2) {
      const v = (Math.random() - 0.5) * 16;
      ctx.fillStyle = v > 0 ? `rgba(255,255,255,${v / 255})` : `rgba(0,0,0,${-v / 255})`;
      ctx.fillRect(0, y, 512, 2);
    }
  } else {
    for (let i = 0; i < 2200; i++) {
      const a = (Math.random() - 0.5) * 8;
      ctx.fillStyle = a > 0 ? `rgba(255,255,255,${a / 255})` : `rgba(0,0,0,${-a / 255})`;
      ctx.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1.2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBrushedSteelTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#c8cdd2";
  ctx.fillRect(0, 0, 512, 256);
  for (let y = 0; y < 256; y++) {
    const v = 192 + Math.floor((Math.random() - 0.5) * 24);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(0, y, 512, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBauhausArtTexture(p) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 680;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#f4f3ee";
  ctx.fillRect(0, 0, 512, 680);
  ctx.fillStyle = p.accent_primary || "#c9302c";
  ctx.beginPath();
  ctx.arc(195, 225, 118, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = p.accent_secondary || "#1e5aa8";
  ctx.fillRect(250, 355, 185, 225);
  ctx.fillStyle = p.accent_tertiary || "#e2b714";
  ctx.fillRect(72, 480, 290, 62);
  ctx.fillStyle = "#121315";
  ctx.fillRect(236, 70, 18, 540);
  ctx.fillRect(72, 340, 370, 14);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTvScreenTexture(p) {
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = 360;
  const ctx = c.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 640, 360);
  grad.addColorStop(0, "#12151b");
  grad.addColorStop(1, "#1e2430");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 640, 360);
  ctx.strokeStyle = "rgba(255,255,255,0.16)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(210, 180, 110, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = p.accent_primary || "#c9302c";
  ctx.beginPath();
  ctx.arc(210, 180, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fillRect(360, 110, 180, 10);
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.fillRect(360, 140, 130, 8);
  ctx.fillRect(360, 165, 160, 8);
  ctx.fillStyle = p.accent_secondary || "#1e5aa8";
  ctx.fillRect(360, 210, 90, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeMatLib(styleObj) {
  const p = styleObj.palette;
  const pbr = styleObj.pbr;
  const lt = styleObj.lighting;
  return {
    tile_light: new THREE.MeshStandardMaterial({
      map: makeTileTexture(p.floor_light, shiftHex(p.floor_light, -0.09), 3, 2),
      roughness: pbr.floor_roughness,
      metalness: pbr.floor_metalness,
    }),
    tile_dark: new THREE.MeshStandardMaterial({
      map: makeTileTexture(p.floor_dark, shiftHex(p.floor_dark, -0.07), 2.5, 2),
      roughness: Math.min(0.65, pbr.floor_roughness + 0.08),
      metalness: pbr.floor_metalness + 0.04,
    }),
    tile_warm: new THREE.MeshStandardMaterial({
      map: makeTileTexture(p.floor_warm, shiftHex(p.floor_warm, -0.08), 3, 2),
      roughness: pbr.floor_roughness + 0.04,
      metalness: pbr.floor_metalness,
    }),
    wall_white: new THREE.MeshStandardMaterial({
      map: makeWallTexture(p.wall, styleObj.id),
      roughness: pbr.wall_roughness,
      metalness: pbr.wall_metalness,
    }),
    wall_proj: new THREE.MeshStandardMaterial({ color: 0xfbfbfa, roughness: 0.94 }),
    wall_charcoal: new THREE.MeshStandardMaterial({ color: new THREE.Color(p.wall_accent), roughness: 0.72 }),
    metal_black: new THREE.MeshStandardMaterial({
      color: new THREE.Color(p.metal_frame),
      roughness: pbr.frame_roughness,
      metalness: pbr.frame_metalness,
    }),
    chrome: new THREE.MeshStandardMaterial({
      color: new THREE.Color(p.metal_chrome),
      roughness: 0.08,
      metalness: 0.96,
    }),
    brushed_steel: new THREE.MeshStandardMaterial({
      map: makeBrushedSteelTexture(),
      roughness: 0.24,
      metalness: 0.92,
    }),
    cab_white: new THREE.MeshStandardMaterial({ color: new THREE.Color(p.cabinet_light), roughness: 0.40 }),
    cab_black: new THREE.MeshStandardMaterial({ color: new THREE.Color(p.cabinet_dark), roughness: 0.36 }),
    cab_gray: new THREE.MeshStandardMaterial({ color: 0x52565c, roughness: 0.48 }),
    stone_white: new THREE.MeshStandardMaterial({ color: 0xf3f3f0, roughness: 0.24 }),
    stone_black: new THREE.MeshStandardMaterial({ color: new THREE.Color(p.cabinet_dark), roughness: 0.26 }),
    ceramic: new THREE.MeshStandardMaterial({ color: 0xf8f8f6, roughness: 0.14 }),
    leather_black: new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.44 }),
    fabric_light: new THREE.MeshStandardMaterial({ color: 0xe8e6e1, roughness: 0.90 }),
    fabric_gray: new THREE.MeshStandardMaterial({ color: 0x676b72, roughness: 0.88 }),
    fabric_dark: new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.88 }),
    glass_clear: new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(p.glass_tint),
      transparent: true,
      opacity: 0.22,
      roughness: 0.05,
      metalness: 0.08,
    }),
    glass_frosted: new THREE.MeshPhysicalMaterial({
      color: 0xe4eaee,
      transparent: true,
      opacity: 0.62,
      roughness: 0.48,
    }),
    glass_smoked: new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(p.glass_smoked),
      transparent: true,
      opacity: 0.44,
      roughness: 0.08,
    }),
    glass_reeded: new THREE.MeshPhysicalMaterial({
      color: 0xdce4e8,
      transparent: true,
      opacity: 0.46,
      roughness: 0.22,
    }),
    mirror: new THREE.MeshStandardMaterial({ color: 0xe8edf2, roughness: 0.04, metalness: 0.98 }),
    bauhaus_red: new THREE.MeshStandardMaterial({ color: new THREE.Color(p.accent_primary), roughness: 0.45 }),
    bauhaus_blue: new THREE.MeshStandardMaterial({ color: new THREE.Color(p.accent_secondary), roughness: 0.45 }),
    bauhaus_yellow: new THREE.MeshStandardMaterial({ color: new THREE.Color(p.accent_tertiary), roughness: 0.45 }),
    art_bauhaus: new THREE.MeshStandardMaterial({ map: makeBauhausArtTexture(p), roughness: 0.72 }),
    plant_leaf: new THREE.MeshStandardMaterial({ color: 0x425b43, roughness: 0.78 }),
    plant_leaf_light: new THREE.MeshStandardMaterial({ color: 0x567054, roughness: 0.80 }),
    plant_trunk: new THREE.MeshStandardMaterial({ color: 0x5c4b3c, roughness: 0.88 }),
    led_warm: new THREE.MeshStandardMaterial({
      color: new THREE.Color(lt.night_warm),
      emissive: new THREE.Color(lt.night_warm),
      emissiveIntensity: 1.5,
    }),
    led_neutral: new THREE.MeshStandardMaterial({
      color: 0xfffaf0,
      emissive: 0xfff2dc,
      emissiveIntensity: 1.6,
    }),
    led_cyan: new THREE.MeshStandardMaterial({
      color: 0x5cc8ff,
      emissive: 0x2ea8ff,
      emissiveIntensity: 1.5,
    }),
    screen_tv: new THREE.MeshStandardMaterial({
      map: makeTvScreenTexture(p),
      emissive: 0x243044,
      emissiveIntensity: 0.35,
      roughness: 0.14,
    }),
  };
}

// ==================== Three.js 初始化与几何辅助 ====================
function initThree() {
  const host = document.getElementById("threeContainer");
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf1f3f6);

  camera = new THREE.PerspectiveCamera(45, host.clientWidth / host.clientHeight, 0.08, 160);

  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setSize(host.clientWidth, host.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  host.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.maxPolarAngle = Math.PI / 2 - 0.02;

  raycaster = new THREE.Raycaster();
  pointer = new THREE.Vector2(-99, -99);

  refs.hemiLight = new THREE.HemisphereLight(0xffffff, 0x52565e, 1.08);
  scene.add(refs.hemiLight);

  refs.sunLight = new THREE.DirectionalLight(0xfff7ea, 1.50);
  refs.sunLight.position.set(11, 16, 13);
  refs.sunLight.castShadow = true;
  refs.sunLight.shadow.mapSize.set(2048, 2048);
  refs.sunLight.shadow.camera.left = -20;
  refs.sunLight.shadow.camera.right = 20;
  refs.sunLight.shadow.camera.top = 20;
  refs.sunLight.shadow.camera.bottom = -20;
  refs.sunLight.shadow.bias = -0.0005;
  scene.add(refs.sunLight);

  rebuildScene(SPEC, activeStyleKey, true);
  bindThreeEvents(host);

  window.addEventListener("resize", () => {
    if (!host.clientWidth || !host.clientHeight) return;
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(host.clientWidth, host.clientHeight);
  });

  animate();
}

function registerInteractive(obj, meta) {
  obj.traverse((child) => {
    if (child.isMesh) {
      child.userData.meta = meta;
      interactiveMeshes.push(child);
    }
  });
}

function box(w, h, d, mat, pos, parent, rotY = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.005, w), Math.max(0.005, h), Math.max(0.005, d)), mat);
  m.position.set(pos[0], pos[1], pos[2]);
  m.rotation.y = rotY;
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function cyl(r, h, mat, pos, parent, rotX = 0, rotZ = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(Math.max(0.004, r), Math.max(0.004, r), Math.max(0.005, h), 20), mat);
  m.position.set(pos[0], pos[1], pos[2]);
  m.rotation.set(rotX, 0, rotZ);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function sphere(r, mat, pos, parent, scaleY = 1) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.01, r), 16, 14), mat);
  m.position.set(pos[0], pos[1], pos[2]);
  m.scale.y = scaleY;
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function disposeGroup(group) {
  if (!group) return;
  group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (m.map) m.map.dispose();
        m.dispose();
      });
    }
  });
}

// ==================== 完全数据驱动的热重建 3D 引擎 ====================
function rebuildScene(spec, styleKey = activeStyleKey, resetCamera = false) {
  if (!spec || !scene) return;
  SPEC = spec;
  activeStyleKey = styleKey || activeStyleKey || "bauhaus_bw";
  W = spec.meta?.dimensions_m?.width || 16.6;
  D = spec.meta?.dimensions_m?.depth || 12.8;
  H = spec.meta?.dimensions_m?.ceiling_height || 2.85;
  CAMERAS = computeCameras(spec);

  const styleObj = getStyleByKey(activeStyleKey);
  refs.activeStyle = styleObj;

  if (worldGroup) {
    scene.remove(worldGroup);
    disposeGroup(worldGroup);
  }
  worldGroup = new THREE.Group();
  scene.add(worldGroup);

  interactiveMeshes = [];
  refs.scatterLights = [];
  refs.emissiveMats = [];
  refs.balconyDoorPanels = [];
  refs.tvDrawerMesh = null;
  refs.closetDoorPivot = null;
  refs.closetLedMat = null;
  refs.closetPointLight = null;
  refs.studyBlindMesh = null;
  refs.studyProjMat = null;
  refs.robotPathGroup = null;
  refs.ceilingGroup = null;
  refs.hoveredMesh = null;

  const M = makeMatLib(styleObj);
  refs.emissiveMats = [M.led_warm, M.led_neutral, M.led_cyan];

  // 更新光照色调
  refs.sunLight.color.set(styleObj.lighting.day_sun);

  // 0) 建筑底板 + 室外南向柔和天际线露台与极简远景剪影
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(W + 0.6, 0.16, D + 0.6),
    new THREE.MeshStandardMaterial({ color: 0x22252b, roughness: 0.85 })
  );
  plinth.position.set(W / 2, -0.10, -D / 2);
  plinth.receiveShadow = true;
  worldGroup.add(plinth);

  buildExteriorSkyline(worldGroup, M, isSouthBalconySpec(spec));

  // 1) 房间地面大砖
  const floorMap = { tile_light_matte: M.tile_light, tile_dark_matte: M.tile_dark, tile_warm_matte: M.tile_warm };
  for (const r of spec.rooms || []) {
    const [x0, y0, x1, y1] = r.rect;
    const mat = (floorMap[r.floor_type] || M.tile_light).clone();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.04, y1 - y0), mat);
    mesh.position.set((x0 + x1) / 2, -0.02, -(y0 + y1) / 2);
    mesh.receiveShadow = true;
    worldGroup.add(mesh);
    registerInteractive(mesh, {
      id: r.id,
      kind: "room",
      tag: `${r.zone || "功能区"} · ${r.area_m2}㎡`,
      name: `${r.name}（哑光大砖通铺）`,
      ...(r.annotations || {}),
    });
  }

  // 2) 墙体、全景落地玻璃幕墙、可开合口袋折叠门、电动遮光卷帘
  for (const w of spec.walls || []) {
    if (w.kind === "screen_bauhaus") continue;
    buildWall3D(w, spec.openings || [], M);
  }

  // 3) 数据驱动参数化家具与自定义生成家具
  for (const f of spec.furniture || []) {
    buildFurniture3D(f, M);
  }

  // 4) 平顶无主灯吊顶 + 磁吸轨道 + 散灯点光源
  refs.ceilingGroup = new THREE.Group();
  const ceilSlab = new THREE.Mesh(
    new THREE.BoxGeometry(W, 0.06, D),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(styleObj.palette.ceiling), roughness: 0.9, side: THREE.DoubleSide })
  );
  ceilSlab.position.set(W / 2, H + 0.03, -D / 2);
  refs.ceilingGroup.add(ceilSlab);
  const trackY = isSouthBalconySpec(spec) ? -3.6 : -2.35;
  for (const tx of [2.95, 5.45]) {
    box(0.055, 0.035, 3.8, M.metal_black, [tx, H - 0.018, trackY], refs.ceilingGroup);
  }
  refs.ceilingGroup.visible = animState.showCeiling;
  worldGroup.add(refs.ceilingGroup);

  for (const l of spec.lighting || []) {
    const pt = new THREE.PointLight(
      l.kelvin <= 3200 ? new THREE.Color(styleObj.lighting.night_warm) : 0xfff5e4,
      animState.night ? 1.55 : 0.34,
      7.4,
      1.6
    );
    pt.position.set(l.pos[0], Math.min(H - 0.10, (l.pos[2] || H) - 0.12), -l.pos[1]);
    worldGroup.add(pt);
    refs.scatterLights.push(pt);
  }

  // 5) 智能家居点位
  for (const sm of spec.smart_devices || []) {
    const pin = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 16, 16),
      new THREE.MeshStandardMaterial({ color: 0x0071e3, emissive: 0x0ea5e9, emissiveIntensity: 1.25 })
    );
    pin.position.set(sm.pos[0], sm.pos[2] || 1.35, -sm.pos[1]);
    worldGroup.add(pin);
    registerInteractive(pin, {
      id: sm.id,
      kind: "smart",
      tag: "智能家居点位",
      name: sm.name,
      material: "暗装极简智能模块（接入手机 App 全屋同步）",
      texture: "齐平隐身面板",
      acoustics: "静音低功耗",
      clearance: "零遮挡室内动线",
      smart_home: sm.note,
      design_note: sm.note,
    });
  }

  // 6) 动态扫地机通道覆盖层
  buildRobotPathOverlay(spec);

  // 更新 HUD 坐标栏、房间下拉框与视角标签
  updateHudSubtitle();
  populateRoomSelect();
  const balBtn = document.querySelector('.cam-pill[data-cam="balcony"]');
  if (balBtn) balBtn.textContent = isSouthBalconySpec(spec) ? "南向全景大阳台" : "西侧家政大阳台";

  if (resetCamera) {
    const c = CAMERAS.cutaway;
    camera.position.set(...c.pos);
    controls.target.set(...c.target);
    controls.update();
  }
}

function buildExteriorSkyline(parent, M, hasSouthBalcony) {
  const extGroup = new THREE.Group();
  // 南向悬挑观景露台沿口（Z > 0 即建筑 Y < 0）
  const deckDepth = hasSouthBalcony ? 2.2 : 1.4;
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x3b3f47, roughness: 0.72 });
  box(W + 1.4, 0.10, deckDepth, deckMat, [W / 2, -0.07, deckDepth / 2 + 0.15], extGroup);

  // 露台边缘极简无框玻璃栏板与绿篱花槽
  if (hasSouthBalcony) {
    box(11.6, 0.36, 0.42, M.metal_black, [5.9, 0.14, 1.85], extGroup);
    for (let x = 0.6; x <= 11.2; x += 0.95) {
      sphere(0.32 + (Math.sin(x * 2.1) * 0.06), M.plant_leaf, [x, 0.48, 1.85], extGroup, 0.85);
    }
  }

  // 远景柔和现代建筑天际线剪影（高空大平层开阔纵深感，不遮挡操作）
  const skyMat1 = new THREE.MeshStandardMaterial({ color: 0xcbd2dc, roughness: 0.9, transparent: true, opacity: 0.48 });
  const skyMat2 = new THREE.MeshStandardMaterial({ color: 0x9aa4b2, roughness: 0.92, transparent: true, opacity: 0.34 });
  const towers = [
    [-4.5, 4.8, 14.5, 3.2, 2.2],
    [1.8, 3.6, 17.5, 2.8, 2.4],
    [6.4, 5.4, 19.5, 3.6, 2.6],
    [12.2, 4.2, 16.0, 3.0, 2.2],
    [18.8, 6.2, 18.0, 3.8, 2.6],
  ];
  towers.forEach(([x, h, z, w, d], i) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), i % 2 === 0 ? skyMat1 : skyMat2);
    m.position.set(x, h / 2 - 2.6, z);
    extGroup.add(m);
  });

  parent.add(extGroup);
}

function buildWall3D(w, openings, M) {
  const g = new THREE.Group();
  const [ax, ay] = w.a;
  const [bx, by] = w.b;
  const dx = bx - ax, dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len < 0.01) return;
  const ux = dx / len, uy = dy / len;
  const angle = Math.atan2(dy, dx);

  const cuts = openings
    .filter((o) => o.wall === w.id)
    .map((o) => {
      const s = (o.pos[0] - ax) * ux + (o.pos[1] - ay) * uy;
      return {
        s0: Math.max(0.03, s - o.w / 2),
        s1: Math.min(len - 0.03, s + o.w / 2),
        z0: o.sill || 0,
        z1: Math.min(H, (o.sill || 0) + o.h),
        op: o,
      };
    })
    .sort((a, b) => a.s0 - b.s0);

  const isPocketWall = w.kind === "glass_pocket";
  const isGlassWall = ["glass_kitchen", "glass_study", "glass_sliding", "frosted_glass", "glass_pocket"].includes(w.kind);
  const wallMat =
    w.kind === "projection_wall"
      ? M.wall_proj
      : isGlassWall
      ? w.kind === "frosted_glass"
        ? M.glass_frosted
        : M.glass_clear
      : M.wall_white;

  const addSeg = (s0, s1, z0, z1, mat, thick = w.t) => {
    const sl = s1 - s0, sh = z1 - z0;
    if (sl < 0.008 || sh < 0.008) return null;
    const sm = (s0 + s1) / 2;
    return box(sl, sh, thick, mat, [ax + ux * sm, (z0 + z1) / 2, -(ay + uy * sm)], g, angle);
  };

  if (isPocketWall) {
    // 客厅-南阳台 6.2m 全隐藏无下轨口袋折叠玻璃门
    addSeg(0, len, H - 0.10, H, M.metal_black, w.t + 0.03);
    addSeg(0, 0.06, 0, H, M.metal_black, w.t + 0.03);
    addSeg(len - 0.06, len, 0, H, M.metal_black, w.t + 0.03);

    const cut = cuts[0] || { s0: 0.06, s1: len - 0.06, z0: 0, z1: H - 0.10 };
    if (cut.s0 > 0.08) addSeg(0.06, cut.s0, 0, H - 0.10, M.wall_white, w.t);
    if (cut.s1 < len - 0.08) addSeg(cut.s1, len - 0.06, 0, H - 0.10, M.wall_white, w.t);

    const span = cut.s1 - cut.s0;
    const leafCount = 4;
    const leafW = span / leafCount;
    const leafH = cut.z1 - 0.02;

    for (let i = 0; i < leafCount; i++) {
      const panel = new THREE.Group();
      box(leafW - 0.03, leafH - 0.06, 0.022, M.glass_clear, [0, leafH / 2 + 0.01, 0], panel);
      box(leafW, 0.035, 0.045, M.metal_black, [0, leafH, 0], panel);
      box(leafW, 0.025, 0.045, M.metal_black, [0, 0.02, 0], panel);
      box(0.032, leafH, 0.045, M.metal_black, [-leafW / 2 + 0.016, leafH / 2 + 0.01, 0], panel);
      box(0.032, leafH, 0.045, M.metal_black, [leafW / 2 - 0.016, leafH / 2 + 0.01, 0], panel);
      panel.rotation.y = angle;

      const closedS = cut.s0 + (i + 0.5) * leafW;
      // 左侧 2 扇收进左口袋，右侧 2 扇收进右口袋
      const openS = i < 2 ? cut.s0 + 0.22 + i * 0.14 : cut.s1 - 0.22 - (3 - i) * 0.14;
      const curS = animState.balconyDoorOpen ? openS : closedS;
      panel.position.set(ax + ux * curS, 0, -(ay + uy * curS));
      panel.scale.x = animState.balconyDoorOpen ? 0.24 : 1.0;
      g.add(panel);
      refs.balconyDoorPanels.push({ panel, ax, ay, ux, uy, openS, closedS, curS });
    }
  } else if (isGlassWall) {
    addSeg(0, len, H - 0.06, H, M.metal_black, w.t);
    let cur = 0;
    for (const c of cuts) {
      if (c.s0 > cur + 0.02) {
        addSeg(cur, c.s0, 0.04, H - 0.06, wallMat, 0.018);
        addSeg(cur, c.s0, 0, 0.04, M.metal_black, w.t);
      }
      addSeg(c.s0 - 0.02, c.s0 + 0.02, 0, c.z1, M.metal_black, w.t);
      addSeg(c.s1 - 0.02, c.s1 + 0.02, 0, c.z1, M.metal_black, w.t);
      if (c.op.type === "door_frosted") {
        addSeg(c.s0 + 0.02, c.s1 - 0.02, 0.02, c.z1 - 0.02, M.glass_frosted, 0.016);
      }
      cur = c.s1;
    }
    if (len > cur + 0.02) {
      addSeg(cur, len, 0.04, H - 0.06, wallMat, 0.018);
      addSeg(cur, len, 0, 0.04, M.metal_black, w.t);
    }
    if (w.kind === "glass_study") {
      addSeg(0.04, len - 0.04, H - 0.14, H - 0.04, M.cab_black, 0.14);
      const blindH = H - 0.16;
      refs.studyBlindBaseH = blindH;
      const blind = new THREE.Mesh(
        new THREE.BoxGeometry(len - 0.1, blindH, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.92 })
      );
      blind.position.set(ax + ux * (len / 2), H - 0.16, -(ay + uy * (len / 2)));
      blind.rotation.y = angle;
      blind.scale.y = animState.studyBlind ? 1.0 : 0.02;
      g.add(blind);
      refs.studyBlindMesh = blind;
    }
  } else {
    let cur = 0;
    for (const c of cuts) {
      if (c.s0 > cur + 0.01) addSeg(cur, c.s0, 0, H, wallMat);
      if (c.z0 > 0.01) addSeg(c.s0, c.s1, 0, c.z0, wallMat);
      if (c.z1 < H - 0.01) addSeg(c.s0, c.s1, c.z1, H, wallMat);
      addSeg(c.s0, c.s0 + 0.035, c.z0, c.z1, M.metal_black, w.t + 0.02);
      addSeg(c.s1 - 0.035, c.s1, c.z0, c.z1, M.metal_black, w.t + 0.02);
      addSeg(c.s0, c.s1, c.z1 - 0.035, c.z1, M.metal_black, w.t + 0.02);

      if (c.op.type === "window" || c.op.type === "window_floor") {
        addSeg(c.s0, c.s1, c.z0, c.z0 + 0.035, M.metal_black, w.t + 0.02);
        addSeg(c.s0 + 0.035, c.s1 - 0.035, c.z0 + 0.035, c.z1 - 0.035, M.glass_clear, 0.02);
        // 超宽全景幕墙增加极窄 28mm 哑黑建筑竖梃 + 窗帘盒 3000K 洗帘灯带
        const winSpan = c.s1 - c.s0;
        if (winSpan > 3.2) {
          const bays = Math.max(2, Math.round(winSpan / 2.5));
          for (let k = 1; k < bays; k++) {
            const ms = c.s0 + (winSpan * k) / bays;
            addSeg(ms - 0.015, ms + 0.015, c.z0 + 0.03, c.z1 - 0.03, M.metal_black, w.t * 0.7);
          }
          addSeg(c.s0 + 0.1, c.s1 - 0.1, c.z1 - 0.06, c.z1 - 0.035, M.led_warm, 0.03);
        }
      } else if (c.op.type === "door_entry") {
        addSeg(c.s0 + 0.04, c.s1 - 0.04, 0.01, c.z1 - 0.04, M.cab_black, 0.06);
      }
      cur = c.s1;
    }
    if (len > cur + 0.01) addSeg(cur, len, 0, H, wallMat);
  }

  worldGroup.add(g);
  registerInteractive(g, {
    id: w.id,
    kind: "wall",
    tag: isPocketWall ? "全景口袋折叠门" : isGlassWall ? "建筑玻璃隔断" : "建筑墙体",
    name: w.name,
    material: w.material,
    texture: isPocketWall ? "超白三玻无下轨口袋折叠系统" : isGlassWall ? "极窄黑框建筑玻璃" : "哑光微肌理环保墙面",
    acoustics: w.acoustics,
    clearance: isPocketWall ? "6.2m 全开启完全收入两侧口袋，零下轨地面平齐，扫地机畅通无阻" : isGlassWall ? "无下轨零高差，扫地机顺畅通行" : "极简暗装踢脚收口",
    smart_home: w.kind === "glass_study" ? "顶槽暗藏电动全遮光卷帘，一键联动暗房投影" : isPocketWall ? "联动空调与智能场景，开合一键切换" : "内埋强弱电与零火智能管线",
    design_note: w.design_note || w.acoustics,
  });
}

// ==================== 数据驱动 3D 家具生成器（支持全部内置与 AI 自定义） ====================
function buildFurniture3D(f, M) {
  const g = new THREE.Group();
  const [px, py, pz = 0] = f.pos || [W / 2, D / 2, 0];
  const [sx, sy, sz] = f.size || [1.0, 0.8, 0.75];
  g.position.set(px, 0, -py);
  g.rotation.y = THREE.MathUtils.degToRad(f.rot || 0);

  const kind = f.kind || f.id || "generic";
  const customMat = f.color
    ? new THREE.MeshStandardMaterial({
        color: new THREE.Color(f.color),
        roughness: /不锈钢|金属|镀铬/.test(f.material || "") ? 0.25 : /皮|布|织/.test(f.material || "") ? 0.65 : 0.44,
        metalness: /不锈钢|金属|镀铬/.test(f.material || "") ? 0.85 : 0.08,
      })
    : M.cab_black;

  switch (kind) {
    case "stacked_washer_dryer": {
      // 阳台西端隐形立式叠放洗烘塔 + 半开展示口袋门 + 窄缝清洁柜
      const bodyW = Math.min(sx, 0.66);
      const washD = Math.min(sy * 0.48, 0.66);
      const offZ = -sy * 0.18;
      // 外壳框架
      box(bodyW, sz, sy, M.cab_black, [0, sz / 2, 0], g);
      // 下置滚筒洗衣机 + 烟熏玻璃圆舷窗（朝东 +X）
      box(0.03, 0.84, washD, M.cab_gray, [bodyW / 2 + 0.006, 0.46, offZ], g);
      cyl(0.22, 0.04, M.glass_smoked, [bodyW / 2 + 0.022, 0.47, offZ], g, 0, Math.PI / 2);
      cyl(0.24, 0.02, M.chrome, [bodyW / 2 + 0.015, 0.47, offZ], g, 0, Math.PI / 2);
      // 中置抽拉叠衣板
      box(0.06, 0.04, washD, M.stone_white, [bodyW / 2 + 0.02, 0.92, offZ], g);
      // 上置热泵烘干机 + 圆舷窗
      box(0.03, 0.84, washD, M.cab_gray, [bodyW / 2 + 0.006, 1.38, offZ], g);
      cyl(0.22, 0.04, M.glass_smoked, [bodyW / 2 + 0.022, 1.39, offZ], g, 0, Math.PI / 2);
      cyl(0.24, 0.02, M.chrome, [bodyW / 2 + 0.015, 1.39, offZ], g, 0, Math.PI / 2);
      // 侧边哑白窄缝家政清洁柜
      const sideD = sy - washD - 0.08;
      if (sideD > 0.25) {
        box(bodyW - 0.02, sz - 0.06, sideD, M.cab_white, [0.02, sz / 2, sy / 2 - sideD / 2 - 0.02], g);
      }
      // 顶部储物区 + 底部氛围微光
      box(0.03, 0.02, sy - 0.06, M.led_warm, [bodyW / 2 + 0.01, 0.06, 0], g);
      break;
    }

    case "utility_cabinet": {
      // 阳台东端通顶无拉手杂物收纳柜
      box(sx, sz, sy, M.cab_white, [0, sz / 2, 0], g);
      // 细腻竖向门缝与极简黑色收边
      box(0.012, sz - 0.04, 0.012, M.metal_black, [-sx / 2 - 0.004, sz / 2, 0], g);
      box(sx + 0.01, 0.03, sy + 0.01, M.metal_black, [0, sz - 0.015, 0], g);
      box(0.025, 0.018, sy - 0.08, M.led_warm, [-sx / 2 - 0.005, 0.05, 0], g);
      break;
    }

    case "lounge_chair": {
      // 包豪斯镀铬低矮休闲躺椅
      const seatMat = f.custom && f.color ? customMat : M.leather_black;
      const w = sx, d = sy;
      box(w * 0.84, 0.07, d * 0.60, seatMat, [0, 0.34, d * 0.06], g);
      const back = box(w * 0.84, 0.44, 0.07, seatMat, [0, 0.54, -d * 0.26], g);
      back.rotation.x = -0.26;
      for (const lx of [-w * 0.42, w * 0.42]) {
        cyl(0.014, 0.56, M.chrome, [lx, 0.28, d * 0.30], g);
        cyl(0.014, 0.62, M.chrome, [lx, 0.31, -d * 0.30], g);
        box(0.024, 0.024, d * 0.66, M.chrome, [lx, 0.02, 0], g);
        box(0.045, 0.028, d * 0.62, seatMat, [lx, 0.56, 0], g);
      }
      break;
    }

    case "side_table": {
      const r = Math.min(sx, sy) / 2;
      cyl(r, 0.03, M.stone_black, [0, sz - 0.015, 0], g);
      cyl(0.018, sz - 0.04, M.chrome, [0, sz / 2 - 0.01, 0], g);
      cyl(r * 0.72, 0.02, M.metal_black, [0, 0.01, 0], g);
      break;
    }

    case "olive_plant":
    case "sculptural_plant": {
      const potR = Math.min(sx, sy) * 0.36;
      const potH = Math.min(0.46, sz * 0.24);
      cyl(potR, potH, M.cab_black, [0, potH / 2, 0], g);
      cyl(potR * 0.88, 0.03, M.stone_black, [0, potH - 0.01, 0], g);
      // 雕塑感主干与分叉枝条
      const trunkH = sz * 0.62;
      cyl(0.026, trunkH, M.plant_trunk, [0, potH + trunkH / 2 - 0.04, 0], g, 0.05, 0.04);
      cyl(0.016, trunkH * 0.52, M.plant_trunk, [0.11, potH + trunkH * 0.68, 0.06], g, 0.22, -0.35);
      cyl(0.015, trunkH * 0.48, M.plant_trunk, [-0.10, potH + trunkH * 0.62, -0.07], g, -0.20, 0.32);
      // 错落自然橄榄树冠层
      const topY = sz * 0.78;
      const crownOffsets = [
        [0, topY, 0, 0.26, M.plant_leaf],
        [0.19, topY - 0.14, 0.11, 0.20, M.plant_leaf_light],
        [-0.18, topY - 0.10, -0.10, 0.21, M.plant_leaf],
        [0.08, topY + 0.16, -0.10, 0.18, M.plant_leaf_light],
        [-0.12, topY + 0.08, 0.15, 0.17, M.plant_leaf],
      ];
      for (const [cx, cy, cz, cr, cm] of crownOffsets) {
        sphere(cr * Math.min(1.2, sz / 1.8), cm, [cx, cy, cz], g, 0.78);
      }
      break;
    }

    case "rug": {
      box(sx, 0.008, sy, M.fabric_dark, [0, 0.004, 0], g);
      box(sx * 0.86, 0.003, sy * 0.09, M.cab_white, [0, 0.009, 0], g);
      break;
    }

    case "shoe_cabinet": {
      const clearZ = Math.max(0.18, pz || 0.20);
      box(sx, 0.80, sy, M.cab_white, [0, clearZ + 0.40, 0], g);
      box(sx + 0.01, 0.04, sy, M.stone_black, [0, clearZ + 0.82, 0], g);
      box(sx, 0.80, sy, M.cab_white, [0, clearZ + 2.12, 0], g);
      box(0.03, 0.90, sy, M.cab_black, [-sx / 2 + 0.02, clearZ + 1.28, 0], g);
      box(0.14, 0.66, 0.24, M.fabric_dark, [0.02, clearZ + 1.26, -sy * 0.30], g);
      box(0.14, 0.60, 0.22, M.fabric_gray, [0.02, clearZ + 1.29, -sy * 0.16], g);
      box(0.16, 0.26, 0.30, M.leather_black, [0.04, clearZ + 0.97, sy * 0.22], g);
      for (const dy of [-0.65, -0.30, 0.20, 0.55]) {
        box(0.26, 0.09, 0.10, dy < 0 ? M.cab_black : M.cab_white, [0.04, 0.045, dy], g);
      }
      box(0.03, 0.015, sy - 0.06, M.led_warm, [0.05, clearZ - 0.005, 0], g);
      break;
    }

    case "bauhaus_screen": {
      const clearZ = Math.max(0.15, pz || 0.15);
      for (let i = 0; i < 5; i++) {
        const x = -sx / 2 + (sx * i) / 4;
        box(0.028, sz, sy, M.metal_black, [x, clearZ + sz / 2, 0], g);
      }
      for (const h of [clearZ, clearZ + 0.78, clearZ + 1.42, clearZ + 2.04, clearZ + sz]) {
        box(sx, 0.025, sy, M.metal_black, [0, h, 0], g);
      }
      box(sx * 0.46, 1.24, 0.016, M.glass_reeded, [-sx * 0.24, clearZ + 1.40, 0], g);
      box(sx * 0.46, 0.60, 0.016, M.glass_reeded, [sx * 0.24, clearZ + 1.72, 0], g);
      cyl(0.06, 0.20, M.bauhaus_yellow, [sx * 0.12, clearZ + 0.90, 0], g);
      break;
    }

    case "vanity_mirror": {
      const alongX = sx >= sy;
      const clearZ = Math.max(0.16, pz || 0.18);
      box(sx, 0.66, sy, M.cab_black, [0, clearZ + 0.33, 0], g);
      box(sx + 0.02, 0.035, sy + 0.02, M.stone_white, [0, clearZ + 0.68, 0], g);
      if (alongX) {
        box(Math.min(0.58, sx * 0.5), 0.02, Math.min(0.36, sy * 0.72), M.ceramic, [0, clearZ + 0.70, 0], g);
        box(sx, 1.04, 0.18, M.cab_black, [0, 1.70, -sy / 2 + 0.10], g);
        box(sx * 0.82, 0.98, 0.02, M.mirror, [-sx * 0.05, 1.70, -sy / 2 + 0.20], g);
        box(sx - 0.04, 0.018, 0.02, M.led_neutral, [0, 1.16, -sy / 2 + 0.18], g);
      } else {
        box(Math.min(0.36, sx * 0.72), 0.02, Math.min(0.58, sy * 0.5), M.ceramic, [0, clearZ + 0.70, 0], g);
        box(0.08, 0.98, sy * 0.94, M.mirror, [sx / 2 - 0.02, 1.66, 0], g);
        box(0.02, 1.02, sy * 0.96, M.led_warm, [sx / 2 + 0.02, 1.66, 0], g);
      }
      break;
    }

    case "squat_toilet": {
      box(sx, 0.03, sy, M.ceramic, [0, 0.015, 0], g);
      box(sx * 0.45, 0.02, sy * 0.65, M.cab_gray, [0, 0.022, 0], g);
      box(0.24, 0.16, 0.025, M.metal_black, [0, 1.15, -sy / 2 - 0.26], g);
      break;
    }

    case "shower_niche": {
      cyl(0.016, 1.35, M.metal_black, [0, 1.55, 0], g);
      cyl(0.15, 0.02, M.metal_black, [-0.26, 2.25, 0], g);
      box(0.14, 0.36, 0.74, M.metal_black, [0.05, 1.25, 0], g);
      box(0.03, 0.015, 0.70, M.led_warm, [0.02, 1.41, 0], g);
      cyl(0.036, 0.20, M.cab_white, [0.02, 1.18, 0.18], g);
      cyl(0.038, 0.22, M.cab_black, [0.02, 1.19, 0], g);
      cyl(0.034, 0.18, M.cab_gray, [0.02, 1.17, -0.18], g);
      break;
    }

    case "embedded_tv_cabinet": {
      const clearZ = Math.max(0.15, pz || 0.15);
      // 98 寸纯平嵌入大电视 + 极简包豪斯画廊屏保（紧贴背墙西表面 x=7.52，无墙体遮挡）
      box(0.04, 1.26, Math.min(2.22, sy * 0.82), M.metal_black, [sx / 2 - 0.11, 1.42, 0], g);
      box(0.015, 1.20, Math.min(2.16, sy * 0.80), M.screen_tv, [sx / 2 - 0.135, 1.42, 0], g);
      // 150mm 悬空隐藏式抽拉电视柜主体
      box(sx, 0.32, sy, M.cab_black, [0, clearZ + 0.16, 0], g);
      const pullout = new THREE.Group();
      box(sx * 0.86, 0.24, Math.min(1.02, sy * 0.38), M.cab_gray, [0, clearZ + 0.16, 0], pullout);
      box(0.03, 0.28, Math.min(1.04, sy * 0.39), M.cab_black, [-sx * 0.43, clearZ + 0.16, 0], pullout);
      pullout.position.x = animState.tvDrawer ? -0.28 : 0.0;
      g.add(pullout);
      refs.tvDrawerMesh = pullout;
      box(0.04, 0.015, sy - 0.08, M.led_warm, [0.02, clearZ - 0.005, 0], g);
      break;
    }

    case "low_sofa": {
      const seatMat = f.custom && f.color ? customMat : M.leather_black;
      const alongZ = sy >= sx;
      const len = alongZ ? sy : sx;
      const dep = alongZ ? sx : sy;
      const sub = new THREE.Group();
      if (!alongZ) sub.rotation.y = Math.PI / 2;
      box(dep, 0.12, len, seatMat, [0, 0.21, 0], sub);
      for (const lx of [-dep * 0.42, dep * 0.42]) {
        for (const lz of [-len * 0.45, 0, len * 0.45]) cyl(0.015, 0.15, M.chrome, [lx, 0.075, lz], sub);
      }
      const segs = Math.max(2, Math.round(len / 0.95));
      for (let i = 0; i < segs; i++) {
        const cz = -len / 2 + (len / segs) * (i + 0.5);
        box(dep * 0.85, 0.14, len / segs - 0.04, seatMat, [0.05, 0.33, cz], sub);
      }
      box(0.20, 0.42, len, seatMat, [-dep * 0.39, 0.47, 0], sub);
      box(dep * 0.98, 0.30, 0.16, seatMat, [0, 0.41, -len / 2 + 0.08], sub);
      box(dep * 0.98, 0.30, 0.16, seatMat, [0, 0.41, len / 2 - 0.08], sub);
      box(0.14, 0.32, 0.42, M.fabric_light, [-dep * 0.22, 0.50, -len * 0.30], sub);
      box(0.12, 0.28, 0.36, M.bauhaus_red, [-dep * 0.20, 0.48, len * 0.08], sub);
      g.add(sub);
      break;
    }

    case "wassily_chair": {
      const seatMat = f.custom && f.color ? customMat : M.leather_black;
      box(0.54, 0.03, 0.52, seatMat, [0, 0.37, 0], g);
      box(0.03, 0.26, 0.52, seatMat, [-0.22, 0.58, 0], g);
      for (const dz of [-0.28, 0.28]) {
        box(0.58, 0.025, 0.07, seatMat, [0, 0.56, dz], g);
        cyl(0.013, 0.58, M.chrome, [0.24, 0.29, dz], g);
        cyl(0.013, 0.72, M.chrome, [-0.24, 0.36, dz], g);
        box(0.54, 0.022, 0.022, M.chrome, [0, 0.02, dz], g);
      }
      break;
    }

    case "coffee_table": {
      const topMat = f.custom && f.color ? customMat : M.stone_black;
      box(sx, 0.045, sy, topMat, [0, sz - 0.02, 0], g);
      for (const lx of [-sx * 0.42, sx * 0.42]) {
        for (const lz of [-sy * 0.42, sy * 0.42]) cyl(0.012, sz - 0.03, M.chrome, [lx, (sz - 0.03) / 2, lz], g);
      }
      cyl(0.06, 0.18, M.bauhaus_blue, [sx * 0.18, sz + 0.09, -sy * 0.16], g);
      box(0.28, 0.035, 0.36, M.cab_white, [-sx * 0.12, sz + 0.02, sy * 0.16], g, 0.16);
      break;
    }

    case "bauhaus_art": {
      box(sx, sz, 0.035, M.metal_black, [0, pz || 1.52, 0], g);
      box(sx - 0.06, sz - 0.08, 0.012, M.art_bauhaus, [0, pz || 1.52, -0.02], g);
      break;
    }

    case "steel_dining_table": {
      box(sx, 0.045, sy, M.brushed_steel, [0, sz - 0.02, 0], g);
      box(0.045, sz - 0.03, sy * 0.88, M.metal_black, [-sx * 0.44, (sz - 0.03) / 2, 0], g);
      box(0.045, sz - 0.03, sy * 0.88, M.metal_black, [sx * 0.44, (sz - 0.03) / 2, 0], g);
      const chairs = Math.max(2, Math.min(3, Math.floor(sx / 0.60)));
      for (let i = 0; i < chairs; i++) {
        const cx = -sx * 0.32 + (chairs > 1 ? (sx * 0.64 * i) / (chairs - 1) : 0);
        for (const s of [-1, 1]) {
          const cz = s * (sy / 2 + 0.16);
          box(0.44, 0.03, 0.42, M.leather_black, [cx, 0.45, cz], g);
          box(0.44, 0.30, 0.03, M.leather_black, [cx, 0.70, cz + s * 0.20], g);
          cyl(0.011, 0.45, M.chrome, [cx - 0.19, 0.225, cz - s * 0.15], g);
          cyl(0.011, 0.45, M.chrome, [cx + 0.19, 0.225, cz - s * 0.15], g);
        }
      }
      break;
    }

    case "kitchen_island": {
      // 大横厅社交版 2.6m 悬挑岩板西厨岛台 + 3 把高脚吧台凳
      box(sx * 0.88, sz - 0.16, sy * 0.82, M.cab_black, [0, (sz - 0.16) / 2 + 0.12, 0], g);
      box(sx, 0.045, sy, M.stone_white, [0, sz - 0.02, 0], g);
      box(sx * 0.84, 0.018, 0.025, M.led_warm, [0, 0.11, sy * 0.40], g);
      const stools = Math.max(2, Math.min(3, Math.floor(sx / 0.72)));
      for (let i = 0; i < stools; i++) {
        const bx = -sx * 0.32 + (stools > 1 ? (sx * 0.64 * i) / (stools - 1) : 0);
        cyl(0.18, 0.05, M.leather_black, [bx, 0.64, sy / 2 + 0.18], g);
        cyl(0.016, 0.62, M.chrome, [bx, 0.31, sy / 2 + 0.18], g);
        cyl(0.16, 0.018, M.metal_black, [bx, 0.01, sy / 2 + 0.18], g);
      }
      break;
    }

    case "sideboard_robot": {
      box(sx, 0.90, sy * 0.52, M.cab_black, [0, 0.45, -sy * 0.24], g);
      box(sx + 0.02, 0.035, sy, M.stone_white, [0, 0.92, 0], g);
      box(sx - 0.04, 0.94, sy, M.cab_black, [0, 1.90, 0], g);
      box(0.018, 0.88, sy - 0.06, M.glass_smoked, [sx / 2 - 0.01, 1.90, 0], g);
      box(0.03, 0.015, sy - 0.06, M.led_warm, [0, 1.42, 0], g);
      // 底部上下水扫地机器人自动换水基站 + 扫地机
      box(0.38, 0.54, 0.44, M.cab_white, [-0.02, 0.28, sy * 0.28], g);
      cyl(0.175, 0.095, M.ceramic, [0.16, 0.048, sy * 0.28], g);
      cyl(0.045, 0.025, M.metal_black, [0.16, 0.105, sy * 0.28], g);
      break;
    }

    case "kitchen_l_unit": {
      box(sx, 0.84, sy, M.cab_black, [0, 0.42, 0], g);
      box(sx + 0.04, 0.03, sy + 0.02, M.stone_white, [0, 0.855, 0], g);
      box(0.58, 0.78, 0.03, M.cab_gray, [-sx * 0.36, 0.43, sy / 2 + 0.01], g);
      box(0.76, 0.02, 0.44, M.metal_black, [-sx * 0.05, 0.865, 0], g);
      box(0.59, 0.59, 0.035, M.metal_black, [sx * 0.32, 0.44, sy / 2 + 0.01], g);
      box(0.46, 0.36, 0.02, M.glass_smoked, [sx * 0.32, 0.42, sy / 2 + 0.025], g);
      box(0.76, 0.015, 0.48, M.metal_black, [sx * 0.32, 0.875, 0], g);
      box(sx, 0.88, 0.36, M.cab_white, [0, 2.12, -sy / 2 + 0.18], g);
      box(sx - 0.06, 0.015, 0.025, M.led_neutral, [0, 1.67, -sy / 2 + 0.26], g);
      break;
    }

    case "appliance_tower": {
      // 纯平双开门嵌入大冰箱 + 三联抽拉小家电高柜
      box(sx, 2.50, 0.94, M.cab_black, [0, 1.25, -sy * 0.26], g);
      box(0.04, 2.02, 0.43, M.cab_white, [sx / 2 + 0.01, 1.06, -sy * 0.26 - 0.22], g);
      box(0.04, 2.02, 0.43, M.cab_white, [sx / 2 + 0.01, 1.06, -sy * 0.26 + 0.22], g);
      const appZ = sy * 0.24;
      box(sx - 0.02, 0.84, 1.22, M.cab_black, [0, 0.42, appZ], g);
      box(sx - 0.02, 0.72, 1.22, M.cab_black, [0, 2.15, appZ], g);
      box(sx, 0.03, 1.20, M.stone_white, [0, 0.85, appZ], g);
      box(sx - 0.04, 0.03, 1.20, M.metal_black, [0, 1.34, appZ], g);
      box(0.42, 0.32, 0.54, M.metal_black, [0.03, 1.52, appZ], g);
      box(0.32, 0.34, 0.30, M.cab_black, [0.05, 1.04, appZ - 0.32], g);
      cyl(0.14, 0.24, M.ceramic, [0.05, 0.99, appZ + 0.32], g);
      break;
    }

    case "gaming_desk": {
      box(sx, 0.04, sy, M.stone_black, [0, 0.75, 0], g);
      box(0.04, 0.74, sy * 0.90, M.chrome, [-sx * 0.46, 0.37, 0], g);
      box(0.04, 0.74, sy * 0.90, M.chrome, [sx * 0.46, 0.37, 0], g);
      for (const [mx, ry] of [[-0.38, -0.14], [0.38, 0.14]]) {
        box(0.70, 0.41, 0.03, M.metal_black, [mx, 1.08, 0.16], g, ry);
        box(0.66, 0.38, 0.012, M.led_cyan, [mx, 1.08, 0.14], g, ry);
      }
      box(sx - 0.1, 0.02, 0.02, M.led_cyan, [0, 0.75, 0.36], g);
      box(0.24, 0.44, 0.48, M.metal_black, [sx * 0.36, 0.50, 0], g);
      box(0.52, 0.07, 0.50, M.leather_black, [0, 0.46, -0.68], g);
      box(0.50, 0.68, 0.08, M.leather_black, [0, 0.82, -0.92], g);
      cyl(0.028, 0.38, M.chrome, [0, 0.25, -0.68], g);
      break;
    }

    case "projector_wall": {
      box(0.36, 0.14, 0.34, M.cab_white, [-2.10, H - 0.14, -0.15], g);
      refs.studyProjMat = new THREE.MeshStandardMaterial({
        color: 0xf4f6f8,
        emissive: 0x8bb4e8,
        emissiveIntensity: animState.studyBlind || animState.night ? 1.15 : 0.16,
        roughness: 0.9,
      });
      box(0.014, sz, sy, refs.studyProjMat, [0, 1.54, 0], g);
      break;
    }

    case "storage_bed": {
      const alongX = sx >= sy;
      if (alongX) {
        const isMaster = f.id === "f_master_bed";
        const headSign = isMaster ? -1 : 1;
        box(sx, 0.34, sy, isMaster ? M.leather_black : M.fabric_gray, [0, 0.17, 0], g);
        box(sx - 0.06, 0.22, sy - 0.04, M.fabric_light, [0, 0.42, 0], g);
        box(sx * 0.65, 0.18, sy + 0.02, M.fabric_light, [-headSign * 0.22, 0.46, 0], g);
        box(0.50, 0.16, sy + 0.04, M.fabric_dark, [-headSign * 0.68, 0.48, 0], g);
        box(0.14, sz, sy + 0.10, isMaster ? M.leather_black : M.fabric_gray, [headSign * (sx / 2 - 0.03), sz / 2 + 0.03, 0], g);
        if (isMaster) {
          for (const s of [-1, 1]) box(0.42, 0.38, 0.48, M.cab_black, [-sx / 2 + 0.20, 0.38, s * (sy / 2 + 0.30)], g);
          box(0.04, H - 0.12, sy + 1.08, M.wall_charcoal, [-sx / 2 - 0.04, (H - 0.12) / 2, 0], g);
          box(0.02, 0.02, sy + 0.94, M.led_warm, [-sx / 2 - 0.01, 1.22, 0], g);
        }
      } else {
        box(sx, 0.34, sy, M.fabric_dark, [0, 0.17, 0], g);
        box(sx - 0.04, 0.22, sy - 0.06, M.fabric_light, [0, 0.42, 0], g);
        box(sx + 0.10, sz, 0.14, M.fabric_dark, [0, sz / 2 + 0.03, -sy / 2 + 0.03], g);
      }
      break;
    }

    case "vanity_desk": {
      box(sx, 0.16, sy, M.stone_white, [0, 0.72, 0], g);
      cyl(0.36, 0.025, M.led_neutral, [sx / 2 + 0.05, 1.32, 0], g, 0, Math.PI / 2);
      cyl(0.33, 0.028, M.mirror, [sx / 2 + 0.02, 1.32, 0], g, 0, Math.PI / 2);
      cyl(0.21, 0.10, M.fabric_light, [-sx / 2 - 0.34, 0.45, 0], g);
      cyl(0.016, 0.42, M.chrome, [-sx / 2 - 0.34, 0.21, 0], g);
      break;
    }

    case "u_wardrobe_glass": {
      refs.closetLedMat = new THREE.MeshStandardMaterial({
        color: 0xffdfb0,
        emissive: 0xffaa55,
        emissiveIntensity: animState.closetOpen ? 2.4 : 0.1,
      });
      const bayDepth = 0.48;
      const sideLen = Math.min(1.88, sy * 0.78);
      const halfW = sx / 2 - bayDepth / 2;
      const backZ = -sy / 2 + bayDepth / 2;
      const sideZ = 0.22;

      const buildBay = (cx, cz, bw, bd, side, animatedDoor = false) => {
        box(bw, 0.05, bd, M.cab_gray, [cx, 2.64, cz], g);
        box(bw, 0.12, bd, M.cab_gray, [cx, 0.06, cz], g);
        box(bw - 0.06, 0.50, bd - 0.06, M.cab_gray, [cx, 0.38, cz], g);
        if (side === "+x" || side === "-x") {
          for (let k = 0; k < 5; k++) {
            const hz = cz - bd * 0.36 + k * ((bd * 0.72) / 4);
            box(0.32, 0.85, 0.08, [M.fabric_dark, M.fabric_light, M.fabric_gray][k % 3], [cx, 1.44, hz], g);
          }
          const lx = cx + (bw / 2 - 0.06) * (side === "+x" ? 1 : -1);
          box(0.02, 2.25, 0.025, refs.closetLedMat, [lx, 1.40, cz], g);
          const dxDoor = cx + (bw / 2) * (side === "+x" ? 1 : -1);
          if (animatedDoor) {
            const pivot = new THREE.Group();
            pivot.position.set(dxDoor, 1.35, cz + bd / 2);
            box(0.018, 2.52, bd - 0.06, M.glass_smoked, [0, 0, -bd / 2], pivot);
            box(0.03, 2.54, 0.03, M.metal_black, [0, 0, -0.02], pivot);
            box(0.03, 2.54, 0.03, M.metal_black, [0, 0, -bd + 0.04], pivot);
            pivot.rotation.y = animState.closetOpen ? -0.66 : 0;
            g.add(pivot);
            refs.closetDoorPivot = pivot;
          } else {
            box(0.018, 2.52, bd - 0.06, M.glass_smoked, [dxDoor, 1.35, cz], g);
          }
        } else {
          for (let k = 0; k < 4; k++) {
            const hx = cx - bw * 0.34 + k * ((bw * 0.68) / 3);
            box(0.08, 0.85, 0.32, [M.fabric_light, M.fabric_dark, M.fabric_gray][k % 3], [hx, 1.44, cz], g);
          }
          box(0.025, 2.25, 0.02, refs.closetLedMat, [cx, 1.40, cz + bd / 2 - 0.06], g);
          box(bw - 0.06, 2.52, 0.018, M.glass_smoked, [cx, 1.35, cz + bd / 2], g);
        }
      };

      buildBay(-halfW, sideZ, bayDepth, sideLen, "+x", true);
      buildBay(0, backZ, Math.max(1.2, sx - bayDepth * 2), bayDepth, "+z", false);
      buildBay(halfW, sideZ, bayDepth, sideLen, "-x", false);

      refs.closetPointLight = new THREE.PointLight(0xffb86b, animState.closetOpen ? 1.6 : 0.05, 5.2);
      refs.closetPointLight.position.set(0, 2.15, 0);
      g.add(refs.closetPointLight);
      break;
    }

    case "smart_heated_toilet": {
      box(sx * 0.92, 0.44, sy * 0.90, M.ceramic, [0, 0.22, 0], g);
      box(sx * 0.86, 0.06, sy * 0.88, M.ceramic, [0.02, 0.46, 0], g);
      box(0.015, 0.015, 0.14, M.led_cyan, [-sx * 0.46, 0.46, 0], g);
      break;
    }

    case "wardrobe": {
      box(sx, sz, sy, M.cab_white, [0, sz / 2, 0], g);
      box(sx + 0.008, sz - 0.04, 0.01, M.metal_black, [0, sz / 2, 0], g);
      break;
    }

    case "floor_lamp": {
      const r = Math.min(sx, sy) * 0.42;
      cyl(r, 0.04, M.stone_black, [0, 0.02, 0], g);
      cyl(0.014, sz - 0.28, M.metal_black, [0, (sz - 0.28) / 2 + 0.04, 0], g);
      sphere(0.14, M.led_warm, [0, sz - 0.14, 0], g);
      break;
    }

    case "bookshelf": {
      const clearZ = Math.max(0.15, pz || 0.16);
      const bodyH = Math.max(1.2, sz);
      for (const x of [-sx / 2, 0, sx / 2]) {
        box(0.024, bodyH, sy, M.metal_black, [x, clearZ + bodyH / 2, 0], g);
      }
      const shelves = 5;
      for (let i = 0; i <= shelves; i++) {
        const y = clearZ + (bodyH * i) / shelves;
        box(sx, 0.022, sy, M.metal_black, [0, y, 0], g);
        if (i > 0 && i < shelves) {
          box(sx * 0.24, 0.26, sy * 0.70, i % 2 === 0 ? M.cab_white : M.bauhaus_blue, [-sx * 0.28, y + 0.14, 0], g);
          box(sx * 0.18, 0.22, sy * 0.65, M.bauhaus_red, [sx * 0.22, y + 0.12, 0], g);
        }
      }
      break;
    }

    case "sideboard_cabinet": {
      const clearZ = Math.max(0.15, pz || 0.16);
      const mat = /不锈钢/.test(f.material || "") ? M.brushed_steel : customMat;
      box(sx, sz - clearZ, sy, mat, [0, clearZ + (sz - clearZ) / 2, 0], g);
      box(sx + 0.02, 0.03, sy + 0.02, M.stone_white, [0, sz, 0], g);
      for (const lx of [-sx * 0.42, sx * 0.42]) {
        for (const lz of [-sy * 0.40, sy * 0.40]) cyl(0.012, clearZ, M.chrome, [lx, clearZ / 2, lz], g);
      }
      box(sx - 0.08, 0.016, 0.02, M.led_warm, [0, clearZ - 0.01, sy / 2 - 0.02], g);
      break;
    }

    case "magnetic_track": {
      box(sx, sz, sy, M.metal_black, [0, H - 0.02, 0], g);
      for (const dz of [-sy * 0.32, 0, sy * 0.32]) {
        cyl(0.03, 0.08, M.metal_black, [0, H - 0.07, dz], g);
        cyl(0.022, 0.01, M.led_neutral, [0, H - 0.11, dz], g);
      }
      break;
    }

    default: {
      // 通用 AI 参数化家具（高脚净空 + 台面层次 + 包豪斯微细节）
      const clearZ = pz > 0 ? pz : /150|160|180|200|悬空|高脚/.test(f.clearance || "") ? 0.16 : 0.08;
      const bodyH = Math.max(0.12, sz - clearZ);
      box(sx, bodyH, sy, customMat, [0, clearZ + bodyH / 2, 0], g);
      box(sx + 0.02, 0.028, sy + 0.02, M.stone_white, [0, clearZ + bodyH + 0.014, 0], g);
      if (clearZ >= 0.05) {
        for (const lx of [-sx * 0.42, sx * 0.42]) {
          for (const lz of [-sy * 0.42, sy * 0.42]) cyl(0.013, clearZ, M.chrome, [lx, clearZ / 2, lz], g);
        }
      }
      break;
    }
  }

  worldGroup.add(g);
  registerInteractive(g, {
    id: f.id,
    kind: "furniture",
    custom: Boolean(f.custom),
    room: f.room,
    pos: f.pos,
    size: f.size,
    tag: (SPEC.rooms || []).find((r) => r.id === f.room)?.name || (f.custom ? "自定义建模构件" : "定制构件"),
    name: f.name,
    material: f.material || "现代包豪斯定制材质",
    texture: f.texture || "哑光建筑表面",
    acoustics: f.acoustics || "静音稳固结构",
    clearance: f.clearance || "符合扫地机器人通行净空标准",
    smart_home: f.smart_home || "无",
    design_note: f.design_note || "支持悬停查看并点击编辑工艺备注",
  });
}

function buildRobotPathOverlay(spec) {
  refs.robotPathGroup = new THREE.Group();
  const southBal = isSouthBalconySpec(spec);
  const rawPts = southBal
    ? [
        [0.8, 7.75], [2.4, 7.75], [2.4, 3.45], [5.8, 3.45], [5.8, 1.15], [8.6, 1.15],
        [4.2, 1.15], [4.2, 5.6], [6.6, 5.6], [6.6, 10.6], [8.3, 10.6], [9.6, 10.3],
        [6.6, 9.6], [2.6, 9.6], [2.4, 11.1], [2.6, 9.2], [6.6, 5.75], [11.15, 5.75],
        [10.2, 4.4], [11.15, 5.75], [11.15, 9.2], [13.2, 9.4], [11.15, 5.75],
        [13.1, 5.4], [13.1, 7.2], [15.3, 7.2],
      ]
    : [
        [2.55, 5.55], [3.6, 5.55], [3.6, 2.2], [5.4, 2.2], [6.8, 4.15], [6.8, 8.6],
        [6.1, 9.5], [8.3, 9.5], [9.6, 8.75], [6.8, 8.2], [3.2, 7.2], [2.4, 9.1],
        [3.2, 7.2], [1.2, 3.0], [2.8, 3.0], [6.8, 4.15], [11.15, 4.15], [10.8, 2.8],
        [11.15, 4.15], [11.15, 7.65], [13.2, 7.8], [11.15, 4.15], [13.1, 3.8],
        [13.1, 5.75], [15.4, 5.6],
      ];

  const pts = rawPts.map(([x, y]) => new THREE.Vector3(x, 0.08, -y));
  const tube = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 180, 0.036, 8, false),
    new THREE.MeshBasicMaterial({ color: 0x0071e3, transparent: true, opacity: 0.88 })
  );
  refs.robotPathGroup.add(tube);
  refs.robotPathGroup.visible = animState.robotPath;
  worldGroup.add(refs.robotPathGroup);
}

// ==================== 光标悬停 Apple Quick Look 工艺微卡片 ====================
const hoverCard = document.getElementById("hoverCard");
const hcTag = document.getElementById("hcTag");
const hcTitle = document.getElementById("hcTitle");
const hcRows = document.getElementById("hcRows");

function showHoverCard(meta, clientX, clientY) {
  if (!meta) {
    hoverCard.classList.add("hidden");
    return;
  }
  hcTag.textContent = meta.tag || "构件";
  hcTitle.textContent = meta.name || "";
  const rows = [
    ["材质纹理", [meta.material, meta.texture].filter(Boolean).join(" · ")],
    ["隔音结构", meta.acoustics],
    ["净空动线", meta.clearance],
    ["智能家居", meta.smart_home],
    ["设计备注", meta.design_note],
  ].filter(([, v]) => v && v !== "无");

  hcRows.innerHTML = rows
    .slice(0, 4)
    .map(([k, v]) => `<div class="hc-row"><b>${k}</b>${escapeHtml(v)}</div>`)
    .join("");

  hoverCard.classList.remove("hidden");
  const pad = 16;
  const cw = hoverCard.offsetWidth || 320;
  const ch = hoverCard.offsetHeight || 190;
  let left = clientX + pad;
  let top = clientY + pad;
  if (left + cw > window.innerWidth - 12) left = clientX - cw - pad;
  if (top + ch > window.innerHeight - 12) top = clientY - ch - pad;
  hoverCard.style.left = Math.max(10, left) + "px";
  hoverCard.style.top = Math.max(10, top) + "px";
}

function pinMeta(meta) {
  if (!meta) return;
  refs.pinnedMeta = meta;
  document.getElementById("pinZone").textContent = meta.tag || "构件";
  document.getElementById("pinTitle").textContent = meta.name || "";
  const rows = [
    ["材质", meta.material],
    ["纹理", meta.texture],
    ["隔音与结构", meta.acoustics],
    ["净空与动线", meta.clearance],
    ["智能家居", meta.smart_home],
    ["设计说明", meta.design_note],
  ].filter(([, v]) => v);
  document.getElementById("pinBody").innerHTML = rows
    .map(([k, v]) => `<div class="hc-row"><b>${k}</b>${escapeHtml(v)}</div>`)
    .join("");

  const delBtn = document.getElementById("btnDeleteSelected");
  delBtn.classList.toggle("hidden", !meta.custom);
  document.getElementById("pinnedDrawer").classList.remove("hidden");
}

function bindThreeEvents(host) {
  let downPos = { x: 0, y: 0 };

  host.addEventListener("pointermove", (e) => {
    const rect = host.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(interactiveMeshes, false);

    if (refs.hoveredMesh && refs.hoveredMesh.material && refs.hoveredMesh.material.emissive && refs.hoveredOrigEmissive) {
      refs.hoveredMesh.material.emissive.copy(refs.hoveredOrigEmissive);
      refs.hoveredMesh = null;
    }

    if (hits.length > 0) {
      const hit = hits[0];
      const mesh = hit.object;
      const meta = mesh.userData.meta;
      if (mesh.material && mesh.material.emissive && !refs.emissiveMats.includes(mesh.material)) {
        refs.hoveredMesh = mesh;
        refs.hoveredOrigEmissive = mesh.material.emissive.clone();
        mesh.material.emissive.setHex(0x1f3550);
      }
      showHoverCard(meta, e.clientX, e.clientY);
      const pt = hit.point;
      document.getElementById("hudCoords").textContent = `X ${pt.x.toFixed(2)}m · Y ${(-pt.z).toFixed(2)}m · Z ${Math.max(0, pt.y).toFixed(2)}m · ${meta?.name || ""}`;
    } else {
      showHoverCard(null);
      updateHudSubtitle();
    }
  });

  host.addEventListener("pointerleave", () => {
    showHoverCard(null);
    updateHudSubtitle();
  });

  host.addEventListener("pointerdown", (e) => {
    downPos = { x: e.clientX, y: e.clientY };
    closeDockPopovers();
  });

  host.addEventListener("pointerup", (e) => {
    if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 5) return;
    const rect = host.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(interactiveMeshes, false);
    if (hits.length > 0 && hits[0].object.userData.meta) {
      pinMeta(hits[0].object.userData.meta);
    }
  });
}

// ==================== 动画循环 & 昼夜/机位控制 ====================
function applyNightMode(isNight) {
  animState.night = Boolean(isNight);
  document.getElementById("chkNight").checked = animState.night;
  document.body.classList.toggle("theme-dark", animState.night);
  document.body.classList.toggle("theme-light", !animState.night);
  document.getElementById("dockTheme").classList.toggle("active", animState.night);
  document.getElementById("dockThemeLbl").textContent = animState.night ? "夜间" : "日 / 夜";
}

function animate() {
  requestAnimationFrame(animate);

  if (animState.camLerp) {
    camera.position.lerp(animState.camLerp.pos, 0.085);
    controls.target.lerp(animState.camLerp.target, 0.085);
    if (
      camera.position.distanceTo(animState.camLerp.pos) < 0.03 &&
      controls.target.distanceTo(animState.camLerp.target) < 0.03
    ) {
      animState.camLerp = null;
    }
  }

  // 阳台 6.2m 全景口袋折叠门平滑开合
  for (const item of refs.balconyDoorPanels) {
    const targetS = animState.balconyDoorOpen ? item.openS : item.closedS;
    item.curS += (targetS - item.curS) * 0.1;
    item.panel.position.x = item.ax + item.ux * item.curS;
    item.panel.position.z = -(item.ay + item.uy * item.curS);
    const targetScale = animState.balconyDoorOpen ? 0.24 : 1.0;
    item.panel.scale.x += (targetScale - item.panel.scale.x) * 0.1;
  }

  if (refs.tvDrawerMesh) {
    const targetX = animState.tvDrawer ? -0.28 : 0.0;
    refs.tvDrawerMesh.position.x += (targetX - refs.tvDrawerMesh.position.x) * 0.1;
  }

  if (refs.closetDoorPivot) {
    const targetRot = animState.closetOpen ? -0.68 : 0.0;
    refs.closetDoorPivot.rotation.y += (targetRot - refs.closetDoorPivot.rotation.y) * 0.1;
  }
  if (refs.closetLedMat && refs.closetPointLight) {
    refs.closetLedMat.emissiveIntensity += ((animState.closetOpen ? 2.6 : 0.1) - refs.closetLedMat.emissiveIntensity) * 0.1;
    refs.closetPointLight.intensity += ((animState.closetOpen ? (animState.night ? 2.6 : 1.5) : 0.05) - refs.closetPointLight.intensity) * 0.1;
  }

  if (refs.studyBlindMesh) {
    const targetScaleY = animState.studyBlind ? 1.0 : 0.02;
    refs.studyBlindMesh.scale.y += (targetScaleY - refs.studyBlindMesh.scale.y) * 0.1;
    refs.studyBlindMesh.position.y = H - 0.14 - (refs.studyBlindBaseH * refs.studyBlindMesh.scale.y) / 2;
  }
  if (refs.studyProjMat) {
    refs.studyProjMat.emissiveIntensity += ((animState.studyBlind || animState.night ? 1.15 : 0.16) - refs.studyProjMat.emissiveIntensity) * 0.08;
  }

  refs.sunLight.intensity += ((animState.night ? 0.08 : 1.50) - refs.sunLight.intensity) * 0.08;
  refs.hemiLight.intensity += ((animState.night ? 0.24 : 1.08) - refs.hemiLight.intensity) * 0.08;
  const targetScatter = animState.night ? 1.72 : 0.34;
  for (const pt of refs.scatterLights) pt.intensity += (targetScatter - pt.intensity) * 0.08;

  const st = refs.activeStyle || normalizeStyle({});
  const targetBg = new THREE.Color(animState.night ? st.palette.bg_night : st.palette.bg_day);
  scene.background.lerp(targetBg, 0.08);

  controls.update();
  renderer.render(scene, camera);
}

function goCamera(id) {
  const key = CAMERAS[id] ? id : id === "balcony_panoramic" ? "balcony" : "cutaway";
  const c = CAMERAS[key] || CAMERAS.cutaway;
  if (!c) return;
  animState.camLerp = {
    pos: new THREE.Vector3(...c.pos),
    target: new THREE.Vector3(...c.target),
  };
  document.querySelectorAll(".cam-pill").forEach((b) => {
    b.classList.toggle("active", b.dataset.cam === key || (key === "balcony_panoramic" && b.dataset.cam === "balcony"));
  });
}

function focusFurniture(item) {
  if (!item || !item.pos) return;
  const [x, y, z = 0] = item.pos;
  const target = new THREE.Vector3(x, z + (item.size?.[2] || 0.8) * 0.5, -y);

  const rooms = SPEC?.rooms || [];
  const room =
    rooms.find((r) => r.id === item.room) ||
    rooms.find((r) => {
      const [x0, y0, x1, y1] = r.rect || [0, 0, 0, 0];
      return x >= x0 && x <= x1 && y >= y0 && y <= y1;
    });

  let camX, camY, camH;
  if (room && Array.isArray(room.rect)) {
    const [x0, y0, x1, y1] = room.rect;
    const rw = x1 - x0;
    const rd = y1 - y0;
    const padX = Math.min(0.48, rw * 0.22);
    const padY = Math.min(0.48, rd * 0.22);
    const minX = x0 + padX;
    const maxX = x1 - padX;
    const minY = y0 + padY;
    const maxY = y1 - padY;
    const midX = (x0 + x1) / 2;
    const midY = (y0 + y1) / 2;

    const dirX = x >= midX ? -1 : 1;
    const dirY = y >= midY ? -1 : 1;

    if (rw / Math.max(0.1, rd) > 2.0) {
      // 窄长横向空间（如南向全景大阳台、东西宽走廊）：沿长轴 X 拉开观察距离，Y 严格留在房间内部
      camX = x + dirX * Math.min(2.6, Math.max(1.6, rw * 0.26));
      camY = midY + dirY * Math.min(0.35, rd * 0.16);
    } else if (rd / Math.max(0.1, rw) > 2.0) {
      // 窄长纵向空间（如西侧阳台、南北宽走廊）：沿长轴 Y 拉开观察距离，X 严格留在房间内部
      camX = midX + dirX * Math.min(0.35, rw * 0.16);
      camY = y + dirY * Math.min(2.6, Math.max(1.6, rd * 0.26));
    } else {
      // 宽敞方正房间（如客厅、餐厅、主卧、书房）：向房间开阔一侧对角偏移并严格钳位在房内
      camX = x + dirX * Math.min(2.1, Math.max(1.2, rw * 0.34));
      camY = y + dirY * Math.min(2.1, Math.max(1.2, rd * 0.34));
    }

    camX = Math.max(minX, Math.min(maxX, camX));
    camY = Math.max(minY, Math.min(maxY, camY));
    const horizDist = Math.hypot(camX - x, camY - y);
    camH = horizDist < 1.1 ? Math.min(H - 0.35, Math.max(1.75, z + 1.45)) : Math.min(H - 0.5, Math.max(1.42, z + 1.35));
  } else {
    const dirX = x > W / 2 ? -1 : 1;
    const dirY = y > D / 2 ? -1 : 1;
    camX = Math.max(0.6, Math.min(W - 0.6, x + dirX * 2.0));
    camY = Math.max(0.6, Math.min(D - 0.6, y + dirY * 2.0));
    camH = Math.min(H - 0.5, Math.max(1.45, z + 1.45));
  }

  animState.camLerp = {
    pos: new THREE.Vector3(camX, camH, -camY),
    target,
  };
}

function updateHudSubtitle() {
  const st = refs.activeStyle || normalizeStyle({});
  const layoutName = (PRESETS.layouts || []).find((l) => l.id === activeLayoutId)?.name || SPEC?.meta?.project_name || "包豪斯全屋";
  document.getElementById("hudCoords").textContent = `${W} × ${D}m · ${layoutName} · ${st.name}`;
}

// ==================== 布局、风格与快速家具面板 ====================
function renderDesignPanels() {
  // 1) 户型布局卡片
  const layoutList = document.getElementById("layoutList");
  layoutList.innerHTML = (PRESETS.layouts || [])
    .map((l) => {
      const active = l.id === activeLayoutId ? "active" : "";
      const tags = (l.highlights || []).slice(0, 4).map((t) => `<span class="lc-tag">${escapeHtml(t)}</span>`).join("");
      return `
        <button class="layout-card ${active}" data-layout-id="${escapeHtml(l.id)}">
          <div class="lc-top">
            <span class="lc-title">${escapeHtml(l.name)}</span>
            <span class="lc-badge">${escapeHtml(l.badge || l.tag || l.dimensions || "")}</span>
          </div>
          <div class="lc-desc">${escapeHtml(l.summary || l.description || "")}</div>
          ${tags ? `<div class="lc-tags">${tags}</div>` : ""}
        </button>`;
    })
    .join("");

  layoutList.querySelectorAll(".layout-card").forEach((btn) => {
    btn.addEventListener("click", () => applyLayout(btn.dataset.layoutId));
  });

  // 2) 基础风格样式卡片（含实景灵感缩略图）
  const styleGrid = document.getElementById("styleGrid");
  styleGrid.innerHTML = (PRESETS.styles || [])
    .map((raw) => {
      const s = normalizeStyle(raw);
      const active = s.id === activeStyleKey ? "active" : "";
      const dots = s.swatches.slice(0, 3).map((hex) => `<span class="swatch-dot" style="background:${escapeHtml(hex)}"></span>`).join("");
      const thumb = raw.inspiration_image ? `<img class="style-thumb" src="${escapeHtml(raw.inspiration_image)}" alt="${escapeHtml(s.name)}" loading="lazy" />` : "";
      return `
        <button class="style-card ${active}" data-style-key="${escapeHtml(s.id)}">
          ${thumb}
          <div class="sc-head">
            <span class="sc-name">${escapeHtml(s.name)}</span>
            <span class="sc-swatches">${dots}</span>
          </div>
          <div class="sc-sub">${escapeHtml(s.subtitle)}</div>
        </button>`;
    })
    .join("");

  styleGrid.querySelectorAll(".style-card").forEach((btn) => {
    btn.addEventListener("click", () => applyStyle(btn.dataset.styleKey, true));
  });

  // 2.5) 家装风格灵感图库
  const inspGrid = document.getElementById("inspGrid");
  if (inspGrid) {
    inspGrid.innerHTML = (PRESETS.inspirations || [])
      .map((insp) => {
        const dots = (insp.swatches || []).slice(0, 4).map((hex) => `<span class="swatch-dot" style="background:${escapeHtml(hex)}"></span>`).join("");
        return `
          <div class="insp-card">
            <img class="insp-thumb" src="${escapeHtml(insp.image)}" alt="${escapeHtml(insp.title)}" loading="lazy" />
            <div class="insp-body">
              <div class="insp-title">${escapeHtml(insp.title)}</div>
              <div class="insp-sub">${escapeHtml(insp.subtitle)}</div>
              <div class="insp-swatches">${dots}</div>
              <div class="insp-actions">
                <button type="button" class="glass-btn insp-apply-btn" data-style="${escapeHtml(insp.style_id)}" data-layout="${escapeHtml(insp.layout_id || "")}">套用同款</button>
                <button type="button" class="glass-btn solid insp-ai-btn" data-insp-id="${escapeHtml(insp.id)}">以图建模</button>
              </div>
            </div>
          </div>`;
      })
      .join("");

    inspGrid.querySelectorAll(".insp-apply-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (btn.dataset.style) await applyStyle(btn.dataset.style, true);
        closeDockPopovers();
      });
    });

    inspGrid.querySelectorAll(".insp-ai-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const insp = (PRESETS.inspirations || []).find((x) => x.id === btn.dataset.inspId);
        if (!insp) return;
        await attachInspirationToAi(insp);
      });
    });
  }

  // 3) 预设快速家具网格（支持分类筛选，展示全部 19+ 款模板）
  renderFurnitureTemplates();

  renderCustomFurnitureList();
}

let activeFurnitureCat = "all";
function renderFurnitureTemplates() {
  const tplGrid = document.getElementById("furnitureTplGrid");
  if (!tplGrid) return;
  const catMatches = (t) => {
    if (activeFurnitureCat === "all") return true;
    const c = (t.category || "").toLowerCase();
    const r = (t.default_room || "").toLowerCase();
    if (activeFurnitureCat === "living") return c === "seating" || c === "media" || r.includes("living");
    if (activeFurnitureCat === "kitchen") return c === "kitchen" || c === "table" || r.includes("dining") || r.includes("kitchen");
    if (activeFurnitureCat === "bedroom") return c === "bedroom" || r.includes("bed") || r.includes("closet");
    if (activeFurnitureCat === "study") return c === "study" || r.includes("study");
    if (activeFurnitureCat === "decor") return c === "decor" || c === "entry" || c === "bath" || c === "laundry" || c === "smart" || c === "joinery";
    return true;
  };
  const items = (PRESETS.furniture_templates || []).filter(catMatches);
  tplGrid.innerHTML = items
    .map((t) => {
      const sz = (t.size || [1, 1, 1]).map((n) => Number(n).toFixed(1)).join("×");
      return `
        <button class="tpl-btn" data-tpl-id="${escapeHtml(t.id)}" title="${escapeHtml(t.design_note || t.name)}">
          <span class="tpl-name">${escapeHtml(t.name)}</span>
          <span class="tpl-meta">${sz}m · 点击放置</span>
        </button>`;
    })
    .join("");

  tplGrid.querySelectorAll(".tpl-btn").forEach((btn) => {
    btn.addEventListener("click", () => addTemplateFurniture(btn.dataset.tplId));
  });
}

async function attachInspirationToAi(insp) {
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = insp.image;
    });
    const maxW = 512;
    const scale = Math.min(1, maxW / (img.width || maxW));
    const cw = Math.max(64, Math.round(img.width * scale));
    const ch = Math.max(64, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, cw, ch);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    const data = ctx.getImageData(0, 0, cw, ch).data;
    let rSum = 0, gSum = 0, bSum = 0, cnt = 0;
    for (let i = 0; i < data.length; i += 16) {
      rSum += data[i]; gSum += data[i + 1]; bSum += data[i + 2]; cnt++;
    }
    const rAvg = rSum / Math.max(1, cnt), gAvg = gSum / Math.max(1, cnt), bAvg = bSum / Math.max(1, cnt);
    const lum = Math.round(((0.299 * rAvg + 0.587 * gAvg + 0.114 * bAvg) / 255) * 100);
    const tone = rAvg - bAvg > 12 ? "warm" : (bAvg - rAvg > 10 ? "cool" : "neutral");
    pendingImage = {
      dataUrl,
      meta: {
        filename: `${insp.title}.jpg`,
        dominantColors: insp.swatches || ["#e4e4e2", "#1a1b1e"],
        dominantHex: (insp.swatches && insp.swatches[0]) || "#e4e4e2",
        luminance: lum,
        tone,
      },
    };
    showPendingImagePreview();
    closeDockPopovers();
    toggleAiSheet(true);
    const inp = document.getElementById("chatInput");
    if (inp) {
      inp.value = insp.prompt || `参考这张${insp.title}，优化当前空间风格并生成同款家具`;
      inp.focus();
    }
  } catch (e) {
    console.warn("载入灵感参考图失败:", e);
  }
}

function populateRoomSelect() {
  const sel = document.getElementById("cfRoom");
  if (!sel || !SPEC) return;
  const cur = sel.value;
  sel.innerHTML = (SPEC.rooms || [])
    .map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)}</option>`)
    .join("");
  if (cur && (SPEC.rooms || []).some((r) => r.id === cur)) sel.value = cur;
}

function renderCustomFurnitureList() {
  const list = (SPEC?.furniture || []).filter((f) => f.custom);
  document.getElementById("customFurnCount").textContent = `已添加自定义家具（${list.length}）`;
  const chips = document.getElementById("customFurnChips");
  if (!list.length) {
    chips.innerHTML = `<span class="foot-hint">点击上方预设或下方表单即可即时生成 3D 家具</span>`;
    return;
  }
  chips.innerHTML = list
    .map(
      (f) => `
      <span class="cf-chip" data-fid="${escapeHtml(f.id)}">
        <span>${escapeHtml(f.name)}</span>
        <button type="button" data-del-fid="${escapeHtml(f.id)}" title="删除">×</button>
      </span>`
    )
    .join("");

  chips.querySelectorAll(".cf-chip").forEach((el) => {
    el.addEventListener("click", (e) => {
      if (e.target.dataset.delFid) return;
      const item = (SPEC.furniture || []).find((x) => x.id === el.dataset.fid);
      if (item) {
        switchTab("view3d");
        focusFurniture(item);
        pinMeta({ id: item.id, custom: true, tag: "自定义建模构件", ...item });
      }
    });
  });

  chips.querySelectorAll("[data-del-fid]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteCustomFurniture(btn.dataset.delFid);
    });
  });
}

async function applyLayout(layoutId, reset = false) {
  const payload = reset ? { reset: true } : { layoutId };
  const res = await fetch("/api/spec/apply-layout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }).then((r) => r.json());
  if (!res.ok) {
    showToast(res.error || "切换布局失败");
    return;
  }
  activeLayoutId = res.activeLayoutId || layoutId || "panoramic_south_flagship";
  rebuildScene(res.spec, activeStyleKey, true);
  render2DPlan();
  renderDesignPanels();
  showToast(`已热重建布局：${(PRESETS.layouts.find((l) => l.id === activeLayoutId)?.name) || activeLayoutId}`);
}

async function applyStyle(styleKey, persist = true) {
  activeStyleKey = styleKey;
  if (persist) {
    fetch("/api/spec/style", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ styleKey }),
    }).catch(() => {});
  }
  rebuildScene(SPEC, activeStyleKey, false);
  renderDesignPanels();
  const st = getStyleByKey(activeStyleKey);
  showToast(`已切换材质风格：${st.name}`);
}

async function addTemplateFurniture(tplId) {
  const tpl = (PRESETS.furniture_templates || []).find((t) => t.id === tplId);
  if (!tpl) return;
  const targetRoom =
    (SPEC.rooms || []).find((r) => r.id === tpl.default_room)?.id ||
    (SPEC.rooms || []).find((r) => r.id === "r_living")?.id ||
    SPEC.rooms?.[0]?.id;

  const item = {
    name: tpl.name,
    kind: tpl.kind,
    category: tpl.category || "decor",
    room: targetRoom,
    size: tpl.size,
    color: tpl.color,
    material: tpl.material,
    texture: tpl.texture,
    acoustics: tpl.acoustics,
    clearance: tpl.clearance,
    smart_home: tpl.smart_home,
    design_note: tpl.design_note,
  };
  await createCustomFurniture(item);
}

async function createCustomFurniture(item) {
  const res = await fetch("/api/spec/furniture", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "add", item }),
  }).then((r) => r.json());
  if (!res.ok) {
    showToast(res.error || "生成家具失败");
    return;
  }
  const latestSpec = await fetch("/api/spec").then((r) => r.json());
  rebuildScene(latestSpec, activeStyleKey, false);
  render2DPlan();
  renderCustomFurnitureList();

  const created = res.item || (latestSpec.furniture || []).slice(-1)[0];
  if (created) {
    switchTab("view3d");
    focusFurniture(created);
    pinMeta({
      id: created.id,
      custom: true,
      tag: (SPEC.rooms || []).find((r) => r.id === created.room)?.name || "自定义构件",
      ...created,
    });
    showToast(`已在 3D 场景生成：${created.name}`);
  }
}

async function deleteCustomFurniture(id) {
  const res = await fetch("/api/spec/furniture", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "delete", id }),
  }).then((r) => r.json());
  if (!res.ok) return;
  const latestSpec = await fetch("/api/spec").then((r) => r.json());
  rebuildScene(latestSpec, activeStyleKey, false);
  render2DPlan();
  renderCustomFurnitureList();
  if (refs.pinnedMeta?.id === id) {
    document.getElementById("pinnedDrawer").classList.add("hidden");
  }
  showToast("已删除自定义构件");
}

async function undoCustomFurniture() {
  const res = await fetch("/api/spec/furniture", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "undo" }),
  }).then((r) => r.json());
  if (!res.ok) {
    showToast(res.error || "暂无可撤销的自定义家具");
    return;
  }
  const latestSpec = await fetch("/api/spec").then((r) => r.json());
  rebuildScene(latestSpec, activeStyleKey, false);
  render2DPlan();
  renderCustomFurnitureList();
  showToast(`已撤销：${res.removed?.name || "最近家具"}`);
}

// ==================== 2D 中文建筑蓝图 ====================
function render2DPlan() {
  if (!SPEC) return;
  const svg = document.getElementById("planSvg");
  svg.setAttribute("viewBox", `-60 -60 ${W * 100 + 120} ${D * 100 + 120}`);

  const showRooms = document.getElementById("layerRooms").checked;
  const showAcoustics = document.getElementById("layerAcoustics").checked;
  const showLights = document.getElementById("layerLights").checked;
  const showSmart = document.getElementById("layerSmart").checked;
  const showRobot = document.getElementById("layerRobot").checked;

  const isDark = document.body.classList.contains("theme-dark");
  const sx = (x) => x * 100;
  const sy = (y) => (D - y) * 100;
  const tileFill = isDark
    ? { tile_light_matte: "#24272d", tile_dark_matte: "#16181c", tile_warm_matte: "#292622" }
    : { tile_light_matte: "#f4f4f1", tile_dark_matte: "#d7dade", tile_warm_matte: "#ece8e0" };

  let html = `<defs><pattern id="grid50" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M 50 0 L 0 0 0 50" fill="none" stroke="${isDark ? "#23262e" : "#e5e7eb"}" stroke-width="1"/></pattern></defs>`;
  html += `<rect x="0" y="0" width="${W * 100}" height="${D * 100}" fill="url(#grid50)" stroke="${isDark ? "#444a54" : "#cbd5e1"}" stroke-width="2" rx="6"/>`;

  for (const r of SPEC.rooms || []) {
    const [x0, y0, x1, y1] = r.rect;
    const rx = sx(x0), ry = sy(y1), rw = (x1 - x0) * 100, rh = (y1 - y0) * 100;
    html += `<g class="svg-interactive" data-kind="room" data-id="${r.id}">
      <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="${showRooms ? (tileFill[r.floor_type] || tileFill.tile_light_matte) : (isDark ? "#1a1d22" : "#ffffff")}" stroke="${isDark ? "#333842" : "#d4d7dc"}" stroke-width="1"/>`;
    if (showRooms) {
      html += `<text x="${rx + rw / 2}" y="${ry + rh / 2 - 4}" text-anchor="middle" fill="${isDark ? "#f3f4f6" : "#1d1d1f"}" font-size="15" font-weight="600">${escapeHtml(r.name)}</text>
               <text x="${rx + rw / 2}" y="${ry + rh / 2 + 16}" text-anchor="middle" fill="${isDark ? "#9ca3af" : "#6e6e73"}" font-size="12">${r.area_m2}㎡</text>`;
    }
    html += `</g>`;
  }

  for (const w of SPEC.walls || []) {
    const isGlass = ["glass_kitchen", "glass_study", "glass_sliding", "frosted_glass", "glass_pocket"].includes(w.kind);
    const isAcoustic = ["acoustic", "acoustic_tv", "projection_wall"].includes(w.kind);
    const stroke = isGlass ? "#0071e3" : showAcoustics && isAcoustic ? "#e11d48" : isDark ? "#f3f3ef" : "#1d1d1f";
    const sw = isGlass ? 6 : Math.max(8, (w.t || 0.12) * 100);
    const dash = w.kind === "screen_bauhaus" ? "10 6" : w.kind === "glass_pocket" ? "14 7" : "none";
    html += `<line class="svg-interactive" data-kind="wall" data-id="${w.id}" x1="${sx(w.a[0])}" y1="${sy(w.a[1])}" x2="${sx(w.b[0])}" y2="${sy(w.b[1])}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="square" stroke-dasharray="${dash}"/>`;
  }

  for (const f of SPEC.furniture || []) {
    const fx = sx(f.pos[0]) - (f.size[0] * 100) / 2;
    const fy = sy(f.pos[1]) - (f.size[1] * 100) / 2;
    const fill = f.custom ? "rgba(0,113,227,0.18)" : isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.06)";
    const stroke = f.custom ? "#0071e3" : isDark ? "rgba(255,255,255,0.45)" : "rgba(0,0,0,0.38)";
    html += `<rect class="svg-interactive" data-kind="furniture" data-id="${f.id}" x="${fx}" y="${fy}" width="${f.size[0] * 100}" height="${f.size[1] * 100}" rx="5" fill="${fill}" stroke="${stroke}" stroke-width="${f.custom ? 2.4 : 1.5}"/>`;
  }

  if (showRobot) {
    const southBal = isSouthBalconySpec(SPEC);
    const pts = (southBal
      ? [[0.8, 7.75], [2.4, 7.75], [2.4, 3.45], [5.8, 3.45], [5.8, 1.15], [8.6, 1.15], [4.2, 1.15], [4.2, 5.6], [6.6, 5.6], [6.6, 10.6], [8.3, 10.6], [9.6, 10.3], [6.6, 9.6], [2.6, 9.6], [2.4, 11.1], [2.6, 9.2], [6.6, 5.75], [11.15, 5.75], [11.15, 9.2], [13.2, 9.4], [11.15, 5.75], [13.1, 5.4], [13.1, 7.2], [15.3, 7.2]]
      : [[2.55, 5.55], [3.6, 5.55], [3.6, 2.2], [5.4, 2.2], [6.8, 4.15], [6.8, 8.6], [6.1, 9.5], [8.3, 9.5], [9.6, 8.75], [6.8, 8.2], [3.2, 7.2], [2.4, 9.1], [3.2, 7.2], [1.2, 3.0], [2.8, 3.0], [6.8, 4.15], [11.15, 4.15], [11.15, 7.65], [13.2, 7.8], [11.15, 4.15], [13.1, 3.8], [13.1, 5.75], [15.4, 5.6]]
    ).map(([x, y]) => `${sx(x)},${sy(y)}`).join(" ");
    html += `<polyline points="${pts}" fill="none" stroke="#0071e3" stroke-width="4" stroke-dasharray="10 8" opacity="0.82"/>`;
  }

  if (showLights) {
    for (const l of SPEC.lighting || []) {
      html += `<circle class="svg-interactive" data-kind="light" data-id="${l.id}" cx="${sx(l.pos[0])}" cy="${sy(l.pos[1])}" r="11" fill="rgba(234,179,8,0.28)" stroke="#eab308" stroke-width="2"/>`;
    }
  }

  if (showSmart) {
    for (const sm of SPEC.smart_devices || []) {
      html += `<rect class="svg-interactive" data-kind="smart" data-id="${sm.id}" x="${sx(sm.pos[0]) - 10}" y="${sy(sm.pos[1]) - 10}" width="20" height="20" rx="5" fill="#0071e3" stroke="#fff" stroke-width="2"/>`;
    }
  }

  const southLabel = isSouthBalconySpec(SPEC)
    ? `南 · 11.8m 全景大阳台（10.0m 幕墙 + 西端隐形洗烘 + 东端杂物柜） / 4.0m 主卧落地窗采光主立面`
    : `南 · 4.8m 客厅巨幅全景落地窗 / 次卧 / 3.6m 主卧落地窗采光主立面`;
  html += `<text x="${W * 50}" y="-22" text-anchor="middle" fill="${isDark ? "#a1a1a6" : "#6e6e73"}" font-size="15" font-weight="600">北 · 1.1m 入户门 / 半开放玻璃厨房 / T 形零穿行三分离客卫 / 客卧（总宽 ${W}m）</text>`;
  html += `<text x="${W * 50}" y="${D * 100 + 34}" text-anchor="middle" fill="${isDark ? "#f5f5f7" : "#1d1d1f"}" font-size="15" font-weight="600">${southLabel}</text>`;

  svg.innerHTML = html;

  svg.querySelectorAll(".svg-interactive").forEach((el) => {
    const getMeta = () => {
      const k = el.dataset.kind, id = el.dataset.id;
      if (k === "room") {
        const r = SPEC.rooms.find((x) => x.id === id);
        return r ? { id: r.id, tag: `${r.zone} · ${r.area_m2}㎡`, name: r.name, ...r.annotations } : null;
      }
      if (k === "wall") {
        const w = SPEC.walls.find((x) => x.id === id);
        return w ? { id: w.id, tag: "建筑墙体/隔断", name: w.name, material: w.material, acoustics: w.acoustics, design_note: w.acoustics } : null;
      }
      if (k === "furniture") {
        const f = SPEC.furniture.find((x) => x.id === id);
        return f ? { id: f.id, custom: Boolean(f.custom), tag: f.custom ? "自定义构件" : "定制构件", name: f.name, material: f.material, texture: f.texture, acoustics: f.acoustics, clearance: f.clearance, smart_home: f.smart_home, design_note: f.design_note } : null;
      }
      if (k === "light") {
        const l = SPEC.lighting.find((x) => x.id === id);
        return l ? { id: l.id, tag: "无主灯散灯", name: l.name, material: `${l.kelvin}K · ${l.lumens}lm 防眩散灯`, smart_home: "手机 App 调光调色温", design_note: l.note } : null;
      }
      if (k === "smart") {
        const sm = SPEC.smart_devices.find((x) => x.id === id);
        return sm ? { id: sm.id, tag: "智能家居点位", name: sm.name, smart_home: sm.note, design_note: sm.note } : null;
      }
      return null;
    };
    el.addEventListener("pointermove", (e) => showHoverCard(getMeta(), e.clientX, e.clientY));
    el.addEventListener("pointerleave", () => showHoverCard(null));
    el.addEventListener("click", () => pinMeta(getMeta()));
  });
}

// ==================== 写实成片画廊 & 规范体检 ====================
async function loadGallery() {
  const res = await fetch("/api/renders").then((r) => r.json());
  const grid = document.getElementById("galleryGrid");
  const st = document.getElementById("renderStatusText");
  st.textContent = res.renderState.running ? `渲染中：${res.renderState.progress}` : `${res.renders.length} 张写实成片`;

  grid.innerHTML = res.renders
    .map(
      (img) => `
    <article class="render-card">
      <img class="render-thumb" src="${img.url}" alt="${escapeHtml(img.title)}" data-url="${img.url}" data-title="${escapeHtml(img.title)}" data-tag="${escapeHtml(img.tag)}" />
      <div class="render-meta">
        <div class="render-title">${escapeHtml(img.title)}</div>
        <div class="render-foot">
          <span class="render-tag">${escapeHtml(img.tag)} · ${img.sizeKB}KB</span>
          ${img.shot ? `<button class="glass-btn tiny rerender-btn" data-shot="${img.shot}">重渲</button>` : ""}
        </div>
      </div>
    </article>`
    )
    .join("");

  grid.querySelectorAll(".render-thumb").forEach((el) => {
    el.addEventListener("click", () => {
      document.getElementById("lbImg").src = el.dataset.url;
      document.getElementById("lbTitle").textContent = el.dataset.title;
      document.getElementById("lbTag").textContent = el.dataset.tag;
      document.getElementById("lightboxModal").classList.remove("hidden");
    });
  });

  grid.querySelectorAll(".rerender-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      btn.textContent = "渲染中...";
      await triggerBlenderRender(btn.dataset.shot, 56);
    });
  });
}

async function triggerBlenderRender(shot, samples = 64) {
  const r = await fetch("/api/render", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ shot, samples }),
  }).then((x) => x.json());
  if (!r.ok) {
    showToast(r.error || "启动 Blender 渲染失败");
    return;
  }
  showToast(`已启动 Blender Cycles 渲染（${shot}）`);
  pollRenderStatus();
}

let renderPollTimer = null;
function pollRenderStatus() {
  clearInterval(renderPollTimer);
  renderPollTimer = setInterval(async () => {
    const res = await fetch("/api/renders").then((r) => r.json());
    document.getElementById("renderStatusText").textContent = res.renderState.running ? `渲染中：${res.renderState.progress}` : "渲染完成";
    if (!res.renderState.running) {
      clearInterval(renderPollTimer);
      loadGallery();
    }
  }, 2500);
}

async function loadAudit() {
  const data = await fetch("/api/audit").then((r) => r.json());
  document.getElementById("auditWrap").innerHTML = `
    <header class="page-head">
      <div>
        <h1>人体工学与规范体检</h1>
        <p>由 3D New Era AI 引擎实测校验 · 全屋 ${W} × ${D}m 全景无穿行尺度</p>
      </div>
    </header>
    <div class="audit-hero">
      <div class="stat-card"><div class="stat-num">${data.score}</div><div class="stat-label">综合建筑宜居分</div></div>
      <div class="stat-card"><div class="stat-num">${data.archErrors}</div><div class="stat-label">架构冲突数</div></div>
      <div class="stat-card"><div class="stat-num">${data.roomsCount}</div><div class="stat-label">独立功能分区</div></div>
      <div class="stat-card"><div class="stat-num">≥1.30m</div><div class="stat-label">主走廊通行净宽</div></div>
    </div>
    ${(data.checks || [])
      .map(
        (c) => `
      <div class="check-card">
        <div class="check-card-head">
          <h4>${escapeHtml(c.title)}</h4>
          <span class="badge-pass">${escapeHtml(c.status)}</span>
        </div>
        <p>${escapeHtml(c.detail)}</p>
      </div>`
      )
      .join("")}
  `;
}

// ==================== 多模型管理 & Skill 技能库 ====================
function renderModelsUI() {
  const sel = document.getElementById("aiModelSelect");
  const slotSel = document.getElementById("cfgSlotSelect");
  const list = MODELS_CFG.models || [];
  sel.innerHTML = list
    .map((m) => `<option value="${escapeHtml(m.id)}">${m.supportsVision ? "👁 " : ""}${escapeHtml(m.name)}</option>`)
    .join("");
  sel.value = MODELS_CFG.activeModelId || list[0]?.id || "local_engine";

  slotSel.innerHTML = list
    .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)} (${escapeHtml(m.badge || m.provider)})</option>`)
    .join("");
  slotSel.value = sel.value;
  fillModelModalFields(slotSel.value);
}

function fillModelModalFields(slotId) {
  const m = (MODELS_CFG.models || []).find((x) => x.id === slotId);
  if (!m) return;
  document.getElementById("cfgSlotDesc").textContent = `${m.description || ""}（当前 API Key 状态：${m.apiKey ? "已配置" : m.requiresKey ? "未填 Key" : "免 Key 即用"}）`;
  document.getElementById("cfgBaseUrl").value = m.baseUrl || "";
  document.getElementById("cfgModel").value = m.model || "";
  document.getElementById("cfgApiKey").value = "";
  document.getElementById("cfgVision").checked = Boolean(m.supportsVision);
}

function renderSkillsUI() {
  const wrap = document.getElementById("skillList");
  const skills = SKILLS_DATA.skills || [];
  wrap.innerHTML = skills
    .map(
      (sk) => `
      <div class="skill-card">
        <div class="sk-top">
          <span class="sk-name"><span>${escapeHtml(sk.icon || "✨")}</span><span>${escapeHtml(sk.name)}</span></span>
          <span class="sk-cat">${escapeHtml(sk.category || "建模")}${sk.requires_image ? " · 支持图" : ""}</span>
        </div>
        <div class="sk-desc">${escapeHtml(sk.description || "")}</div>
        <div class="sk-foot">
          <div class="sk-tags">${(sk.tags || []).slice(0, 3).map((t) => `<span class="sk-tag">#${escapeHtml(t)}</span>`).join("")}</div>
          <div class="sk-btns">
            ${!sk.builtin ? `<button class="glass-btn danger tiny" data-sk-del="${escapeHtml(sk.id)}">删除</button>` : ""}
            <button class="glass-btn tiny" data-sk-fill="${escapeHtml(sk.id)}">填入</button>
            <button class="glass-btn solid tiny" data-sk-run="${escapeHtml(sk.id)}">运行</button>
          </div>
        </div>
      </div>`
    )
    .join("");

  wrap.querySelectorAll("[data-sk-run]").forEach((btn) => {
    btn.addEventListener("click", () => runSkillById(btn.dataset.skRun));
  });
  wrap.querySelectorAll("[data-sk-fill]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sk = skills.find((x) => x.id === btn.dataset.skFill);
      if (!sk) return;
      toggleSkillDrawer(false);
      document.getElementById("chatInput").value = sk.prompt_template || sk.name;
      document.getElementById("chatInput").focus();
    });
  });
  wrap.querySelectorAll("[data-sk-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const res = await fetch(`/api/skills/${encodeURIComponent(btn.dataset.skDel)}`, { method: "DELETE" }).then((r) => r.json());
      if (res.ok) {
        SKILLS_DATA = await fetch("/api/skills").then((r) => r.json());
        renderSkillsUI();
        showToast("已删除自定义 Skill");
      }
    });
  });
}

function toggleSkillDrawer(forceOpen) {
  const drawer = document.getElementById("skillDrawer");
  const chatBody = document.getElementById("aiChatBody");
  const btn = document.getElementById("btnToggleSkills");
  const open = forceOpen !== undefined ? forceOpen : drawer.classList.contains("hidden");
  drawer.classList.toggle("hidden", !open);
  chatBody.classList.toggle("hidden", open);
  btn.classList.toggle("active", open);
}

async function runSkillById(skillId) {
  const sk = (SKILLS_DATA.skills || []).find((x) => x.id === skillId);
  if (!sk) return;
  if (skillId === "export_external_skill") {
    await exportSkillMd();
    return;
  }
  toggleSkillDrawer(false);
  await sendChat(sk.prompt_template || sk.name, skillId);
}

async function exportSkillMd() {
  const res = await fetch("/api/skills/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ includeSpec: true }),
  }).then((r) => r.json());
  if (!res.ok || !res.markdown) {
    showToast("导出 SKILL.md 失败");
    return;
  }
  const blob = new Blob([res.markdown], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = res.filename || "newera-3d-interior-SKILL.md";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast(`已导出 ${a.download}，可直接导入 Claude / Cursor / Antigravity`);
}

// ==================== 多模态图片 Canvas 特征提取（imageMeta） ====================
function processReferenceImage(file) {
  if (!file || !file.type.startsWith("image/")) {
    showToast("请上传图片文件（PNG / JPG / WebP）");
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      // 1) 生成合理尺寸的 DataURL（最长边 <= 1024px，兼顾清晰度与速度）
      const maxDim = 1024;
      const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
      const outW = Math.max(1, Math.round(img.width * ratio));
      const outH = Math.max(1, Math.round(img.height * ratio));
      const outCanvas = document.createElement("canvas");
      outCanvas.width = outW;
      outCanvas.height = outH;
      outCanvas.getContext("2d").drawImage(img, 0, 0, outW, outH);
      const dataUrl = outCanvas.toDataURL("image/jpeg", 0.86);

      // 2) 离屏 64x64 Canvas 快速提取主色板、明度、饱和度与冷暖倾向
      const sCanvas = document.createElement("canvas");
      sCanvas.width = 64;
      sCanvas.height = 64;
      const sCtx = sCanvas.getContext("2d");
      sCtx.drawImage(img, 0, 0, 64, 64);
      const pixels = sCtx.getImageData(0, 0, 64, 64).data;

      const buckets = new Map();
      let lumSum = 0;
      let satSum = 0;
      let warmScore = 0;
      const count = 64 * 64;

      for (let i = 0; i < pixels.length; i += 4) {
        const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        lumSum += (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        satSum += max === 0 ? 0 : (max - min) / max;
        warmScore += (r - b) / 255;
        const qr = Math.round(r / 32) * 32;
        const qg = Math.round(g / 32) * 32;
        const qb = Math.round(b / 32) * 32;
        const key = `${Math.min(255, qr)},${Math.min(255, qg)},${Math.min(255, qb)}`;
        buckets.set(key, (buckets.get(key) || 0) + 1);
      }

      const dominantColors = [...buckets.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([k]) => {
          const [r, g, b] = k.split(",").map(Number);
          return "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
        });

      const luminance = Number((lumSum / count).toFixed(2));
      const saturation = Number((satSum / count).toFixed(2));
      const avgWarm = warmScore / count;
      const tone =
        luminance < 0.34
          ? "dark_industrial"
          : saturation < 0.12
          ? avgWarm > 0.03
            ? "warm_monochrome"
            : "cool_monochrome"
          : avgWarm > 0.05
          ? "warm_minimal"
          : "cool_modern";

      const meta = {
        filename: file.name,
        width: img.width,
        height: img.height,
        aspectRatio: Number((img.width / img.height).toFixed(2)),
        dominantColors,
        luminance,
        saturation,
        tone,
      };

      pendingImage = { dataUrl, meta };
      showPendingImagePreview();
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function showPendingImagePreview() {
  const bar = document.getElementById("imgPreviewBar");
  if (!pendingImage) {
    bar.classList.add("hidden");
    return;
  }
  document.getElementById("imgPreviewThumb").src = pendingImage.dataUrl;
  document.getElementById("imgPreviewName").textContent = pendingImage.meta.filename || "已选参考图";
  const toneLabels = {
    dark_industrial: "深邃工业",
    warm_monochrome: "暖灰极简",
    cool_monochrome: "冷调黑白",
    warm_minimal: "温润侘寂",
    cool_modern: "现代冷色",
  };
  const dots = (pendingImage.meta.dominantColors || [])
    .map((c) => `<span class="swatch-dot" style="background:${escapeHtml(c)}"></span>`)
    .join("");
  document.getElementById("imgPreviewSwatches").innerHTML = `${dots}<span>${toneLabels[pendingImage.meta.tone] || "已提取色板"}</span>`;
  bar.classList.remove("hidden");
}

// ==================== AI 多模态对话与 Actions 执行 ====================
function appendMsg(role, text, opts = {}) {
  const log = document.getElementById("chatLog");
  const div = document.createElement("div");
  div.className = `msg ${role}`;
  const imgHtml = opts.imageDataUrl ? `<img class="msg-img" src="${opts.imageDataUrl}" alt="参考图" />` : "";
  const formatted = escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\n/g, "<br/>");
  const badgesHtml =
    opts.badges && opts.badges.length
      ? `<div class="msg-action-badges">${opts.badges.map((b) => `<span class="act-badge">${escapeHtml(b)}</span>`).join("")}</div>`
      : "";
  div.innerHTML = `${imgHtml}<div class="msg-body">${formatted}</div>${badgesHtml}`;
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
}

async function executeAiActions(actions = [], updatedSpec = null) {
  const badges = [];
  let needRebuild = false;
  let lastAddedItem = null;

  if (updatedSpec && Array.isArray(updatedSpec.rooms)) {
    SPEC = updatedSpec;
    needRebuild = true;
  }

  for (const act of actions) {
    if (act.type === "apply_layout") {
      const lid = act.layoutId || act.layout;
      if (lid) {
        await applyLayout(lid);
        needRebuild = false;
        badges.push("切换布局");
      }
    } else if (act.type === "apply_style") {
      const sk = act.styleKey || act.style;
      if (sk) {
        activeStyleKey = sk;
        needRebuild = true;
        badges.push(`风格:${getStyleByKey(sk).name}`);
      }
    } else if (act.type === "add_furniture" && act.item) {
      if (!SPEC.furniture.some((x) => x.id === act.item.id)) {
        SPEC.furniture.push({ custom: true, ...act.item });
      }
      lastAddedItem = act.item;
      needRebuild = true;
      badges.push(`生成:${act.item.name}`);
    } else if (act.type === "set_night") {
      applyNightMode(act.value);
      badges.push(act.value ? "夜间无主灯" : "昼间日光");
    } else if (act.type === "set_balcony_door") {
      const open = act.open !== undefined ? act.open : act.value;
      animState.balconyDoorOpen = Boolean(open);
      document.getElementById("chkBalconyDoor").checked = animState.balconyDoorOpen;
      badges.push(animState.balconyDoorOpen ? "展开阳台口袋门" : "闭合阳台门");
    } else if (act.type === "set_tv_drawer") {
      const open = act.open !== undefined ? act.open : act.value;
      animState.tvDrawer = Boolean(open);
      document.getElementById("chkTvDrawer").checked = animState.tvDrawer;
      badges.push(animState.tvDrawer ? "展开电视柜" : "收起电视柜");
    } else if (act.type === "set_closet_open") {
      const open = act.open !== undefined ? act.open : act.value;
      animState.closetOpen = Boolean(open);
      document.getElementById("chkClosetOpen").checked = animState.closetOpen;
      badges.push("衣帽间感应灯");
    } else if (act.type === "set_study_blind") {
      const closed = act.closed !== undefined ? act.closed : act.value;
      animState.studyBlind = Boolean(closed);
      document.getElementById("chkStudyBlind").checked = animState.studyBlind;
      badges.push(animState.studyBlind ? "书房投影暗房" : "收起遮光帘");
    } else if (act.type === "toggle_clearance_overlay") {
      animState.robotPath = Boolean(act.value);
      document.getElementById("chkRobotPath").checked = animState.robotPath;
      if (refs.robotPathGroup) refs.robotPathGroup.visible = animState.robotPath;
      badges.push("扫地机通道");
    } else if (act.type === "switch_tab") {
      switchTab(act.tab);
    } else if (act.type === "trigger_render") {
      await triggerBlenderRender(act.shot || act.view || "01_living_panoramic", act.samples || 64);
      badges.push("触发 Cycles 渲染");
    } else if (act.type === "export_skill_md") {
      await exportSkillMd();
      badges.push("导出 SKILL.md");
    }
  }

  if (needRebuild) {
    rebuildScene(SPEC, activeStyleKey, false);
    render2DPlan();
    renderDesignPanels();
  }

  // 相机聚焦与高亮在热重建后执行，避免引用丢失
  for (const act of actions) {
    if (act.type === "camera") {
      switchTab("view3d");
      goCamera(act.id || act.view);
    } else if (act.type === "highlight") {
      const f = (SPEC.furniture || []).find((x) => x.id === act.id);
      if (f) {
        pinMeta({ id: f.id, custom: Boolean(f.custom), tag: (SPEC.rooms || []).find((r) => r.id === f.room)?.name || "构件", ...f });
      }
    }
  }

  if (lastAddedItem) {
    switchTab("view3d");
    focusFurniture(lastAddedItem);
    pinMeta({
      id: lastAddedItem.id,
      custom: true,
      tag: (SPEC.rooms || []).find((r) => r.id === lastAddedItem.room)?.name || "AI 生成构件",
      ...lastAddedItem,
    });
  }

  return badges;
}

async function sendChat(msg, skillId = null) {
  const cleanMsg = (msg || "").trim();
  if (!cleanMsg && !pendingImage) return;

  toggleAiSheet(true);
  toggleSkillDrawer(false);

  const imgToSend = pendingImage;
  pendingImage = null;
  showPendingImagePreview();

  appendMsg("user", cleanMsg || "请根据这张参考图为当前空间建模或匹配材质风格", {
    imageDataUrl: imgToSend?.dataUrl,
  });

  const sendBtn = document.querySelector(".send-circle");
  sendBtn.disabled = true;

  try {
    const modelId = document.getElementById("aiModelSelect").value || MODELS_CFG.activeModelId;
    const res = await fetch("/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: cleanMsg || "请结合上传的参考图进行空间风格匹配或单件家具建模",
        imageDataUrl: imgToSend?.dataUrl || null,
        imageMeta: imgToSend?.meta || null,
        skillId,
        modelId,
        currentStyle: activeStyleKey,
        currentLayout: activeLayoutId,
        autoPersist: true,
      }),
    }).then((r) => r.json());

    if (res.warning) appendMsg("ai", `提示：${res.warning}`);
    const badges = await executeAiActions(res.actions || [], res.updatedSpec || null);
    appendMsg("ai", res.reply || "已完成空间指令执行。", { badges });
  } catch (err) {
    appendMsg("ai", `请求失败：${err.message}`);
  } finally {
    sendBtn.disabled = false;
  }
}

// ==================== 点击展开 Dock & 全局交互辅助 ====================
function closeDockPopovers() {
  document.querySelectorAll(".dock-popover").forEach((p) => p.classList.add("hidden"));
  document.querySelectorAll(".dock-btn[data-pop]").forEach((b) => b.classList.remove("active"));
}

function toggleDockPopover(btn) {
  const target = document.getElementById(btn.dataset.pop);
  const wasHidden = target.classList.contains("hidden");
  closeDockPopovers();
  if (wasHidden) {
    target.classList.remove("hidden");
    btn.classList.add("active");
  }
}

function toggleAiSheet(forceOpen) {
  const sheet = document.getElementById("aiSheet");
  const btn = document.getElementById("dockAi");
  const open = forceOpen !== undefined ? forceOpen : sheet.classList.contains("collapsed");
  sheet.classList.toggle("collapsed", !open);
  btn.classList.toggle("active", open);
  if (open) closeDockPopovers();
}

function switchTab(tabId) {
  document.querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabId));
  document.querySelectorAll(".stage-pane").forEach((p) => p.classList.toggle("active", p.id === `pane-${tabId}`));
  showHoverCard(null);
  closeDockPopovers();
  if (tabId === "plan2d") render2DPlan();
  if (tabId === "gallery") loadGallery();
  if (tabId === "audit") loadAudit();
}

let toastTimer = null;
function showToast(text) {
  const bar = document.getElementById("toastBar");
  bar.textContent = text;
  bar.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => bar.classList.add("hidden"), 2600);
}

function escapeHtml(s) {
  return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function refreshEngineStatus() {
  const st = await fetch("/api/status").then((r) => r.json());
  document.getElementById("mcpDot").classList.toggle("online", st.neweraOnline);
  document.getElementById("mcpLabel").textContent = st.neweraOnline ? "MCP 在线" : "MCP";
  document.getElementById("mcpCodeBox").textContent = JSON.stringify({ mcpServers: { "newera-bauhaus": { url: st.mcpUrl } } }, null, 2);
}

// ==================== 启动初始化 ====================
async function boot() {
  const [specRes, presetsRes, modelsRes, skillsRes] = await Promise.all([
    fetch("/api/spec").then((r) => r.json()),
    fetch("/api/presets").then((r) => r.json()),
    fetch("/api/models").then((r) => r.json()),
    fetch("/api/skills").then((r) => r.json()),
  ]);

  SPEC = specRes;
  PRESETS = presetsRes;
  MODELS_CFG = modelsRes;
  SKILLS_DATA = skillsRes;

  activeLayoutId = presetsRes.activeLayoutId || specRes.meta?.layout_id || "panoramic_south_flagship";
  activeStyleKey = presetsRes.activeStyleKey || specRes.meta?.style_id || "bauhaus_bw";

  initThree();
  renderDesignPanels();
  renderModelsUI();
  renderSkillsUI();
  render2DPlan();
  loadGallery();
  loadAudit();
  refreshEngineStatus();

  // 顶部视图分段切换
  document.querySelectorAll(".seg-btn").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));

  // 底部 Dock 点击展开
  document.querySelectorAll(".dock-btn[data-pop]").forEach((btn) => btn.addEventListener("click", () => toggleDockPopover(btn)));
  document.getElementById("dockAi").addEventListener("click", () => toggleAiSheet());
  document.getElementById("btnCloseAiSheet").addEventListener("click", () => toggleAiSheet(false));
  document.getElementById("dockTheme").addEventListener("click", () => {
    applyNightMode(!animState.night);
    if (document.getElementById("pane-plan2d").classList.contains("active")) render2DPlan();
  });

  // 视角切换（自动收起）
  document.querySelectorAll(".cam-pill").forEach((b) => {
    b.addEventListener("click", () => {
      switchTab("view3d");
      goCamera(b.dataset.cam);
      closeDockPopovers();
    });
  });

  // 布局与样式四段式 Tab + 家具分类筛选
  document.querySelectorAll("#designTabs .mini-seg").forEach((btn) => {
    btn.addEventListener("click", () => {
      const t = btn.dataset.dtab;
      document.querySelectorAll("#designTabs .mini-seg").forEach((b) => b.classList.toggle("active", b === btn));
      document.querySelectorAll(".design-pane").forEach((p) => p.classList.toggle("active", p.id === `dpane-${t}`));
    });
  });
  document.querySelectorAll("#tplCatBar .tpl-cat").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeFurnitureCat = btn.dataset.fcat || "all";
      document.querySelectorAll("#tplCatBar .tpl-cat").forEach((b) => b.classList.toggle("active", b === btn));
      renderFurnitureTemplates();
    });
  });
  document.getElementById("btnResetLayout").addEventListener("click", () => applyLayout(null, true));
  document.getElementById("btnUndoFurn").addEventListener("click", undoCustomFurniture);

  // 自定义参数化家具表单提交
  document.getElementById("customFurnForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("cfName").value.trim();
    if (!name) return;
    const clearMm = Number(document.getElementById("cfClear").value) || 0;
    await createCustomFurniture({
      name,
      room: document.getElementById("cfRoom").value,
      kind: document.getElementById("cfKind").value,
      size: [
        Number(document.getElementById("cfW").value) || 1.2,
        Number(document.getElementById("cfD").value) || 0.65,
        Number(document.getElementById("cfH").value) || 0.78,
      ],
      z: clearMm / 1000,
      color: document.getElementById("cfColor").value,
      material: document.getElementById("cfMaterial").value,
      clearance: clearMm >= 150 ? `离地净空 ${clearMm}mm（满足扫地机 ≥150mm 通行标准）` : `离地 ${clearMm}mm`,
      design_note: "用户通过快速参数化建模面板实时创建",
    });
    document.getElementById("cfName").value = "";
  });

  // Control Center 交互开关
  document.getElementById("chkBalconyDoor").addEventListener("change", (e) => (animState.balconyDoorOpen = e.target.checked));
  document.getElementById("chkNight").addEventListener("change", (e) => applyNightMode(e.target.checked));
  document.getElementById("chkTvDrawer").addEventListener("change", (e) => (animState.tvDrawer = e.target.checked));
  document.getElementById("chkClosetOpen").addEventListener("change", (e) => (animState.closetOpen = e.target.checked));
  document.getElementById("chkStudyBlind").addEventListener("change", (e) => (animState.studyBlind = e.target.checked));
  document.getElementById("chkRobotPath").addEventListener("change", (e) => {
    animState.robotPath = e.target.checked;
    if (refs.robotPathGroup) refs.robotPathGroup.visible = animState.robotPath;
  });
  document.getElementById("chkCeiling").addEventListener("change", (e) => {
    animState.showCeiling = e.target.checked;
    if (refs.ceilingGroup) refs.ceilingGroup.visible = animState.showCeiling;
  });

  // 2D 图层开关
  document.getElementById("btnToggleLayers").addEventListener("click", () => {
    document.getElementById("layerPopover").classList.toggle("hidden");
  });
  ["layerRooms", "layerAcoustics", "layerLights", "layerSmart", "layerRobot"].forEach((id) => {
    document.getElementById(id).addEventListener("change", render2DPlan);
  });

  // Esc 自动收起全部浮层与弹窗
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeDockPopovers();
      toggleAiSheet(false);
      document.querySelectorAll(".modal-backdrop").forEach((m) => m.classList.add("hidden"));
    }
  });

  // 左下角锁定详情卡 & 备注编辑 & 删除
  document.getElementById("btnClosePin").addEventListener("click", () => document.getElementById("pinnedDrawer").classList.add("hidden"));
  document.getElementById("btnDeleteSelected").addEventListener("click", () => {
    if (refs.pinnedMeta?.custom) deleteCustomFurniture(refs.pinnedMeta.id);
  });
  document.getElementById("btnAskSelected").addEventListener("click", () => {
    if (refs.pinnedMeta) sendChat(`请详细解析「${refs.pinnedMeta.name}」的材质工艺与净空设计`);
  });
  document.getElementById("btnEditNote").addEventListener("click", () => {
    if (!refs.pinnedMeta) return;
    document.getElementById("noteModalTitle").textContent = `编辑备注 · ${refs.pinnedMeta.name}`;
    document.getElementById("editMat").value = refs.pinnedMeta.material || "";
    document.getElementById("editAcoustics").value = refs.pinnedMeta.acoustics || "";
    document.getElementById("editClearance").value = refs.pinnedMeta.clearance || "";
    document.getElementById("editDesignNote").value = refs.pinnedMeta.design_note || "";
    document.getElementById("noteModal").classList.remove("hidden");
  });
  document.getElementById("btnSaveNote").addEventListener("click", async () => {
    if (!refs.pinnedMeta) return;
    const payload = {
      id: refs.pinnedMeta.id,
      material: document.getElementById("editMat").value.trim(),
      acoustics: document.getElementById("editAcoustics").value.trim(),
      clearance: document.getElementById("editClearance").value.trim(),
      design_note: document.getElementById("editDesignNote").value.trim(),
    };
    await fetch("/api/spec/note", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    Object.assign(refs.pinnedMeta, payload);
    pinMeta(refs.pinnedMeta);
    document.getElementById("noteModal").classList.add("hidden");
    showToast("工艺备注已保存");
  });
  document.getElementById("btnCancelNote").addEventListener("click", () => document.getElementById("noteModal").classList.add("hidden"));
  document.getElementById("btnCloseNoteModal").addEventListener("click", () => document.getElementById("noteModal").classList.add("hidden"));

  // AI 面板：模型切换、Skill 库、新建/导出 Skill、上传/拖拽图片、对话发送
  document.getElementById("aiModelSelect").addEventListener("change", async (e) => {
    const activeModelId = e.target.value;
    await fetch("/api/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ activeModelId }),
    });
    MODELS_CFG.activeModelId = activeModelId;
    const m = MODELS_CFG.models.find((x) => x.id === activeModelId);
    showToast(`已切换 AI 引擎：${m?.name || activeModelId}`);
  });

  document.getElementById("btnToggleSkills").addEventListener("click", () => toggleSkillDrawer());
  document.getElementById("btnCloseSkillDrawer").addEventListener("click", () => toggleSkillDrawer(false));
  document.getElementById("btnExportSkillMd").addEventListener("click", exportSkillMd);
  document.getElementById("btnExportSkillFromMcp").addEventListener("click", exportSkillMd);

  document.getElementById("btnNewSkill").addEventListener("click", () => {
    document.getElementById("skName").value = "";
    document.getElementById("skDesc").value = "";
    document.getElementById("skPrompt").value = "";
    document.getElementById("skillModal").classList.remove("hidden");
  });
  document.getElementById("btnCloseSkillModal").addEventListener("click", () => document.getElementById("skillModal").classList.add("hidden"));
  document.getElementById("btnCancelSkill").addEventListener("click", () => document.getElementById("skillModal").classList.add("hidden"));
  document.getElementById("btnSaveSkill").addEventListener("click", async () => {
    const name = document.getElementById("skName").value.trim();
    const prompt_template = document.getElementById("skPrompt").value.trim();
    if (!name || !prompt_template) {
      showToast("请填写 Skill 名称和提示词模板");
      return;
    }
    const res = await fetch("/api/skills", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        category: document.getElementById("skCategory").value.trim() || "自定义建模",
        icon: document.getElementById("skIcon").value.trim() || "🧩",
        description: document.getElementById("skDesc").value.trim() || prompt_template,
        prompt_template,
      }),
    }).then((r) => r.json());
    if (res.ok) {
      SKILLS_DATA = await fetch("/api/skills").then((r) => r.json());
      renderSkillsUI();
      document.getElementById("skillModal").classList.add("hidden");
      showToast(`已创建 Skill：${name}`);
    }
  });

  // 图片上传与拖拽支持
  document.getElementById("btnAttachImg").addEventListener("click", () => document.getElementById("chatImageFile").click());
  document.getElementById("chatImageFile").addEventListener("change", (e) => {
    if (e.target.files?.[0]) processReferenceImage(e.target.files[0]);
    e.target.value = "";
  });
  document.getElementById("btnClearImg").addEventListener("click", () => {
    pendingImage = null;
    showPendingImagePreview();
  });

  const aiSheet = document.getElementById("aiSheet");
  const dropOverlay = document.getElementById("aiDropOverlay");
  aiSheet.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropOverlay.classList.remove("hidden");
  });
  aiSheet.addEventListener("dragleave", (e) => {
    if (!aiSheet.contains(e.relatedTarget)) dropOverlay.classList.add("hidden");
  });
  aiSheet.addEventListener("drop", (e) => {
    e.preventDefault();
    dropOverlay.classList.add("hidden");
    const file = e.dataTransfer?.files?.[0];
    if (file) processReferenceImage(file);
  });

  document.getElementById("chatForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const inp = document.getElementById("chatInput");
    const v = inp.value.trim();
    inp.value = "";
    sendChat(v);
  });

  document.querySelectorAll(".q-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.skill) runSkillById(btn.dataset.skill);
      else sendChat(btn.dataset.q);
    });
  });

  // 画廊 / 灯箱 / 原生端 / MCP
  document.getElementById("btnRefreshGallery").addEventListener("click", loadGallery);
  document.getElementById("btnCloseLb").addEventListener("click", () => document.getElementById("lightboxModal").classList.add("hidden"));
  document.getElementById("lightboxModal").addEventListener("click", (e) => {
    if (e.target.id === "lightboxModal") document.getElementById("lightboxModal").classList.add("hidden");
  });
  document.getElementById("btnOpenNative").addEventListener("click", async () => {
    const r = await fetch("/api/open-native", { method: "POST" }).then((x) => x.json());
    if (!r.ok) showToast(r.error || "无法启动原生端");
  });

  document.getElementById("btnMcpInfo").addEventListener("click", () => {
    refreshEngineStatus();
    document.getElementById("mcpModal").classList.remove("hidden");
  });
  document.getElementById("btnCloseMcpModal").addEventListener("click", () => document.getElementById("mcpModal").classList.add("hidden"));
  document.getElementById("btnCopyMcp").addEventListener("click", () => {
    navigator.clipboard.writeText(document.getElementById("mcpCodeBox").textContent);
    document.getElementById("btnCopyMcp").textContent = "已复制 ✓";
    setTimeout(() => (document.getElementById("btnCopyMcp").textContent = "复制 JSON"), 1600);
  });
  document.getElementById("btnTestMcp").addEventListener("click", async () => {
    const out = document.getElementById("mcpTestOut");
    out.classList.remove("hidden");
    out.textContent = "调用 newera.exe MCP home(detail=summary)...";
    const r = await fetch("/api/newera/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tool: "home", args: { detail: "summary" } }),
    }).then((x) => x.json());
    out.textContent = r.ok ? r.data : `错误: ${r.error}`;
  });

  // 多模型配置弹窗
  document.getElementById("btnAiConfig").addEventListener("click", () => {
    renderModelsUI();
    document.getElementById("aiModal").classList.remove("hidden");
  });
  document.getElementById("cfgSlotSelect").addEventListener("change", (e) => fillModelModalFields(e.target.value));
  document.getElementById("btnCloseAiModal").addEventListener("click", () => document.getElementById("aiModal").classList.add("hidden"));
  document.getElementById("btnSaveAiCfg").addEventListener("click", async () => {
    const id = document.getElementById("cfgSlotSelect").value;
    const body = {
      id,
      baseUrl: document.getElementById("cfgBaseUrl").value.trim(),
      model: document.getElementById("cfgModel").value.trim(),
      supportsVision: document.getElementById("cfgVision").checked,
      setActive: true,
    };
    const keyVal = document.getElementById("cfgApiKey").value.trim();
    if (keyVal) body.apiKey = keyVal;
    await fetch("/api/models", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    MODELS_CFG = await fetch("/api/models").then((r) => r.json());
    renderModelsUI();
    document.getElementById("aiModal").classList.add("hidden");
    showToast("模型配置已保存并设为当前引擎");
  });
  document.getElementById("btnUseLocalEngine").addEventListener("click", async () => {
    await fetch("/api/models", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ activeModelId: "local_engine" }) });
    MODELS_CFG = await fetch("/api/models").then((r) => r.json());
    renderModelsUI();
    document.getElementById("aiModal").classList.add("hidden");
    showToast("已切回零 Key 本地建筑智能引擎");
  });
}

boot();

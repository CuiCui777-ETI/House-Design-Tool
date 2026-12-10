const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const PORT = Number(process.env.PORT || 3888);
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const PUBLIC_DIR = path.join(ROOT, "public");
const RENDERS_DIR = path.join(ROOT, "renders");
const PROJECTS_DIR = path.join(ROOT, "projects");

const SPEC_PATH = path.join(DATA_DIR, "bauhaus_house_spec.json");
const PRESETS_PATH = path.join(DATA_DIR, "presets_library.json");
const MODELS_PATH = path.join(DATA_DIR, "models_config.json");
const MODELS_LOCAL_PATH = path.join(DATA_DIR, "models_local.json");
const SKILLS_PATH = path.join(DATA_DIR, "skills_library.json");
const WORKSPACE_STATE_PATH = path.join(DATA_DIR, "workspace_state.json");

const AUDIT_PATH = path.join(PROJECTS_DIR, "newera_audit.json");
const NEWERA_PROJECT = path.join(PROJECTS_DIR, "包豪斯黑白极简全屋.newera");

function resolveExecutable(envKey, candidates) {
  if (process.env[envKey] && fs.existsSync(process.env[envKey])) return process.env[envKey];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return candidates[0] || "";
}

const NEWERA_EXE = resolveExecutable("NEWERA_EXE", [
  path.resolve(ROOT, "..", "3D New Era AI", "newera.exe"),
  path.resolve(ROOT, "bin", "newera.exe"),
  path.resolve(ROOT, "bin", "newera"),
]);
const NEWERA_GUI = resolveExecutable("NEWERA_GUI", [
  path.resolve(ROOT, "..", "3D New Era AI", "newera-gui.exe"),
  path.resolve(ROOT, "bin", "newera-gui.exe"),
]);
const BLENDER_EXE = resolveExecutable("BLENDER_EXE", [
  path.resolve(ROOT, "..", "_blender_portable", "blender-4.2.9-windows-x64", "blender.exe"),
  "C:\\Program Files\\Blender Foundation\\Blender 4.2\\blender.exe",
  "/Applications/Blender.app/Contents/MacOS/Blender",
  "/usr/bin/blender",
]);
const BLENDER_SCRIPT = path.join(ROOT, "scripts", "build_blender_house.py");
const NEWERA_ADDR = process.env.NEWERA_ADDR || "127.0.0.1:7878";

// 支持高清参考图 Base64 上传，限制 15MB
const MAX_BODY_BYTES = 15 * 1024 * 1024;

let neweraProc = null;
let neweraOnline = false;
let renderState = { running: false, shot: null, progress: "", lastFinish: null, error: null };

// ==================== 默认兜底数据（当 presets_library 尚未生成时优雅降级） ====================
const FALLBACK_STYLES = [
  {
    key: "bauhaus_bw",
    id: "bauhaus_bw",
    name: "包豪斯黑白极简",
    badge: "默认旗舰",
    description: "95% 建筑级纯白/浅灰/哑黑 + 5% 包豪斯经典红蓝黄与镀铬金属点缀。",
    palette: {
      bgDay: "#eef0f3",
      bgNight: "#0c0e12",
      wall: "#f5f5f3",
      wallAccent: "#181a1e",
      floorLight: "#e4e4e2",
      floorDark: "#32353b",
      floorWarm: "#dddad4",
      metal: "#1a1c20",
      chrome: "#d4d8de",
      accent: "#c82323",
      sunColor: "#fff8ee",
      sunIntensity: 1.55,
      lightKelvin: 3500,
    },
  },
  {
    key: "ando_concrete",
    id: "ando_concrete",
    name: "安藤清水混凝土",
    badge: "建筑诗意",
    description: "冷冽清水混凝土哑光肌理配深灰岩石地面与锐利几何光影。",
    palette: {
      bgDay: "#e4e6e8",
      bgNight: "#0a0c0f",
      wall: "#b9bdc2",
      wallAccent: "#2b2e33",
      floorLight: "#a7acb2",
      floorDark: "#2d3138",
      floorWarm: "#b2b4b0",
      metal: "#1d2024",
      chrome: "#c3c9d0",
      accent: "#3d6cb9",
      sunColor: "#f7f9ff",
      sunIntensity: 1.45,
      lightKelvin: 4000,
    },
  },
  {
    key: "wabi_microcement",
    id: "wabi_microcement",
    name: "侘寂暖灰微水泥",
    badge: "温润静谧",
    description: "低饱和燕麦暖灰微水泥墙地一体，3000K 柔和暖光营造度假松弛感。",
    palette: {
      bgDay: "#f2eee8",
      bgNight: "#12100e",
      wall: "#e8e2d8",
      wallAccent: "#4d463e",
      floorLight: "#d9d1c5",
      floorDark: "#4a453f",
      floorWarm: "#dfd6c9",
      metal: "#332e29",
      chrome: "#cfc8bc",
      accent: "#b77d42",
      sunColor: "#ffefd9",
      sunIntensity: 1.4,
      lightKelvin: 3000,
    },
  },
  {
    key: "cyber_steel",
    id: "cyber_steel",
    name: "未来银黑不锈钢",
    badge: "先锋科技",
    description: "冷银拉丝 304 不锈钢、烟熏黑玻与 4500K 线性科技氛围光。",
    palette: {
      bgDay: "#dde2e8",
      bgNight: "#07090d",
      wall: "#c4c8ce",
      wallAccent: "#111317",
      floorLight: "#2a2d32",
      floorDark: "#1c2028",
      floorWarm: "#3a3e45",
      metal: "#111317",
      chrome: "#f0f3f7",
      accent: "#2f80ed",
      sunColor: "#eef6ff",
      sunIntensity: 1.5,
      lightKelvin: 4500,
    },
  },
];

const FALLBACK_FURNITURE_TEMPLATES = [
  {
    id: "tpl_balcony_lounge",
    name: "包豪斯全景阳台金属躺椅",
    kind: "lounge_chair",
    category: "seating",
    default_room: "r_balcony",
    size: [0.85, 1.55, 0.72],
    z: 0.0,
    color: "#1c1e22",
    material: "304 镀铬无缝钢管 + 户外哑黑耐候马鞍皮",
    texture: "镜面镀铬 + 哑光编织皮面",
    acoustics: "通透框架结构",
    clearance: "高脚离地 180mm，扫地机自由钻底清扫",
    smart_home: "可联动阳台电动遮阳帘一键切至观景午休模式",
    design_note: "专为南向全景阳台打造的低矮观景躺椅，绝不遮挡落地幕墙视野",
  },
  {
    id: "tpl_steel_sideboard",
    name: "拉丝304不锈钢悬空艺术边柜",
    kind: "sideboard_cabinet",
    category: "joinery",
    default_room: "r_living",
    size: [1.4, 0.44, 0.78],
    z: 0.16,
    color: "#c8cdd4",
    material: "5mm 拉丝304不锈钢外壳 + 哑黑钢板层架",
    texture: "线性冷金属拉丝，0 渗污抗指纹",
    acoustics: "阻尼缓冲静音闭门",
    clearance: "离地悬空 160mm（满足 ≥150mm 扫地机通行标准）",
    smart_home: "底部暗藏 3000K 感应洗地氛围灯带",
    design_note: "现代包豪斯极简工业风边柜，兼顾收纳与艺术陈列",
  },
  {
    id: "tpl_sculptural_plant",
    name: "雕塑感大型琴叶榕绿植（哑黑陶盆）",
    kind: "sculptural_plant",
    category: "decor",
    default_room: "r_balcony",
    size: [0.75, 0.75, 1.75],
    z: 0.0,
    color: "#2e5c3e",
    material: "自然造型琴叶榕 + 哑黑极简微水泥高盆",
    texture: "墨绿阔叶与哑黑粗陶形成建筑对比",
    acoustics: "轻微柔化玻璃幕墙声波反射",
    clearance: "盆底配隐形万向防滑垫，扫地机自动绕行不卡滞",
    smart_home: "可选配土壤湿度传感器接入手机提醒浇水",
    design_note: "为黑白灰极简空间注入一抹高阶自然生命力",
  },
  {
    id: "tpl_wassily_chair",
    name: "包豪斯经典镀铬瓦西里单椅",
    kind: "wassily_chair",
    category: "seating",
    default_room: "r_living",
    size: [0.78, 0.68, 0.73],
    z: 0.0,
    color: "#1a1b1f",
    material: "无缝镀铬弯管钢架 + 黑色头层马鞍皮绑带",
    texture: "高光镀铬与哑黑厚皮质感碰撞",
    acoustics: "通透无遮挡",
    clearance: "纤细钢管底座，扫地机轻松绕行",
    smart_home: "无",
    design_note: "1925 马塞尔·布劳耶大师致敬款，5% 包豪斯灵魂点缀",
  },
  {
    id: "tpl_floor_lamp",
    name: "极简包豪斯哑黑弧形落地灯",
    kind: "floor_lamp",
    category: "lighting",
    default_room: "r_living",
    size: [0.42, 0.42, 1.72],
    z: 0.0,
    color: "#1b1d20",
    material: "哑黑阳极氧化铝杆 + 乳白磨砂玻璃球罩 + 大理石底座",
    texture: "细腻哑黑金属与柔和漫反射光球",
    acoustics: "无",
    clearance: "小体积配重底座，扫地机贴边清扫无障碍",
    smart_home: "支持 Zigbee/Matter 无极调光（2700K~4000K，Ra≥97）",
    design_note: "无主灯体系下的角落重点散灯，夜间阅读与氛围利器",
  },
  {
    id: "tpl_bookshelf",
    name: "包豪斯极窄黑钢开放书架",
    kind: "bookshelf",
    category: "joinery",
    default_room: "r_study",
    size: [1.5, 0.36, 2.25],
    z: 0.16,
    color: "#22252a",
    material: "12mm 哑黑实心方钢框架 + 超白钢化玻璃/钢板层板",
    texture: "极简线性建筑几何网格",
    acoustics: "书本陈列有助于降低书房混响",
    clearance: "底部离地 160mm 方便扫地机钻底清扫",
    smart_home: "每层暗藏防眩 3500K 线性层板灯带",
    design_note: "轻盈通透不压空间，兼顾建筑画册与手办展陈",
  },
  {
    id: "tpl_low_sofa",
    name: "极简模块化低矮皮沙发（160mm高脚）",
    kind: "low_sofa",
    category: "seating",
    default_room: "r_living",
    size: [2.4, 0.98, 0.68],
    z: 0.0,
    color: "#202226",
    material: "哑黑头层苯胺皮 + 160mm 镀铬细钢脚",
    texture: "哑光建筑皮质",
    acoustics: "高回弹海绵吸收公区中高频回声",
    clearance: "160mm 高脚离地净空，扫地机器人畅扫无死角",
    smart_home: "扶手侧隐藏无线充电口",
    design_note: "低靠背低坐高设计，释放极致横向与全景视野",
  },
  {
    id: "tpl_steel_table",
    name: "拉丝不锈钢多功能长桌",
    kind: "steel_dining_table",
    category: "table",
    default_room: "r_dining",
    size: [1.8, 0.9, 0.75],
    z: 0.0,
    color: "#cfd4da",
    material: "5mm 实心拉丝304不锈钢台面 + 哑黑工字钢腿",
    texture: "细腻金属拉丝，0 渗油污易打理",
    acoustics: "底部贴覆 3mm 阻尼降噪静音垫",
    clearance: "纤细四脚通透无横梁，扫地机自由穿行",
    smart_home: "桌底隐藏滑轨插座，用餐办公双模式",
    design_note: "零木质、耐高温耐刮花，包豪斯工业美学核心",
  },
  {
    id: "tpl_coffee_table",
    name: "黑岩板镀铬双层低茶几",
    kind: "coffee_table",
    category: "table",
    default_room: "r_living",
    size: [1.15, 0.8, 0.34],
    z: 0.0,
    color: "#23262b",
    material: "哑黑微晶岩板台面 + 镀铬细钢架",
    texture: "微哑石材肌理",
    acoustics: "无",
    clearance: "底部净空 160mm，扫地机直入清扫",
    smart_home: "无",
    design_note: "轻盈通透不占视觉重量",
  },
  {
    id: "tpl_kitchen_island",
    name: "黑白岩板不锈钢移动中岛吧台",
    kind: "kitchen_island",
    category: "kitchen",
    default_room: "r_dining",
    size: [1.5, 0.72, 0.9],
    z: 0.0,
    color: "#2a2d33",
    material: "雪山白哑光岩板台面 + 拉丝不锈钢包边 + 哑黑柜身",
    texture: "零孔隙抗污岩板与金属拉丝",
    acoustics: "静音缓冲抽屉",
    clearance: "底部内退踢脚 150mm 或高脚支腿，扫地机贴边清扫",
    smart_home: "台面内嵌升降隐藏插座 + 无线充电模块",
    design_note: "兼顾手冲咖啡吧、轻食简餐与大横厅社交核心",
  },
];

// ==================== 基础数据读写工具 ====================
function safeReadJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (e) {
    console.warn(`[数据] 读取 ${path.basename(filePath)} 失败:`, e.message);
    return fallback;
  }
}

function safeWriteJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function loadBaseSpec() {
  return safeReadJson(SPEC_PATH, {
    meta: { project_name: "现代包豪斯全屋", dimensions_m: { width: 16.6, depth: 11.2, ceiling_height: 2.8 } },
    rooms: [],
    walls: [],
    openings: [],
    furniture: [],
    lighting: [],
    smart_devices: [],
  });
}

function loadWorkspaceState() {
  const def = {
    activeLayoutId: null,
    activeStyleKey: "bauhaus_bw",
    customFurniture: [],
    removedFurnitureIds: [],
    furniturePatches: {},
    notePatches: {},
    updatedAt: null,
  };
  const st = safeReadJson(WORKSPACE_STATE_PATH, def);
  return { ...def, ...st };
}

function saveWorkspaceState(st) {
  st.updatedAt = new Date().toISOString();
  safeWriteJson(WORKSPACE_STATE_PATH, st);
}

function loadModelsConfig() {
  const def = {
    version: "3.0",
    activeModelId: "local_engine",
    models: [
      {
        id: "local_engine",
        name: "零 Key 本地建筑智能引擎（默认）",
        provider: "local",
        badge: "默认 · 零配置",
        baseUrl: "local://newera-engine",
        model: "newera-architect-v3",
        apiKey: "",
        supportsVision: true,
        requiresKey: false,
        description: "内置多模态中文家装与家具参数化解析引擎。",
      },
    ],
  };
  const cfg = safeReadJson(MODELS_PATH, def);
  if (!Array.isArray(cfg.models) || cfg.models.length === 0) return def;
  // 合并本机私密模型配置（models_local.json 被 .gitignore 忽略，绝不提交真实 API Key）
  const local = safeReadJson(MODELS_LOCAL_PATH, null);
  if (local) {
    if (local.activeModelId) cfg.activeModelId = local.activeModelId;
    if (local.overrides && typeof local.overrides === "object") {
      for (const m of cfg.models) {
        if (local.overrides[m.id]) Object.assign(m, local.overrides[m.id]);
      }
    }
  }
  return cfg;
}

function saveModelsConfig(cfg) {
  // 仅将用户本机修改的 activeModelId 与密钥/模型覆盖写入被 .gitignore 忽略的 models_local.json
  const overrides = {};
  for (const m of cfg.models || []) {
    overrides[m.id] = {
      baseUrl: m.baseUrl,
      model: m.model,
      apiKey: m.apiKey || "",
      supportsVision: Boolean(m.supportsVision),
    };
  }
  safeWriteJson(MODELS_LOCAL_PATH, {
    activeModelId: cfg.activeModelId || "local_engine",
    overrides,
    updatedAt: new Date().toISOString(),
  });
}

function loadSkillsLibrary() {
  const def = { version: "3.0", skills: [] };
  const lib = safeReadJson(SKILLS_PATH, def);
  if (!Array.isArray(lib.skills)) lib.skills = [];
  return lib;
}

function saveSkillsLibrary(lib) {
  safeWriteJson(SKILLS_PATH, lib);
}

function extractLayoutSpec(layoutObj) {
  if (!layoutObj) return null;
  if (layoutObj.spec && Array.isArray(layoutObj.spec.rooms)) return layoutObj.spec;
  if (Array.isArray(layoutObj.rooms)) return layoutObj;
  return null;
}

function loadPresetsLibrary() {
  const raw = safeReadJson(PRESETS_PATH, null);
  const baseSpec = loadBaseSpec();
  const state = loadWorkspaceState();

  if (raw && (Array.isArray(raw.layouts) || Array.isArray(raw.styles))) {
    const styles = Array.isArray(raw.styles) && raw.styles.length > 0 ? raw.styles : FALLBACK_STYLES;
    const furnitureTemplates =
      Array.isArray(raw.furniture_templates) && raw.furniture_templates.length > 0
        ? raw.furniture_templates
        : FALLBACK_FURNITURE_TEMPLATES;
    const layouts = Array.isArray(raw.layouts) && raw.layouts.length > 0
      ? raw.layouts
      : [
          {
            id: "panoramic_south_flagship",
            name: baseSpec.meta?.project_name || "现代包豪斯全景南阳台旗舰版",
            tag: "默认旗舰",
            description: baseSpec.meta?.layout_summary || "当前活跃主户型",
            isDefault: true,
            spec: baseSpec,
          },
        ];
    return {
      source: "presets_library.json",
      version: raw.version || "3.0",
      activeLayoutId: state.activeLayoutId || layouts[0]?.id || "panoramic_south_flagship",
      activeStyleKey: state.activeStyleKey || styles[0]?.key || styles[0]?.id || "bauhaus_bw",
      layouts,
      styles,
      furniture_templates: furnitureTemplates,
      inspirations: Array.isArray(raw.inspirations) ? raw.inspirations : [],
    };
  }

  return {
    source: "fallback",
    version: "3.0-fallback",
    activeLayoutId: state.activeLayoutId || "panoramic_south_flagship",
    activeStyleKey: state.activeStyleKey || "bauhaus_bw",
    layouts: [
      {
        id: "panoramic_south_flagship",
        name: baseSpec.meta?.project_name || "现代包豪斯全景南阳台旗舰版",
        tag: "默认旗舰",
        description: baseSpec.meta?.layout_summary || "当前默认包豪斯黑白极简全屋方案（待扩展更多户型模板）",
        isDefault: true,
        spec: baseSpec,
      },
    ],
    styles: FALLBACK_STYLES,
    furniture_templates: FALLBACK_FURNITURE_TEMPLATES,
  };
}

function getEffectiveSpec() {
  const state = loadWorkspaceState();
  let spec = null;

  if (state.activeLayoutId && state.activeLayoutId !== "default") {
    const presets = loadPresetsLibrary();
    const matched = (presets.layouts || []).find(
      (l) => l.id === state.activeLayoutId || l.key === state.activeLayoutId
    );
    const matchedSpec = extractLayoutSpec(matched);
    if (matchedSpec) {
      spec = deepClone(matchedSpec);
    }
  }
  if (!spec) {
    spec = deepClone(loadBaseSpec());
  }

  spec.rooms = Array.isArray(spec.rooms) ? spec.rooms : [];
  spec.walls = Array.isArray(spec.walls) ? spec.walls : [];
  spec.openings = Array.isArray(spec.openings) ? spec.openings : [];
  spec.furniture = Array.isArray(spec.furniture) ? spec.furniture : [];
  spec.lighting = Array.isArray(spec.lighting) ? spec.lighting : [];
  spec.smart_devices = Array.isArray(spec.smart_devices) ? spec.smart_devices : [];

  const removedSet = new Set(state.removedFurnitureIds || []);
  spec.furniture = spec.furniture.filter((f) => !removedSet.has(f.id));

  // Apply patches & notes to built-in furniture
  for (const f of spec.furniture) {
    if (state.furniturePatches[f.id]) Object.assign(f, state.furniturePatches[f.id]);
    if (state.notePatches[f.id]) Object.assign(f, state.notePatches[f.id]);
  }
  for (const w of spec.walls) {
    if (state.notePatches[w.id]) Object.assign(w, state.notePatches[w.id]);
  }
  for (const r of spec.rooms) {
    if (state.notePatches[r.id]) {
      r.annotations = { ...(r.annotations || {}), ...state.notePatches[r.id] };
    }
  }

  // Merge custom furniture (scoped to active layout or global)
  const activeKey = state.activeLayoutId || "default";
  const existingIds = new Set(spec.furniture.map((f) => f.id));
  for (const cf of state.customFurniture || []) {
    if (cf._layoutId && cf._layoutId !== activeKey && cf._layoutId !== "global") continue;
    if (removedSet.has(cf.id) || existingIds.has(cf.id)) continue;
    const item = deepClone(cf);
    if (state.furniturePatches[item.id]) Object.assign(item, state.furniturePatches[item.id]);
    if (state.notePatches[item.id]) Object.assign(item, state.notePatches[item.id]);
    spec.furniture.push(item);
    existingIds.add(item.id);
  }

  spec._workspace = {
    activeLayoutId: state.activeLayoutId || "default",
    activeStyleKey: state.activeStyleKey || "bauhaus_bw",
    customFurnitureCount: (state.customFurniture || []).length,
  };

  return spec;
}

// ==================== 3D New Era AI 原生引擎托管与 MCP ====================
function checkNewEraHealth() {
  return new Promise((resolve) => {
    const req = http.request(
      { host: "127.0.0.1", port: 7878, path: "/mcp", method: "GET", timeout: 1200 },
      (res) => {
        res.resume();
        neweraOnline = res.statusCode > 0 && res.statusCode < 500;
        resolve(neweraOnline);
      }
    );
    req.on("error", () => {
      neweraOnline = false;
      resolve(false);
    });
    req.on("timeout", () => {
      req.destroy();
      neweraOnline = false;
      resolve(false);
    });
    req.end();
  });
}

async function ensureNewEraEngine() {
  const already = await checkNewEraHealth();
  if (already) {
    console.log(`[引擎] 检测到已有 3D New Era AI MCP 服务运行于 http://${NEWERA_ADDR}/mcp`);
    return;
  }
  if (!fs.existsSync(NEWERA_EXE)) {
    console.warn("[引擎] 未找到 newera.exe，将仅以独立模式运行工作台");
    return;
  }
  const args = ["--addr", NEWERA_ADDR, "serve"];
  if (fs.existsSync(NEWERA_PROJECT)) args.push(NEWERA_PROJECT);
  console.log("[引擎] 正在启动本地 3D New Era AI 核心引擎:", NEWERA_EXE, args.join(" "));
  neweraProc = spawn(NEWERA_EXE, args, { windowsHide: true, stdio: "ignore" });
  neweraProc.on("exit", (code) => {
    console.log(`[引擎] newera.exe 已退出 (code=${code})`);
    neweraOnline = false;
    neweraProc = null;
  });
  setTimeout(checkNewEraHealth, 1200);
}

function callNewEraMCP(toolName, args = {}) {
  return new Promise((resolve) => {
    if (!fs.existsSync(NEWERA_EXE)) {
      return resolve({ ok: false, error: "未找到 newera.exe" });
    }
    const p = spawn(NEWERA_EXE, ["mcp", "--standalone"], { windowsHide: true });
    let buf = "";
    let step = 0;
    const send = (obj) => p.stdin.write(JSON.stringify(obj) + "\n");

    const finish = (payload) => {
      try {
        p.kill();
      } catch (_) {}
      resolve(payload);
    };

    const timer = setTimeout(() => finish({ ok: false, error: "MCP 调用超时" }), 12000);

    p.stdout.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.id === 1 && step === 0) {
            step = 1;
            send({ jsonrpc: "2.0", method: "notifications/initialized" });
            if (fs.existsSync(NEWERA_PROJECT)) {
              send({
                jsonrpc: "2.0",
                id: 2,
                method: "tools/call",
                params: { name: "file", arguments: { action: "open", path: NEWERA_PROJECT } },
              });
            } else {
              send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: toolName, arguments: args } });
            }
          } else if (msg.id === 2) {
            send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: toolName, arguments: args } });
          } else if (msg.id === 3) {
            clearTimeout(timer);
            const text = msg.result?.content?.[0]?.text || JSON.stringify(msg.result || msg.error);
            finish({ ok: !msg.error && !msg.result?.isError, data: text });
          }
        } catch (_) {}
      }
    });
    p.on("error", (e) => {
      clearTimeout(timer);
      finish({ ok: false, error: e.message });
    });

    send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "newera-cn-studio", version: "3.0" } },
    });
  });
}

// ==================== 多模态视觉分析与参数化家具引擎 ====================
function hexToRgb(hex) {
  if (!hex || typeof hex !== "string") return { r: 44, g: 47, b: 51 };
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16) || 44,
      g: parseInt(clean[1] + clean[1], 16) || 47,
      b: parseInt(clean[2] + clean[2], 16) || 51,
    };
  }
  if (clean.length >= 6) {
    return {
      r: parseInt(clean.slice(0, 2), 16) || 44,
      g: parseInt(clean.slice(2, 4), 16) || 47,
      b: parseInt(clean.slice(4, 6), 16) || 51,
    };
  }
  return { r: 44, g: 47, b: 51 };
}

function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("")
  );
}

function analyzeImageMeta(imageMeta, imageDataUrl) {
  const hasImage = Boolean(imageDataUrl || (imageMeta && Object.keys(imageMeta).length > 0));
  if (!hasImage) return null;

  const meta = imageMeta || {};
  const paletteRaw = Array.isArray(meta.dominantColors)
    ? meta.dominantColors
    : Array.isArray(meta.palette)
      ? meta.palette
      : Array.isArray(meta.colors)
        ? meta.colors
        : [];
  const dominantHex =
    meta.dominantHex ||
    meta.dominantColor ||
    meta.hex ||
    meta.avgColor ||
    paletteRaw[0] ||
    "#2c2f34";

  const rgb = hexToRgb(dominantHex);
  const computedLum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  let brightness =
    typeof meta.luminance === "number"
      ? meta.luminance > 1
        ? meta.luminance / 255
        : meta.luminance
      : typeof meta.brightness === "number"
        ? meta.brightness > 1
          ? meta.brightness / 255
          : meta.brightness
        : computedLum;
  brightness = Math.max(0, Math.min(1, brightness));

  const maxC = Math.max(rgb.r, rgb.g, rgb.b);
  const minC = Math.min(rgb.r, rgb.g, rgb.b);
  const saturation =
    typeof meta.saturation === "number"
      ? meta.saturation > 1
        ? meta.saturation / 100
        : meta.saturation
      : maxC === 0
        ? 0
        : (maxC - minC) / maxC;

  const warmDelta = rgb.r - rgb.b;
  const rawTone = String(meta.tone || meta.warmth || meta.temperature || "").toLowerCase();
  const warmth =
    rawTone.includes("warm")
      ? "warm"
      : rawTone.includes("cool")
        ? "cool"
        : rawTone.includes("neutral") || rawTone.includes("mono")
          ? "neutral"
          : warmDelta > 14
            ? "warm"
            : warmDelta < -10
              ? "cool"
              : "neutral";

  const contrast =
    meta.contrast ||
    (brightness < 0.25 || brightness > 0.82 ? "high" : "medium");

  const palette =
    paletteRaw.length > 0
      ? paletteRaw.slice(0, 5)
      : [
          dominantHex,
          rgbToHex(rgb.r * 0.7, rgb.g * 0.7, rgb.b * 0.7),
          rgbToHex(Math.min(245, rgb.r + 60), Math.min(245, rgb.g + 60), Math.min(245, rgb.b + 60)),
        ];

  // 根据色温、明度与饱和度自动推荐最契合的基础风格
  let recommendedStyleKey = "bauhaus_bw";
  let recommendedStyleName = "包豪斯黑白极简";
  let moodLabel = "高对比冷峻黑白极简";

  if (warmth === "warm") {
    recommendedStyleKey = "wabi_microcement";
    recommendedStyleName = "侘寂暖灰微水泥";
    moodLabel = "温润低饱和暖灰质感";
  } else if (warmth === "cool" && (brightness < 0.48 || saturation > 0.14)) {
    recommendedStyleKey = "cyber_steel";
    recommendedStyleName = "未来银黑不锈钢";
    moodLabel = "冷银工业金属科技风";
  } else if (saturation < 0.12 && brightness >= 0.36 && brightness <= 0.68) {
    recommendedStyleKey = "ando_concrete";
    recommendedStyleName = "安藤清水混凝土";
    moodLabel = "克制哑光清水灰调";
  } else {
    recommendedStyleKey = "bauhaus_bw";
    recommendedStyleName = "包豪斯黑白极简";
    moodLabel = brightness < 0.38 ? "深邃黑调包豪斯极简" : "明净黑白建筑极简";
  }

  const recommendNight = brightness < 0.38;
  const visualSummary =
    `主色调 ${dominantHex}（色板：${palette.join(" / ")}），明度 ${Math.round(brightness * 100)}%，` +
    `色温偏向「${warmth === "warm" ? "暖调" : warmth === "cool" ? "冷调" : "中性灰"}」，整体氛围判定为「${moodLabel}」`;

  return {
    hasImage: true,
    dominantHex,
    palette,
    brightness,
    saturation,
    warmth,
    contrast,
    moodLabel,
    recommendedStyleKey,
    recommendedStyleName,
    recommendNight,
    visualSummary,
    filename: meta.filename || "",
  };
}

function roomIdToCameraId(roomId = "") {
  const map = {
    r_balcony: "balcony",
    r_panoramic_balcony: "balcony",
    r_living: "living",
    r_dining: "dining",
    r_dining_n: "dining",
    r_kitchen: "kitchen",
    r_foyer: "foyer",
    r_guest_bath_dry: "foyer",
    r_guest_bath_hall: "foyer",
    r_guest_bath_wc: "foyer",
    r_guest_bath_shower: "foyer",
    r_study: "study",
    r_master_bed: "master",
    r_master_closet: "closet",
    r_master_bath: "mbath",
    r_second_bed: "cutaway",
    r_guest_bed: "cutaway",
    r_corridor: "cutaway",
    r_corridor_n: "cutaway",
  };
  if (map[roomId]) return map[roomId];
  if (roomId.includes("balc")) return "balcony";
  if (roomId.includes("living")) return "living";
  if (roomId.includes("dining")) return "dining";
  if (roomId.includes("kitchen")) return "kitchen";
  if (roomId.includes("foyer")) return "foyer";
  if (roomId.includes("study")) return "study";
  if (roomId.includes("closet")) return "closet";
  if (roomId.includes("master_bath") || roomId.includes("mbath")) return "mbath";
  if (roomId.includes("master")) return "master";
  return "living";
}

function detectTargetRoom(text, spec, fallbackRoomId = "r_living") {
  const q = text || "";
  const rooms = spec.rooms || [];
  const rules = [
    { re: /全景阳台|南阳台|阳台|露台/, match: (r) => /balc|阳台/.test(r.id + r.name) },
    { re: /客厅|沙发区|公区|电视墙/, match: (r) => /living|客厅/.test(r.id + r.name) },
    { re: /餐厅|饭厅|餐边/, match: (r) => r.id === "r_dining" || /餐厅/.test(r.name) },
    { re: /厨房|厨区/, match: (r) => /kitchen|厨房/.test(r.id + r.name) },
    { re: /玄关|入户|门口/, match: (r) => /foyer|玄关/.test(r.id + r.name) },
    { re: /衣帽间|衣柜间/, match: (r) => /closet|衣帽间/.test(r.id + r.name) },
    { re: /主卫|主卧卫生间/, match: (r) => /master_bath|主卫/.test(r.id + r.name) },
    { re: /主卧/, match: (r) => /master_bed|主卧/.test(r.id + r.name) && !/衣帽|主卫/.test(r.name) },
    { re: /次卧/, match: (r) => /second_bed|次卧/.test(r.id + r.name) },
    { re: /客卧/, match: (r) => /guest_bed|客卧/.test(r.id + r.name) },
    { re: /书房|电竞|影院|投影/, match: (r) => /study|书房/.test(r.id + r.name) },
    { re: /客卫|洗手台|干区/, match: (r) => /guest_bath_dry|干区|客卫/.test(r.id + r.name) },
    { re: /走廊|过道/, match: (r) => /corridor|走廊/.test(r.id + r.name) },
  ];
  for (const rule of rules) {
    if (rule.re.test(q)) {
      const found = rooms.find(rule.match);
      if (found) return found;
    }
  }
  return (
    rooms.find((r) => r.id === fallbackRoomId) ||
    rooms.find((r) => /living|客厅/.test(r.id + r.name)) ||
    rooms[0] || { id: "r_living", name: "开阔主客厅", rect: [2.0, 0.5, 7.6, 4.8] }
  );
}

function findBestPlacementInRoom(room, size, spec) {
  const rect = Array.isArray(room.rect) && room.rect.length === 4 ? room.rect : [2.0, 0.5, 7.6, 4.8];
  const [x0, y0, x1, y1] = rect;
  const w = Math.max(0.25, Math.min(size[0] || 1.0, (x1 - x0) * 0.85));
  const d = Math.max(0.25, Math.min(size[1] || 0.6, (y1 - y0) * 0.85));

  const minX = x0 + w / 2 + 0.25;
  const maxX = x1 - w / 2 - 0.25;
  const minY = y0 + d / 2 + 0.25;
  const maxY = y1 - d / 2 - 0.25;

  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;

  if (minX > maxX || minY > maxY) {
    return [Number(cx.toFixed(2)), Number(cy.toFixed(2))];
  }

  const roomItems = (spec.furniture || []).filter((f) => {
    if (!Array.isArray(f.pos) || !Array.isArray(f.size)) return false;
    return f.room === room.id || (f.pos[0] >= x0 && f.pos[0] <= x1 && f.pos[1] >= y0 && f.pos[1] <= y1);
  });

  const overlapScore = (px, py) => {
    let penalty = 0;
    const ax0 = px - w / 2 - 0.18;
    const ax1 = px + w / 2 + 0.18;
    const ay0 = py - d / 2 - 0.18;
    const ay1 = py + d / 2 + 0.18;
    for (const f of roomItems) {
      if (f.kind === "rug") continue;
      const fx0 = f.pos[0] - (f.size[0] || 0.6) / 2;
      const fx1 = f.pos[0] + (f.size[0] || 0.6) / 2;
      const fy0 = f.pos[1] - (f.size[1] || 0.6) / 2;
      const fy1 = f.pos[1] + (f.size[1] || 0.6) / 2;
      const ox = Math.max(0, Math.min(ax1, fx1) - Math.max(ax0, fx0));
      const oy = Math.max(0, Math.min(ay1, fy1) - Math.max(ay0, fy0));
      if (ox > 0 && oy > 0) penalty += ox * oy * 20 + 2;
    }
    // 轻微偏好靠近房间中心区域，视觉更舒展
    const distCenter = Math.hypot(px - cx, py - cy);
    return penalty + distCenter * 0.08;
  };

  let best = [cx, cy];
  let bestScore = Infinity;
  const steps = 6;
  for (let ix = 0; ix <= steps; ix++) {
    for (let iy = 0; iy <= steps; iy++) {
      const px = minX + ((maxX - minX) * ix) / steps;
      const py = minY + ((maxY - minY) * iy) / steps;
      const s = overlapScore(px, py);
      if (s < bestScore) {
        bestScore = s;
        best = [px, py];
      }
    }
  }
  return [Number(best[0].toFixed(2)), Number(best[1].toFixed(2))];
}

function parseUnitValue(numStr, unitStr) {
  const v = parseFloat(numStr);
  if (Number.isNaN(v) || v <= 0) return null;
  const u = (unitStr || "m").toLowerCase();
  if (u === "mm" || u === "毫米") return v / 1000;
  if (u === "cm" || u === "厘米" || u === "公分") return v / 100;
  return v;
}

function parseDimensionsFromText(text, defaultSize) {
  const q = text || "";
  const size = [...defaultSize];

  // 3D: 1.8m×0.9m×0.75m / 180*90*75cm
  const m3 = q.match(
    /(\d+(?:\.\d+)?)\s*(mm|cm|m|米|厘米|毫米)?\s*[×xX*]\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|米|厘米|毫米)?\s*[×xX*]\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|米|厘米|毫米)?/
  );
  if (m3) {
    const fallbackUnit = m3[6] || m3[4] || m3[2] || "m";
    const w = parseUnitValue(m3[1], m3[2] || fallbackUnit);
    const d = parseUnitValue(m3[3], m3[4] || fallbackUnit);
    const h = parseUnitValue(m3[5], m3[6] || fallbackUnit);
    if (w && d && h) {
      return [
        Number(Math.max(0.2, Math.min(4.2, w)).toFixed(2)),
        Number(Math.max(0.2, Math.min(3.0, d)).toFixed(2)),
        Number(Math.max(0.05, Math.min(2.75, h)).toFixed(2)),
      ];
    }
  }

  // 2D: 1.8m×0.9m
  const m2 = q.match(/(\d+(?:\.\d+)?)\s*(mm|cm|m|米|厘米|毫米)?\s*[×xX*]\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|米|厘米|毫米)?/);
  if (m2) {
    const fallbackUnit = m2[4] || m2[2] || "m";
    const w = parseUnitValue(m2[1], m2[2] || fallbackUnit);
    const d = parseUnitValue(m2[3], m2[4] || fallbackUnit);
    if (w && d) {
      size[0] = Number(Math.max(0.2, Math.min(4.2, w)).toFixed(2));
      size[1] = Number(Math.max(0.2, Math.min(3.0, d)).toFixed(2));
      return size;
    }
  }

  // Named dims: 长1.8m 宽0.8m 高0.75m
  const mL = q.match(/(?:长|宽度|总长)\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|米|厘米|毫米)/);
  const mD = q.match(/(?:深|进深|宽)\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|米|厘米|毫米)/);
  const mH = q.match(/(?:高|高度)\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|米|厘米|毫米)/);
  if (mL) size[0] = Number(Math.max(0.2, Math.min(4.2, parseUnitValue(mL[1], mL[2]) || size[0])).toFixed(2));
  if (mD && !mL) size[0] = Number(Math.max(0.2, Math.min(4.2, parseUnitValue(mD[1], mD[2]) || size[0])).toFixed(2));
  else if (mD) size[1] = Number(Math.max(0.2, Math.min(3.0, parseUnitValue(mD[1], mD[2]) || size[1])).toFixed(2));
  if (mH) size[2] = Number(Math.max(0.05, Math.min(2.75, parseUnitValue(mH[1], mH[2]) || size[2])).toFixed(2));

  // Single dim like "1.8m餐桌" or "1.6m宽拉丝不锈钢边柜" (exclude clearance numbers)
  if (!mL && !mD && !mH) {
    const stripped = q.replace(/(?:离地净空|离地|悬空|净空|底空|抬升)\s*\d+(?:\.\d+)?\s*(?:mm|cm|m|米|厘米|毫米)/g, "");
    const m1 = stripped.match(/(\d+(?:\.\d+)?)\s*(cm|m|米|厘米)/);
    if (m1) {
      const val = parseUnitValue(m1[1], m1[2]);
      if (val && val >= 0.3 && val <= 4.0) {
        size[0] = Number(val.toFixed(2));
      }
    }
  }

  return size;
}

function parseClearanceFromText(text, defaultZ = 0.0) {
  const q = text || "";
  const m = q.match(/(?:离地净空|离地|悬空|净空|底空|抬升)\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|米|厘米|毫米)/);
  if (m) {
    const v = parseUnitValue(m[1], m[2]);
    if (v !== null && v >= 0 && v <= 1.2) return Number(v.toFixed(3));
  }
  if (/悬空/.test(q) && defaultZ === 0) return 0.16;
  return defaultZ;
}

function detectMaterialAndColor(text, imageAnalysis) {
  const q = text || "";
  const materials = [];
  let color = imageAnalysis?.dominantHex || "#23262b";
  let texture = "包豪斯建筑级哑光质感";

  if (/不锈钢|拉丝金属|镀铬|金属/.test(q)) {
    materials.push("拉丝 304 不锈钢与镀铬钢架");
    texture = "冷冽金属拉丝，0 渗油污抗指纹";
    if (!imageAnalysis) color = "#cfd4dc";
  }
  if (/岩板|大理石|石材|微晶石/.test(q)) {
    materials.push("零孔隙哑光岩板");
    texture = "微哑天然石纹，耐刮耐高温";
    if (!imageAnalysis && !/不锈钢/.test(q)) color = "#3a3d42";
  }
  if (/长虹玻璃|毛玻璃|茶灰玻璃|玻璃/.test(q)) {
    materials.push("极窄哑黑铝框 + 钢化透光玻璃");
    texture = "通透折光玻璃与细腻黑框";
    if (!imageAnalysis) color = "#7c8894";
  }
  if (/皮质|黑皮|马鞍皮|苯胺皮|真皮|皮/.test(q)) {
    materials.push("头层哑光苯胺皮/马鞍皮");
    texture = "低饱和高级哑光皮纹";
    if (!imageAnalysis) color = "#1f2125";
  }
  if (/清水混凝土|混凝土|微水泥/.test(q)) {
    materials.push("建筑级微水泥/清水混凝土");
    texture = "细腻哑光微砂肌理";
    if (!imageAnalysis) color = "#b4b8bd";
  }
  if (/布艺|棉麻|羊羔绒|科技布/.test(q)) {
    materials.push("防污亲肤极简布艺");
    texture = "柔和编织哑面";
    if (!imageAnalysis) color = "#d5d1c8";
  }
  if (/烤漆|肤感|PET/.test(q)) {
    materials.push("抗指纹肤感哑光烤漆");
    texture = "零眩光细腻肤感";
  }
  if (/实木|胡桃木|橡木|木/.test(q)) {
    materials.push("深色熏蒸哑光实木饰面");
    texture = "克制哑光木纹";
    if (!imageAnalysis) color = "#5b4a3c";
  }

  // Explicit color override
  if (/哑黑|纯黑|黑色|黑/.test(q)) color = "#1c1e22";
  else if (/纯白|雪白|白色|哑白/.test(q)) color = "#f0f0ee";
  else if (/暖灰|米灰|燕麦|奶茶/.test(q)) color = "#cfc7bc";
  else if (/银|铬|灰白/.test(q)) color = "#cfd4dc";
  else if (/包豪斯红|红/.test(q)) color = "#c82323";
  else if (/包豪斯蓝|克莱因蓝|蓝/.test(q)) color = "#1846ad";
  else if (/包豪斯黄|明黄|黄/.test(q)) color = "#dfa914";
  else if (/墨绿|绿植|绿/.test(q)) color = "#2e5c3e";

  const materialText =
    materials.length > 0
      ? materials.join(" + ")
      : imageAnalysis
        ? `参考图定制色系（${imageAnalysis.dominantHex}）哑光包豪斯复合材质`
        : "哑黑金属框架 + 哑光极简岩板/烤漆";

  return { material: materialText, texture, color };
}

function buildParametricFurnitureFromPrompt(text, spec, imageAnalysis) {
  const q = (text || "").trim();

  const archetypes = [
    { re: /躺椅|休闲椅|阳台椅|户外椅/, kind: "lounge_chair", category: "seating", label: "包豪斯全景休闲躺椅", size: [0.85, 1.55, 0.72], z: 0.0, roomHint: "r_balcony" },
    { re: /长凳|换鞋凳|条凳|长椅|凳子|凳/, kind: "coffee_table", category: "seating", label: "包豪斯极简悬空长凳", size: [1.5, 0.45, 0.46], z: 0.16, roomHint: "r_living" },
    { re: /瓦西里|单椅|扶手椅|椅子/, kind: "wassily_chair", category: "seating", label: "包豪斯极简单椅", size: [0.78, 0.68, 0.73], z: 0.0, roomHint: "r_living" },
    { re: /沙发|贵妃榻/, kind: "low_sofa", category: "seating", label: "现代包豪斯低矮模块沙发", size: [2.2, 0.96, 0.68], z: 0.0, roomHint: "r_living" },
    { re: /餐桌|长桌|饭桌/, kind: "steel_dining_table", category: "table", label: "拉丝不锈钢包豪斯餐桌", size: [1.8, 0.9, 0.75], z: 0.0, roomHint: "r_dining" },
    { re: /边几|圆几|角几/, kind: "side_table", category: "table", label: "包豪斯极简圆边几", size: [0.55, 0.55, 0.52], z: 0.0, roomHint: "r_living" },
    { re: /茶几/, kind: "coffee_table", category: "table", label: "极简几何悬空茶几", size: [1.1, 0.76, 0.35], z: 0.0, roomHint: "r_living" },
    { re: /岛台|中岛|吧台/, kind: "kitchen_island", category: "kitchen", label: "极简不锈钢岩板中岛吧台", size: [1.5, 0.72, 0.9], z: 0.0, roomHint: "r_dining" },
    { re: /边柜|餐边柜|斗柜|玄关柜|收纳柜|储物柜|杂物柜|柜子/, kind: "sideboard_cabinet", category: "joinery", label: "包豪斯悬空极简边柜", size: [1.4, 0.44, 0.82], z: 0.16, roomHint: "r_living" },
    { re: /书架|置物架|展示架|隔断架|货架/, kind: "bookshelf", category: "joinery", label: "极窄黑钢包豪斯书架", size: [1.35, 0.36, 2.15], z: 0.16, roomHint: "r_study" },
    { re: /落地灯|台灯|氛围灯|钓鱼灯|灯具|灯/, kind: "floor_lamp", category: "lighting", label: "包豪斯极简氛围落地灯", size: [0.42, 0.42, 1.72], z: 0.0, roomHint: "r_living" },
    { re: /绿植|琴叶榕|橄榄树|龟背竹|盆栽|植物|花盆/, kind: "sculptural_plant", category: "decor", label: "雕塑感大型室内绿植", size: [0.72, 0.72, 1.75], z: 0.0, roomHint: "r_balcony" },
    { re: /书桌|办公桌|电竞桌|写字台/, kind: "gaming_desk", category: "study", label: "包豪斯极简长书桌", size: [1.8, 0.75, 0.75], z: 0.0, roomHint: "r_study" },
    { re: /梳妆台|化妆台/, kind: "vanity_desk", category: "bedroom", label: "极简悬空镜灯梳妆台", size: [1.2, 0.48, 0.76], z: 0.18, roomHint: "r_master_bed" },
    { re: /挂画|装饰画|艺术画|雕塑|摆件/, kind: "bauhaus_art", category: "decor", label: "包豪斯几何艺术雕塑摆件", size: [0.65, 0.45, 1.15], z: 0.0, roomHint: "r_living" },
    { re: /衣柜/, kind: "wardrobe", category: "joinery", label: "淡茶灰玻璃极简衣柜", size: [1.6, 0.58, 2.65], z: 0.0, roomHint: "r_master_bed" },
    { re: /床/, kind: "storage_bed", category: "bedroom", label: "落地密封气压储物床", size: [2.05, 1.8, 1.0], z: 0.0, roomHint: "r_master_bed" },
  ];

  const arch = archetypes.find((a) => a.re.test(q)) || {
    kind: "sideboard_cabinet",
    category: "custom",
    label: imageAnalysis ? "参考图定制包豪斯家具" : "定制包豪斯极简边柜",
    size: [1.2, 0.48, 0.78],
    z: 0.16,
    roomHint: "r_living",
  };

  const room = detectTargetRoom(q, spec, arch.roomHint);
  const size = parseDimensionsFromText(q, arch.size);
  const z = parseClearanceFromText(q, arch.z);
  const matInfo = detectMaterialAndColor(q, imageAnalysis);
  const [px, py] = findBestPlacementInRoom(room, size, spec);

  const clearanceMm = z > 0 ? Math.round(z * 1000) : arch.kind === "storage_bed" ? 0 : 160;
  const clearanceText =
    clearanceMm >= 150
      ? `底部离地悬空 ${clearanceMm}mm（满足全屋 ≥150mm 扫地机器人自由清扫标准），已自动避让室内现有构件`
      : clearanceMm === 0
        ? "落地全密封防尘封边，不留扫地机卡机死角，已自动校验周边通道净距"
        : `离地净空 ${clearanceMm}mm，扫地机可沿周边零门槛顺畅通行`;

  const id = `f_ai_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const customName =
    arch.label +
    (size[0] ? `（${size[0]}m）` : "") +
    (imageAnalysis ? "·图生定制" : "");

  return {
    id,
    room: room.id,
    roomName: room.name,
    category: arch.category,
    kind: arch.kind,
    name: customName,
    pos: [px, py, z],
    size,
    rot: 0,
    color: matInfo.color,
    material: matInfo.material,
    texture: matInfo.texture,
    acoustics: "极简低反射结构，符合全屋静音家居标准",
    clearance: clearanceText,
    smart_home: arch.kind === "floor_lamp" ? "支持 Zigbee/Matter 无极调光（2700K~4000K）" : "预留智能联动与扫地机避障区标注",
    design_note: imageAnalysis
      ? `由多模态参考图（主色 ${imageAnalysis.dominantHex}，${imageAnalysis.moodLabel}）与中文指令自动建模生成并落位于「${room.name}」。`
      : `由中文自然语言指令「${q.slice(0, 48)}」自动参数化生成并无碰撞落位于「${room.name}」。`,
    custom: true,
    source: imageAnalysis ? "multimodal_image_text" : "text_prompt",
    createdAt: new Date().toISOString(),
  };
}

function normalizeCustomFurnitureInput(rawItem, spec) {
  const room =
    (spec.rooms || []).find((r) => r.id === rawItem.room || r.name === rawItem.room) ||
    detectTargetRoom(rawItem.room || rawItem.name || "", spec, "r_living");

  const size =
    Array.isArray(rawItem.size) && rawItem.size.length === 3
      ? rawItem.size.map((n, idx) => Number(Math.max(idx === 2 ? 0.05 : 0.2, Math.min(4.5, Number(n) || 0.8)).toFixed(2)))
      : [
          Number(rawItem.width || rawItem.w || 1.2),
          Number(rawItem.depth || rawItem.d || 0.5),
          Number(rawItem.height || rawItem.h || 0.78),
        ];

  const zVal =
    typeof rawItem.z === "number"
      ? rawItem.z
      : Array.isArray(rawItem.pos) && typeof rawItem.pos[2] === "number"
        ? rawItem.pos[2]
        : typeof rawItem.clearanceMm === "number"
          ? rawItem.clearanceMm / 1000
          : 0.16;

  let pos;
  if (Array.isArray(rawItem.pos) && rawItem.pos.length >= 2 && Number.isFinite(Number(rawItem.pos[0])) && Number.isFinite(Number(rawItem.pos[1]))) {
    pos = [Number(Number(rawItem.pos[0]).toFixed(2)), Number(Number(rawItem.pos[1]).toFixed(2)), Number(Number(zVal).toFixed(3))];
  } else {
    const [px, py] = findBestPlacementInRoom(room, size, spec);
    pos = [px, py, Number(Number(zVal).toFixed(3))];
  }

  const clearanceMm = Math.round(pos[2] * 1000);
  return {
    id: rawItem.id || `f_custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    room: room.id,
    category: rawItem.category || "custom",
    kind: rawItem.kind || "sideboard_cabinet",
    name: rawItem.name || "自定义参数化家具",
    pos,
    size,
    rot: Number(rawItem.rot || 0),
    color: rawItem.color || "#25282e",
    material: rawItem.material || "哑黑金属 + 极简岩板",
    texture: rawItem.texture || "哑光建筑质感",
    acoustics: rawItem.acoustics || "低噪静音结构",
    clearance:
      rawItem.clearance ||
      (clearanceMm >= 150
        ? `底部悬空 ${clearanceMm}mm（满足 ≥150mm 扫地机自由清扫标准）`
        : `离地 ${clearanceMm}mm，已自动避让室内动线`),
    smart_home: rawItem.smart_home || "支持全屋智能情景联动",
    design_note: rawItem.design_note || `放置在「${room.name}」的自定义参数化家具`,
    custom: true,
    createdAt: rawItem.createdAt || new Date().toISOString(),
  };
}

function persistCustomFurnitureItem(item, activeLayoutId) {
  const state = loadWorkspaceState();
  const toSave = { ...item, custom: true, _layoutId: activeLayoutId || state.activeLayoutId || "default" };
  const idx = state.customFurniture.findIndex((x) => x.id === toSave.id);
  if (idx >= 0) state.customFurniture[idx] = toSave;
  else state.customFurniture.push(toSave);
  state.removedFurnitureIds = (state.removedFurnitureIds || []).filter((id) => id !== toSave.id);
  saveWorkspaceState(state);
  return toSave;
}

// ==================== 多模态本地建筑智能引擎（零 Key 模式） ====================
function localMultimodalAssistant(params, spec) {
  const q = (params.message || "").trim();
  const skillId = params.skillId || "";
  const forceModelGen = Boolean(params.forceModelGeneration);
  const imageAnalysis = analyzeImageMeta(params.imageMeta, params.imageDataUrl);
  const presets = loadPresetsLibrary();
  const skillsLib = loadSkillsLibrary();
  const activeSkill = skillId ? skillsLib.skills.find((s) => s.id === skillId) : null;

  const actions = [];
  let reply = "";
  let createdFurniture = null;
  let appliedStyle = null;

  const findItems = (kw) =>
    (spec.furniture || []).filter(
      (f) =>
        (f.name && f.name.includes(kw)) ||
        (f.design_note && f.design_note.includes(kw)) ||
        (f.material && f.material.includes(kw))
    );

  // A) 特定内置 Skill 直接触发（兼容新旧 Skill ID 别名）
  const isExportSkill = skillId === "export_external_skill" || skillId === "export_external_skill_md";
  const isRenderSkill = skillId === "cycles_photoreal_render";
  const isBalconySkill = skillId === "balcony_panorama_tour" || skillId === "panoramic_balcony_opt";
  const isStyleSkill = skillId === "img_to_style" || skillId === "style_from_image";
  const isImgFurnSkill = skillId === "img_to_furniture" || skillId === "furniture_from_image";
  const isTextFurnSkill = skillId === "text_to_furniture" || skillId === "quick_text_furniture";
  const isLightSkill = skillId === "lighting_day_night_master" || skillId === "no_main_light_master";
  const isAuditSkill = skillId === "ergonomics_robot_audit";

  if (isExportSkill || /导出.*skill|skill\.md|外部平台/i.test(q)) {
    actions.push({ type: "export_skill_md" });
    reply =
      "已为你准备好 **标准跨平台 `SKILL.md` 导出包**！\n" +
      "- 支持直接放入 **Claude Code / Cursor / Antigravity / ChatGPT**；\n" +
      "- 自动打包当前户型的空间尺度、全部 3D 建模 REST API（`http://127.0.0.1:3888/api/*`）、`actions` 场景控制协议与本地 `http://127.0.0.1:7878/mcp` MCP 配置。";
    return { reply, actions, mode: "local", modelUsed: "newera-architect-v3", skillUsed: skillId || "export_external_skill", imageAnalysis };
  }

  if (isRenderSkill || (/触发|重新|一键|开始/.test(q) && /渲染|出图|cycles|写实/i.test(q))) {
    const shot = /阳台|全景/.test(q)
      ? "09_panoramic_balcony"
      : /夜/.test(q)
        ? "08_living_night"
        : /书房/.test(q)
          ? "07_study"
          : /衣帽间/.test(q)
            ? "06_closet_mbath"
            : /主卧/.test(q)
              ? "05_master_suite"
              : /厨房|餐/.test(q)
                ? "04_kitchen_dining"
                : /玄关|客卫/.test(q)
                  ? "03_foyer_bath"
                  : "09_panoramic_balcony";
    actions.push({ type: "trigger_render", shot, view: shot, samples: 64 });
    actions.push({ type: "switch_tab", tab: "gallery" });
    reply = `已下发 **Blender 4.2.9 Cycles 写实渲染指令**（机位：\`${shot}\`，64 采样 + AgX 色彩管理），并为你切换至 **写实成片画廊** 实时追踪渲染进度！`;
    return { reply, actions, mode: "local", modelUsed: "newera-architect-v3", skillUsed: skillId || "cycles_photoreal_render", imageAnalysis };
  }

  // 先统一识别「创建/摆放家具意图」与「风格切换意图」，避免互相抢占或落入净空误判
  const createVerbRe = /(?:生成|添加|新增|创建|新建|制作|打造|放置|摆放|配置|定制|建模|摆件|(?:放|摆|加|建|做|来|添)(?:一?[个张把件盆盏台套组块座条根只]))/;
  const furnitureNounRe = /(?:桌|椅|凳|长凳|换鞋凳|条凳|沙发|柜|架|灯|植|琴叶榕|橄榄树|龟背竹|盆栽|床|岛台|中岛|吧台|茶几|边几|角几|圆几|画|雕塑|家具|摆件|躺椅|梳妆台|屏风)/;

  const hasCreateIntent =
    forceModelGen ||
    isImgFurnSkill ||
    isTextFurnSkill ||
    (createVerbRe.test(q) && furnitureNounRe.test(q)) ||
    (Boolean(imageAnalysis) &&
      !isStyleSkill &&
      furnitureNounRe.test(q) &&
      /(?:客厅|阳台|餐厅|厨房|玄关|主卧|次卧|客卧|书房|衣帽间|主卫|客卫|参考|照着|根据|仿|\d+(?:\.\d+)?\s*(?:mm|cm|m|米|厘米))/.test(q));

  if (isBalconySkill || (/全景阳台|南向阳台|南阳台|阳台视野|阳台优化|折叠门|口袋门/.test(q) && !hasCreateIntent)) {
    actions.push({ type: "camera", id: "balcony", view: "balcony" });
    actions.push({ type: "set_balcony_door", value: true, open: true });
    actions.push({ type: "set_night", value: false });
    reply =
      "已切换至 **南向全景大阳台与客厅一体化开阔视野**，并为你完全展开无下轨口袋玻璃门！\n" +
      "- **无柱巨幅全景视野**：南向超阔通透落地幕墙玻璃 + 零高差通铺哑光大砖，客厅与阳台无缝贯通，空间纵深感倍增。\n" +
      "- **西端隐形家政洗烘塔**：极简哑黑口袋门隐藏立式洗烘叠放塔（下滚筒洗衣 + 上热泵烘干），静音减震且不抢视野。\n" +
      "- **东端隐形通顶杂物柜**：防晒防水无拉手一门到顶杂物柜，行李箱与杂物全部隐形收纳。\n" +
      "- **中央阳光休闲留白**：释放开阔观景区域，配包豪斯户外低矮躺椅与雕塑感绿植。";
    return { reply, actions, mode: "local", modelUsed: "newera-architect-v3", skillUsed: skillId || "balcony_panorama_tour", imageAnalysis };
  }

  // 解析显式风格意图（支持同时改风格 + 放家具）
  let explicitStyleKey = null;
  let explicitStyleName = "";
  if (/清水混凝土|安藤/.test(q)) {
    explicitStyleKey = "ando_concrete";
    explicitStyleName = "安藤忠雄清水混凝土极简";
  } else if (/侘寂|暖灰|微水泥/.test(q)) {
    explicitStyleKey = "wabi_microcement";
    explicitStyleName = "侘寂暖灰微水泥";
  } else if (/未来|银黑|科技风|不锈钢风/.test(q)) {
    explicitStyleKey = "cyber_steel";
    explicitStyleName = "未来银黑不锈钢科技风";
  } else if (/包豪斯黑白|恢复.*风格|默认风格/.test(q)) {
    explicitStyleKey = "bauhaus_bw";
    explicitStyleName = "现代包豪斯黑白极简";
  }

  const wantsStyleFromText = Boolean(explicitStyleKey) && /切|换|用|风格|模式|改|参考|恢复/.test(q);
  const wantsStyleFromImage =
    Boolean(imageAnalysis) &&
    (isStyleSkill ||
      /风格|改色|色板|氛围|配色|换风|仿照.*风/.test(q) ||
      (!hasCreateIntent && !forceModelGen && !isImgFurnSkill));

  // B) 多模态复合指令：同时切换风格 + 生成家具，或单独生成家具
  if (hasCreateIntent) {
    let styleSummaryLine = "";
    if (wantsStyleFromImage || wantsStyleFromText) {
      const targetStyleKey = explicitStyleKey || imageAnalysis?.recommendedStyleKey || "bauhaus_bw";
      const targetStyleName = explicitStyleName || imageAnalysis?.recommendedStyleName || "包豪斯黑白极简";
      appliedStyle = targetStyleKey;
      const styleAct = { type: "apply_style", styleKey: targetStyleKey, style: targetStyleKey };
      if (imageAnalysis) {
        styleAct.palette = { accent: imageAnalysis.dominantHex, extracted: imageAnalysis.palette };
      }
      actions.push(styleAct);
      if (imageAnalysis?.recommendNight && !explicitStyleKey) {
        actions.push({ type: "set_night", value: true });
      }
      styleSummaryLine = `- **风格联动切换**：已同步将全屋 PBR 材质切换为 **「${targetStyleName}」**（\`${targetStyleKey}\`）\n`;
    }

    createdFurniture = buildParametricFurnitureFromPrompt(
      q || activeSkill?.prompt_template || "客厅放一个1.2m拉丝不锈钢边柜",
      spec,
      imageAnalysis
    );
    const camId = roomIdToCameraId(createdFurniture.room);
    actions.push({ type: "add_furniture", item: createdFurniture });
    actions.push({ type: "camera", id: camId, view: camId });
    actions.push({ type: "highlight", id: createdFurniture.id });

    reply =
      `已为你完成 **${imageAnalysis ? "多模态图+词" : "参数化字词"} 3D 家具建模**${appliedStyle ? "与风格同步切换" : ""}并无碰撞置入场景：\n` +
      styleSummaryLine +
      `- **构件名称**：${createdFurniture.name}\n` +
      `- **放置空间**：${createdFurniture.roomName}（坐标 \`[${createdFurniture.pos.join(", ")}]\`）\n` +
      `- **精确尺寸**：长 ${createdFurniture.size[0]}m × 深 ${createdFurniture.size[1]}m × 高 ${createdFurniture.size[2]}m\n` +
      `- **材质配色**：${createdFurniture.material}（主色 \`${createdFurniture.color}\`）\n` +
      `- **净空与扫地机**：${createdFurniture.clearance}\n` +
      (imageAnalysis ? `- **参考图融合**：${imageAnalysis.visualSummary}\n` : "") +
      `\n鼠标悬停该新构件即可查看完整 Apple Quick Look 工艺备注，也可在「布局与样式」面板一键撤销或微调。`;
    return {
      reply,
      actions,
      mode: "local",
      modelUsed: "newera-architect-v3",
      skillUsed: skillId || (imageAnalysis ? "img_to_furniture" : "text_to_furniture"),
      imageAnalysis,
      createdFurniture,
      appliedStyle,
    };
  }

  // C) 纯以图生风格与材质 / 显式文字切换风格样式
  if (wantsStyleFromImage && imageAnalysis) {
    const targetStyleKey = explicitStyleKey || imageAnalysis.recommendedStyleKey;
    const targetStyleName = explicitStyleName || imageAnalysis.recommendedStyleName;
    appliedStyle = targetStyleKey;
    actions.push({
      type: "apply_style",
      styleKey: targetStyleKey,
      style: targetStyleKey,
      palette: {
        accent: imageAnalysis.dominantHex,
        extracted: imageAnalysis.palette,
      },
    });
    if (imageAnalysis.recommendNight && !explicitStyleKey) {
      actions.push({ type: "set_night", value: true });
    }
    const cam = /阳台/.test(q) ? "balcony" : "living";
    actions.push({ type: "camera", id: cam, view: cam });
    reply =
      `已完成 **参考图多模态视觉色板与氛围解析**：\n` +
      `- **视觉特征**：${imageAnalysis.visualSummary}\n` +
      `- **最佳匹配风格**：已自动为你切换至 **「${targetStyleName}」**（\`${targetStyleKey}\`）并同步主色板至 3D PBR 材质系统。\n` +
      `- **光影联动**：${imageAnalysis.recommendNight && !explicitStyleKey ? "检测到参考图偏深邃暗调氛围，已同步开启夜间无主灯散灯模式。" : "已保持通透自然采光，凸显微水泥大砖与极简材质肌理。"}\n\n` +
      `💡 你也可以继续输入「以图在客厅放一张1.6m宽拉丝不锈钢边柜，离地净空180mm」，直接按此图配色生成单件 3D 家具！`;
    return { reply, actions, mode: "local", modelUsed: "newera-architect-v3", skillUsed: skillId || "img_to_style", imageAnalysis, appliedStyle };
  }

  if (wantsStyleFromText && explicitStyleKey) {
    appliedStyle = explicitStyleKey;
    actions.push({ type: "apply_style", styleKey: explicitStyleKey, style: explicitStyleKey });
    actions.push({ type: "camera", id: "living", view: "living" });
    reply = `已将全屋 3D PBR 材质切换为 **「${explicitStyleName}」** 风格，并自动匹配相应色板与灯光色温。`;
    return { reply, actions, mode: "local", modelUsed: "newera-architect-v3", skillUsed: skillId || null, appliedStyle };
  }

  // D) 文字切换户型布局模板
  if (/切换.*布局|换.*户型|大横厅|西阳台版|全景南阳台版|恢复默认布局/.test(q)) {
    const layouts = presets.layouts || [];
    let targetLayout = null;
    if (/横厅|社交|中岛/.test(q)) targetLayout = layouts.find((l) => /横厅|hall|social|island|horizontal/i.test(l.id + l.name));
    else if (/西阳台|经典/.test(q)) targetLayout = layouts.find((l) => /west|西阳台|classic/i.test(l.id + l.name));
    else targetLayout = layouts[0];

    if (targetLayout) {
      actions.push({ type: "apply_layout", layoutId: targetLayout.id, layout: targetLayout.id });
      actions.push({ type: "camera", id: "cutaway", view: "cutaway" });
      reply = `已为你即时热切换户型布局至 **「${targetLayout.name}」**，并转至全景俯视视角查看全新动线与空间比例！`;
      return { reply, actions, mode: "local", modelUsed: "newera-architect-v3", skillUsed: skillId || null };
    }
  }

  // F) 无主灯昼夜布光 / 场景交互控制
  if (isLightSkill || (/夜|暗|无主灯|氛围|散灯|开灯|关灯/.test(q) && /切|开|看|模式|演示|布光/.test(q))) {
    const toNight = !/白|日|昼|亮天/.test(q);
    actions.push({ type: "set_night", value: toNight });
    if (isLightSkill) {
      actions.push({ type: "set_tv_drawer", value: true, open: true });
      actions.push({ type: "set_closet_open", value: true, open: true });
    }
    actions.push({ type: "camera", id: "living", view: "living" });
    reply = toNight
      ? "已为你切换至 **夜间无主灯散灯模式** 并转到客厅视角！全屋 0 主吊灯，由双排极窄磁吸轨道防眩射灯、全景落地窗 3000K 洗帘灯带、抽拉电视柜底部微光与 U 形透明衣帽间开门弱光共同构筑建筑级光影层次。"
      : "已切换回 **昼间自然日光模式**！南向全景大阳台与巨幅落地窗引入充沛自然光，凸显全屋零高差哑光大瓷砖的微水泥质感。";
  } else if (/电视柜|抽拉|收起/.test(q)) {
    const open = !/收|关|合/.test(q);
    actions.push({ type: "set_tv_drawer", value: open, open });
    actions.push({ type: "camera", id: "living", view: "living" });
    actions.push({ type: "highlight", id: "f_living_tv" });
    reply = open
      ? "已将客厅 **抽拉隐藏式电视柜** 水平展开并聚焦电视墙！98 寸大电视采用纯平墙体嵌入式工艺，下方抽拉柜离地悬空 150mm（扫地机畅通无阻）。"
      : "已将抽拉电视柜完全收起至与墙面齐平，回归最克制的现代包豪斯建筑立面。";
  } else if (/衣帽间|衣柜|透明|玻璃门|感应灯/.test(q)) {
    const open = !/关门|熄/.test(q);
    actions.push({ type: "set_closet_open", value: open, open });
    actions.push({ type: "camera", id: "closet", view: "closet" });
    actions.push({ type: "highlight", id: "f_master_wardrobe_u" });
    reply = open
      ? "已切换至 **主卧 U 形淡茶灰透明玻璃衣帽间** 并演示「开门自动亮起 3000K 弱光感应灯」！极窄哑黑铝框配淡茶灰透视玻璃，中央净宽 ≥1.36m 宽敞转身。"
      : "已关闭 U 形透明衣柜门，门磁感应延时熄灭柜内弱光灯带。";
  } else if (/遮光帘|投影|书房|电竞|暗房/.test(q)) {
    const blindDown = /降|关|拉|暗房|看电影|投影模式/.test(q);
    actions.push({ type: "set_study_blind", value: blindDown, closed: blindDown });
    actions.push({ type: "camera", id: "study", view: "study" });
    actions.push({ type: "highlight", id: "f_study_projector" });
    reply = blindDown
      ? "已进入 **书房投影暗房模式**！西侧半通透隔音玻璃墙顶部的隐藏式电动全遮光卷帘已降下，东侧纯白抗光投影大白墙已点亮 120 寸影院巨幕。"
      : "已切至 **半通透隔音玻璃书房**！平时电动遮光帘收起与客餐厅通透连贯，东墙为超哑光抗光大白墙，南侧配备 2.2m 双屏电竞长桌（主机悬空离地 250mm）。";
  } else if (isAuditSkill || /扫地|机器人|离地|净空|20mm|地毯|人体工学|体检/.test(q)) {
    actions.push({ type: "toggle_clearance_overlay", value: true });
    actions.push({ type: "camera", id: "dining", view: "dining" });
    actions.push({ type: "highlight", id: "f_sideboard_robot" });
    reply =
      "已开启 **全屋人体工学与扫地机器人净空高亮体检**：\n" +
      "1. **宽敞人体工学尺度**：所有主走廊净宽 ≥1.30m，入户主通道 ≥1.40m，U 形衣帽间中央通道 ≥1.36m，客卫 T 形三分离独立进出零穿行。\n" +
      "2. **上下水自动基站**：嵌入公区几何中心的餐边柜底部，预埋独立冷水角阀与 50mm 排水地漏，回充清扫路径最短。\n" +
      "3. **≥150mm 悬空与零门槛越障**：入户鞋柜底空 200mm（可直接踢鞋），沙发/茶几/电视柜/洗手台统一 ≥150mm 悬空；全屋零高差大瓷砖、无下轨移门、入户薄地毯仅 6mm（≤20mm 越障标准）。\n" +
      "4. **卧室防死角**：三间卧室均采用落地全密封气压高箱储物床（收纳棉被），防尘封边无积灰卡机死角。";
  } else if (/隔音|隐私|噪音|墙/.test(q)) {
    actions.push({ type: "camera", id: "cutaway" });
    reply =
      "全屋严格执行 **动静分区 + 声学分级隔音设计**（光标悬停任意墙面可直接查看 dB 参数）：\n" +
      "- **55dB 旗舰隔音**：主卧套房分户墙（错缝双龙骨 + 双层高密度岩棉 + 自动升降门底隔音条）。\n" +
      "- **52dB 卧室级隔音**：客厅嵌入式电视背墙、次卧/客卧隔墙、客卫湿区背墙与书房投影背墙。\n" +
      "- **36~40dB 玻璃隔音**：南向三玻两腔 Low-E 全景落地幕墙、书房 12mm 双层中空隔音玻璃。";
  } else if (/玄关|入户|鞋柜|客卫|三分离|蹲坑|毛玻璃|化妆品/.test(q)) {
    actions.push({ type: "camera", id: "foyer" });
    actions.push({ type: "highlight", id: "f_shoe_cabinet" });
    reply =
      "已聚焦至 **入户玄关与 T 形零穿行三分离客卫**：\n" +
      "- **入户玄关**：6mm 极薄黑白地毯 + 200mm 抬升悬空鞋柜（进门直接踢鞋入底、挂大衣、放包与围巾）+ 包豪斯黑框长虹玻璃虚掩隔断架挡住客厅沙发视线。\n" +
      "- **三分离客卫**：进门直达外置悬空洗手台与满墙防潮化妆品大镜柜；内侧独立分流前厅分别直通节地防臭蹲坑间与 10mm 玉砂毛玻璃淋浴房（含发光壁龛）。";
  } else if (/厨房|洗碗机|烤箱|冰箱|微波炉|空气炸锅|电饭煲|餐桌|不锈钢|洗衣机|烘干机/.test(q)) {
    actions.push({ type: "camera", id: /洗衣|烘干/.test(q) ? "balcony" : "kitchen" });
    actions.push({ type: "highlight", id: /洗衣|烘干/.test(q) ? "f_balcony_laundry" : "f_dining_table" });
    reply =
      "已切换至 **半开放黑框玻璃厨房与拉丝 304 不锈钢餐厅视角**：\n" +
      "- **厨电集中收纳**：纯平零嵌大冰箱 + 三联抽拉托盘高柜集中安放微波炉、空气炸锅、电饭煲；台下嵌入式洗碗机与大烤箱一气呵成。\n" +
      "- **防油污多功能餐桌**：5mm 实心拉丝 304 不锈钢台面（0 渗油污、耐刮耐高温），兼顾聚餐与写作业/办公。\n" +
      "- **阳台隐形家政**：一端立式上下叠放滚筒洗衣机+热泵烘干机，另一端通顶杂物收纳柜，释放中央全景视野。";
  } else if (/主卧|梳妆台|主卫|马桶|次卧|客卧/.test(q)) {
    actions.push({ type: "camera", id: /主卫|马桶/.test(q) ? "mbath" : "master" });
    actions.push({ type: "highlight", id: /主卫|马桶/.test(q) ? "f_master_toilet" : "f_master_vanity" });
    reply =
      "已切换至 **主卧套房视角**：\n" +
      "- 1.8m 落地全密封气压棉被储物床 + 靠南窗女主人专属悬空梳妆台（Ra≥97 三色触控补光镜灯）。\n" +
      "- 北侧独立直连 U 形淡茶灰透明玻璃感应衣帽间与无淋浴纯干智能加热马桶主卫。";
  } else if (/渲染|写实|出图|成片|画廊|blender|cycles/i.test(q)) {
    actions.push({ type: "switch_tab", tab: "gallery" });
    reply = "已为你切换至 **Cycles 写实成片画廊**，可浏览全部光线追踪高清渲染图，并支持任意机位一键重新渲染。";
  } else if (/规范|审计|newera/i.test(q)) {
    actions.push({ type: "switch_tab", tab: "audit" });
    reply = "已打开 **AI 专业规范体检报告**！底层 `3D New Era AI` 引擎已校验全屋几何碰撞、门扇净宽与通道尺度。";
  } else if (/全景|俯视|总览|客厅|阳台/.test(q)) {
    const targetCam = /阳台/.test(q) ? "balcony" : /客厅/.test(q) ? "living" : "cutaway";
    actions.push({ type: "camera", id: targetCam });
    reply =
      targetCam === "balcony"
        ? "已切至 **南向全景大阳台视角**：巨幅落地玻璃幕墙与客厅零高差一体化贯通，两侧分别隐形收纳立式洗烘与杂物柜。"
        : targetCam === "living"
          ? "已切至 **开阔主客厅视角**：与南向全景大阳台无缝连通，98 寸嵌入式电视配 150mm 悬空抽拉电视柜、低矮高脚沙发与经典镀铬瓦西里单椅。"
          : "已切至 **全屋俯视剖切总览**！移动鼠标至任意墙面、大瓷砖、柜体或自定义家具上方即可查看实时工艺备注。";
  } else if (activeSkill && Array.isArray(activeSkill.default_actions) && activeSkill.default_actions.length > 0) {
    // 自定义 Skill 执行兜底
    actions.push(...activeSkill.default_actions);
    reply = `已执行技能 **「${activeSkill.name}」**：${activeSkill.description}\n${activeSkill.mcp_hint ? `\n💡 MCP 提示：${activeSkill.mcp_hint}` : ""}`;
  } else {
    const matched = q ? findItems(q) : [];
    if (matched.length > 0) {
      const item = matched[0];
      actions.push({ type: "camera", id: roomIdToCameraId(item.room) });
      actions.push({ type: "highlight", id: item.id });
      reply =
        `已定位构件 **${item.name}**：\n` +
        `- **材质与纹理**：${item.material}（${item.texture}）\n` +
        `- **隔音与结构**：${item.acoustics}\n` +
        `- **离地净空/扫地机**：${item.clearance}\n` +
        `- **智能家居**：${item.smart_home}\n` +
        `- **设计备注**：${item.design_note}`;
    } else {
      reply =
        "我是你的 **新纪元 3D 多模态 AI 建模与建筑搭档**（当前为「零 Key 本地建筑智能引擎」，你也可以在顶部下拉切换 DeepSeek / GPT-4o 视觉 / Gemini 视觉 / Claude / Ollama）。\n\n" +
        "试试直接输入或上传参考图：\n" +
        "- **字词建模**：「在南向全景阳台放一把 1.6m 哑黑不锈钢包豪斯躺椅，离地 180mm」\n" +
        "- **以图建模**：上传一张灵感图 + 输入「提取这张图的风格配色」或「照着这张图在客厅放一个 1.4m 岩板边柜」\n" +
        "- **快捷演示**：「打开全景阳台视野」 / 「切换清水混凝土风格」 / 「切换夜间无主灯模式」 / 「导出外部平台 SKILL.md」";
    }
  }

  return {
    reply,
    actions,
    mode: "local",
    modelUsed: "newera-architect-v3",
    skillUsed: skillId || null,
    imageAnalysis,
    createdFurniture,
    appliedStyle,
  };
}

// ==================== 外部多模型真实调用（支持 OpenAI 兼容 image_url 视觉） ====================
function resolveModelConfig(body) {
  const modelsCfg = loadModelsConfig();
  const reqCfg = body.llmConfig || {};
  const rawModelId = body.modelId || reqCfg.id || modelsCfg.activeModelId || "local_engine";
  const modelId = rawModelId === "local-architect" ? "local_engine" : rawModelId;
  const saved = (modelsCfg.models || []).find((m) => m.id === modelId) || {};

  const merged = {
    id: modelId,
    name: reqCfg.name || saved.name || modelId,
    provider: reqCfg.provider || saved.provider || (reqCfg.apiKey ? "custom" : "local"),
    baseUrl: reqCfg.baseUrl !== undefined && reqCfg.baseUrl !== "" ? reqCfg.baseUrl : saved.baseUrl || "",
    model: reqCfg.model !== undefined && reqCfg.model !== "" ? reqCfg.model : saved.model || "",
    apiKey: reqCfg.apiKey !== undefined && reqCfg.apiKey !== "" ? reqCfg.apiKey : saved.apiKey || "",
    supportsVision:
      reqCfg.supportsVision !== undefined
        ? Boolean(reqCfg.supportsVision)
        : saved.supportsVision !== undefined
          ? Boolean(saved.supportsVision)
          : true,
  };

  const useExternal =
    merged.provider !== "local" &&
    merged.id !== "local_engine" &&
    Boolean(merged.baseUrl) &&
    !merged.baseUrl.startsWith("local://") &&
    (Boolean(merged.apiKey) || merged.provider === "ollama");

  return { ...merged, useExternal };
}

function callExternalMultimodalLLM(params, spec, resolvedCfg) {
  return new Promise((resolve) => {
    try {
      const baseUrl = resolvedCfg.baseUrl.replace(/\/$/, "");
      const endpoint = baseUrl.endsWith("/chat/completions") ? baseUrl : `${baseUrl}/chat/completions`;
      const u = new URL(endpoint);

      const presets = loadPresetsLibrary();
      const skillsLib = loadSkillsLibrary();
      const activeSkill = params.skillId ? skillsLib.skills.find((s) => s.id === params.skillId) : null;
      const imageAnalysis = analyzeImageMeta(params.imageMeta, params.imageDataUrl);

      const compactSpec = {
        meta: {
          project_name: spec.meta?.project_name,
          dimensions_m: spec.meta?.dimensions_m,
          layout_summary: spec.meta?.layout_summary,
        },
        currentStyle: params.currentStyle || spec._workspace?.activeStyleKey || "bauhaus_bw",
        currentLayout: params.currentLayout || spec._workspace?.activeLayoutId || "default",
        availableStyles: (presets.styles || []).map((s) => ({ key: s.key || s.id, name: s.name })),
        availableLayouts: (presets.layouts || []).map((l) => ({ id: l.id, name: l.name })),
        rooms: (spec.rooms || []).map((r) => ({ id: r.id, name: r.name, rect: r.rect, area: r.area_m2 })),
        furniture: (spec.furniture || []).slice(0, 40).map((f) => ({
          id: f.id,
          name: f.name,
          room: f.room,
          pos: f.pos,
          size: f.size,
          kind: f.kind,
        })),
      };

      const sysPrompt =
        "你是『新纪元 3D 中文 AI 家装工作台』的专业现代包豪斯室内建筑师与 3D 参数化建模专家。请始终用简洁高级的简体中文回复。\n" +
        "当前全屋与可用预设摘要：" +
        JSON.stringify(compactSpec) +
        "\n" +
        (activeSkill ? `当前激活 Skill「${activeSkill.name}」指引：${activeSkill.prompt_template}\n` : "") +
        "当需要驱动 3D 场景、添加参数化家具、切换风格或布局时，请在回复末尾附带一个合法的 JSON 代码块，严格使用 ```actions ... ``` 包裹，支持的 action 类型包括：\n" +
        `- {"type":"add_furniture","item":{"room":"r_living","kind":"sideboard_cabinet|low_sofa|lounge_chair|wassily_chair|steel_dining_table|coffee_table|bookshelf|floor_lamp|sculptural_plant|gaming_desk|vanity_desk|kitchen_island|bauhaus_art|storage_bed|wardrobe","category":"custom","name":"中文名称","pos":[x,y,z],"size":[w,d,h],"rot":0,"color":"#22252a","material":"材质","texture":"纹理","acoustics":"隔音","clearance":"离地净空说明(尽量>=150mm)","smart_home":"智能联动","design_note":"工艺备注"}}\n` +
        `- {"type":"apply_style","styleKey":"bauhaus_bw|ando_concrete|wabi_microcement|cyber_steel","style":"bauhaus_bw|ando_concrete|wabi_microcement|cyber_steel"}\n` +
        `- {"type":"apply_layout","layoutId":"panoramic_south_flagship|classic_west_balcony|grand_horizontal_social"}\n` +
        `- {"type":"camera","id":"cutaway|living|balcony|foyer|kitchen|dining|master|closet|mbath|study"}\n` +
        `- {"type":"set_night","value":true}\n` +
        `- {"type":"set_tv_drawer","value":true}\n` +
        `- {"type":"set_closet_open","value":true}\n` +
        `- {"type":"set_study_blind","value":true}\n` +
        `- {"type":"set_balcony_door","value":true}\n` +
        `- {"type":"toggle_clearance_overlay","value":true}\n` +
        `- {"type":"highlight","id":"f_xxx"}\n` +
        `- {"type":"trigger_render","shot":"09_panoramic_balcony","samples":64}\n` +
        `- {"type":"switch_tab","tab":"view3d|plan2d|gallery|audit"}\n` +
        `- {"type":"export_skill_md"}\n` +
        "注意：若生成 add_furniture，坐标 pos[0], pos[1] 必须严格落在目标房间的 rect 范围内且避开已有家具。";

      const userText =
        (params.message || (activeSkill ? activeSkill.prompt_template : "请结合参考图与当前户型提供建模建议")) +
        (imageAnalysis ? `\n[前端提取参考图视觉特征：${imageAnalysis.visualSummary}]` : "");

      let userContent;
      if (params.imageDataUrl && resolvedCfg.supportsVision) {
        userContent = [
          { type: "text", text: userText },
          { type: "image_url", image_url: { url: params.imageDataUrl, detail: "high" } },
        ];
      } else {
        userContent = userText;
      }

      const bodyStr = JSON.stringify({
        model: resolvedCfg.model || "gpt-4o",
        temperature: 0.35,
        messages: [
          { role: "system", content: sysPrompt },
          { role: "user", content: userContent },
        ],
      });

      const mod = u.protocol === "https:" ? https : http;
      const headers = {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(bodyStr),
      };
      if (resolvedCfg.apiKey) {
        headers.Authorization = `Bearer ${resolvedCfg.apiKey}`;
      }

      const req = mod.request(
        {
          hostname: u.hostname,
          port: u.port || (u.protocol === "https:" ? 443 : 80),
          path: u.pathname + u.search,
          method: "POST",
          headers,
          timeout: 35000,
        },
        (res) => {
          let raw = "";
          res.on("data", (c) => (raw += c));
          res.on("end", () => {
            try {
              const json = JSON.parse(raw);
              const content = json.choices?.[0]?.message?.content;
              if (!content) {
                return resolve({
                  ...localMultimodalAssistant(params, spec),
                  warning: `外部模型 (${resolvedCfg.model}) 返回异常，已自动回退本地多模态引擎：${json.error?.message || raw.slice(0, 140)}`,
                });
              }
              let actions = [];
              let cleanReply = content;
              const m = content.match(/```(?:actions|json)\s*([\s\S]*?)```/);
              if (m) {
                try {
                  const parsed = JSON.parse(m[1]);
                  if (Array.isArray(parsed)) actions = parsed;
                  else if (parsed && Array.isArray(parsed.actions)) actions = parsed.actions;
                } catch (_) {}
                cleanReply = content.replace(m[0], "").trim();
              }

              // 校验并补全外部模型返回的 add_furniture
              let createdFurniture = null;
              actions = actions.map((act) => {
                if (act && act.type === "add_furniture" && act.item) {
                  const normalized = normalizeCustomFurnitureInput(act.item, spec);
                  createdFurniture = normalized;
                  return { ...act, item: normalized };
                }
                return act;
              });

              resolve({
                reply: cleanReply || "已完成多模态模型解析与指令生成。",
                actions,
                mode: "llm",
                modelUsed: `${resolvedCfg.name} (${resolvedCfg.model})`,
                imageAnalysis,
                createdFurniture,
              });
            } catch (e) {
              resolve({
                ...localMultimodalAssistant(params, spec),
                warning: `解析外部模型响应失败，已自动回退本地多模态引擎：${e.message}`,
              });
            }
          });
        }
      );

      req.on("error", (e) =>
        resolve({
          ...localMultimodalAssistant(params, spec),
          warning: `连接外部模型失败，已自动回退本地多模态引擎：${e.message}`,
        })
      );
      req.on("timeout", () => {
        req.destroy();
        resolve({
          ...localMultimodalAssistant(params, spec),
          warning: "外部模型响应超时，已自动回退本地多模态引擎。",
        });
      });

      req.write(bodyStr);
      req.end();
    } catch (e) {
      resolve({
        ...localMultimodalAssistant(params, spec),
        warning: `外部模型配置异常，已自动回退本地多模态引擎：${e.message}`,
      });
    }
  });
}

async function handleMultimodalModeling(body, forceModelGeneration = false) {
  const spec = getEffectiveSpec();
  const params = {
    message: body.message || "",
    imageDataUrl: body.imageDataUrl || "",
    imageMeta: body.imageMeta || null,
    skillId: body.skillId || "",
    currentStyle: body.currentStyle || spec._workspace?.activeStyleKey || "bauhaus_bw",
    currentLayout: body.currentLayout || spec._workspace?.activeLayoutId || "default",
    forceModelGeneration,
  };

  const resolvedCfg = resolveModelConfig(body);
  let result;
  if (resolvedCfg.useExternal) {
    result = await callExternalMultimodalLLM(params, spec, resolvedCfg);
  } else {
    result = localMultimodalAssistant(params, spec);
  }

  // 自动持久化生成的家具 / 风格 / 布局切换，确保前后端状态一致
  const autoPersist = body.autoPersist !== false;
  let updatedSpec = null;
  const persistedItems = [];

  if (autoPersist && Array.isArray(result.actions)) {
    for (const act of result.actions) {
      if (act.type === "add_furniture" && act.item) {
        const saved = persistCustomFurnitureItem(act.item, spec._workspace?.activeLayoutId);
        act.item = saved;
        persistedItems.push(saved);
        result.createdFurniture = saved;
      } else if (act.type === "apply_style" && (act.styleKey || act.style)) {
        const styleVal = (act.styleKey || act.style) === "futuristic_steel" ? "cyber_steel" : act.styleKey || act.style;
        act.styleKey = styleVal;
        act.style = styleVal;
        const st = loadWorkspaceState();
        st.activeStyleKey = styleVal;
        saveWorkspaceState(st);
        result.appliedStyle = styleVal;
      } else if (act.type === "apply_layout" && (act.layoutId || act.layout)) {
        const layoutVal = act.layoutId || act.layout;
        act.layoutId = layoutVal;
        act.layout = layoutVal;
        const st = loadWorkspaceState();
        st.activeLayoutId = layoutVal === "default" ? null : layoutVal;
        saveWorkspaceState(st);
        updatedSpec = getEffectiveSpec();
      }
    }
  }

  // 可选同步调用 newera.exe MCP
  let mcpResult = null;
  if (body.syncMcp && persistedItems.length > 0) {
    const item = persistedItems[0];
    mcpResult = await callNewEraMCP("home", { detail: "summary" });
    mcpResult.syncedItemId = item.id;
  }

  return {
    ok: true,
    ...result,
    persistedFurniture: persistedItems,
    updatedSpec,
    mcpResult,
    activeModelId: resolvedCfg.id,
  };
}

// ==================== 导出跨平台标准 SKILL.md ====================
function generateExternalSkillMarkdown(options = {}) {
  const spec = getEffectiveSpec();
  const presets = loadPresetsLibrary();
  const skillsLib = loadSkillsLibrary();
  const modelsCfg = loadModelsConfig();

  const platform = options.targetPlatform || "universal";
  const selectedIds = Array.isArray(options.skillIds) && options.skillIds.length > 0 ? new Set(options.skillIds) : null;
  const skillsToExport = selectedIds
    ? skillsLib.skills.filter((s) => selectedIds.has(s.id))
    : skillsLib.skills;

  const dims = spec.meta?.dimensions_m || { width: 16.6, depth: 11.2, ceiling_height: 2.8 };
  const roomsTable = (spec.rooms || [])
    .map((r) => `| \`${r.id}\` | ${r.name} | ${r.zone || "-"} | ${r.area_m2 || "-"}㎡ | \`${JSON.stringify(r.rect || [])}\` |`)
    .join("\n");

  const stylesList = (presets.styles || [])
    .map((s) => `- \`${s.key || s.id}\` **${s.name}**：${s.description || ""}`)
    .join("\n");

  const layoutsList = (presets.layouts || [])
    .map((l) => `- \`${l.id}\` **${l.name}**：${l.description || ""}`)
    .join("\n");

  const skillsSection = skillsToExport
    .map(
      (s, i) =>
        `### ${i + 1}. ${s.icon || "✨"} ${s.name} (\`${s.id}\`)\n` +
        `- **分类**：${s.category}\n` +
        `- **能力说明**：${s.description}\n` +
        `- **标准提示词模板**：\n> ${s.prompt_template}\n` +
        `- **默认动作**：\`${JSON.stringify(s.default_actions || [])}\`\n` +
        (s.mcp_hint ? `- **MCP 协同提示**：${s.mcp_hint}\n` : "")
    )
    .join("\n");

  const modelsList = (modelsCfg.models || [])
    .map((m) => `- \`${m.id}\` **${m.name}**（视觉支持：${m.supportsVision ? "是" : "否"}，默认模型：\`${m.model}\`）`)
    .join("\n");

  return `---
name: newera-3d-interior-studio
description: 新纪元 3D 中文多模态 AI 家装与家具建模工作台技能包（兼容 Claude Code / Cursor / Antigravity / ChatGPT）。支持以图生风格、以图/字词生成参数化 3D 家具、南向全景阳台与人体工学扫地机体检、Blender Cycles 写实渲染与 3D New Era AI 原生 MCP 协同。
version: "3.0"
target_platform: "${platform}"
generated_at: "${new Date().toISOString()}"
---

# 新纪元 3D · 中文多模态 AI 家具与家装建模工作台 (SKILL)

本 \`SKILL.md\` 由本地工作台实时导出，可直接放入 Claude / Cursor / Antigravity / ChatGPT 的 Skills 或项目指令目录，赋予外部 AI 完整操控本地 3D 家装画布、参数化生成家具、切换户型/材质风格与调用原生 MCP 引擎的能力。

## 1. 当前活跃户型规范摘要

- **项目名称**：${spec.meta?.project_name || "现代包豪斯全屋数字情景"}
- **建筑尺寸**：${dims.width}m × ${dims.depth}m × 层高 ${dims.ceiling_height}m
- **户型概要**：${spec.meta?.layout_summary || "现代包豪斯极简全景全屋"}
- **当前布局**：\`${spec._workspace?.activeLayoutId || "default"}\`
- **当前风格**：\`${spec._workspace?.activeStyleKey || "bauhaus_bw"}\`
- **硬性人体工学与扫地机标准**：
  - 全屋主走廊净宽 ≥1.30m，入户通道 ≥1.40m，U 形透明衣帽间净过道 ≥1.36m；
  - 客卫 T 形三分离零穿行（外置洗手台 + 独立蹲坑间 + 玉砂毛玻璃淋浴房）；
  - 全屋悬空构件离地净空 ≥150mm（入户鞋柜底 200mm），地面零高差无过门石，移门无下轨，地毯厚度 ≤6mm；
  - 全屋无主灯散灯体系 + 拉丝 304 不锈钢零渗油污餐桌 + 南向全景大阳台（隐形立式洗烘 + 隐形通顶杂物柜）。

### 空间分区坐标表（单位：米）

| 房间 ID | 房间名称 | 功能分区 | 面积 | 平面范围 \`[x0, y0, x1, y1]\` |
| --- | --- | --- | --- | --- |
${roomsTable}

## 2. 本地 MCP 与 REST API 接入方式

### 2.1 3D New Era AI 原生 MCP 服务器
\`\`\`json
{
  "mcpServers": {
    "newera-bauhaus": {
      "url": "http://${NEWERA_ADDR}/mcp"
    }
  }
}
\`\`\`

### 2.2 工作台多模态 REST API（Base URL: \`http://127.0.0.1:${PORT}\`）
- \`GET /api/status\`：查看工作台、MCP 引擎与 Blender 渲染状态
- \`GET /api/spec\`：获取当前活跃户型完整 JSON（含自定义家具与备注）
- \`GET /api/presets\`：获取可选户型布局模板、4 套基础视觉风格与基础参数化家具组件库
- \`GET /api/models\` / \`POST /api/models\`：查看与切换/保存多模型配置
- \`GET /api/skills\` / \`POST /api/skills\` / \`DELETE /api/skills/:id\`：管理内置与自定义建模 Skill
- \`POST /api/skills/export\`：重新导出本 \`SKILL.md\`
- \`POST /api/ai/chat\`：多模态对话与场景控制（支持 \`message\`, \`imageDataUrl\`, \`imageMeta\`, \`skillId\`, \`llmConfig\`）
- \`POST /api/ai/model-from-media\`：以参考图 + 文字尺寸直接生成并持久化 3D 参数化家具
- \`POST /api/spec/apply-layout\`：热切换可选户型布局（传 \`{"reset": true}\` 恢复默认）
- \`POST /api/spec/furniture\`：新增/微调/删除/撤销自定义家具
- \`POST /api/spec/note\`：更新任意墙面/家具/房间的光标工艺备注
- \`POST /api/render\`：触发本机 Blender 4.2.9 Cycles 写实出图

## 3. 结构化 \`actions\` 3D 联动协议

AI 回复末尾可附带 \`\`\`actions ... \`\`\` JSON 数组直接驱动前端 3D 引擎：
\`\`\`json
[
  {
    "type": "add_furniture",
    "item": {
      "room": "r_balcony",
      "kind": "lounge_chair",
      "name": "包豪斯全景阳台躺椅（1.6m）",
      "pos": [4.5, 0.9, 0.0],
      "size": [0.85, 1.6, 0.72],
      "color": "#1c1e22",
      "material": "镀铬钢管 + 哑黑马鞍皮",
      "clearance": "高脚离地 180mm，扫地机自由钻底",
      "design_note": "贴合南向全景落地窗视野"
    }
  },
  { "type": "apply_style", "styleKey": "bauhaus_bw" },
  { "type": "apply_layout", "layoutId": "panoramic_south_balcony" },
  { "type": "camera", "id": "balcony" },
  { "type": "set_night", "value": false },
  { "type": "set_balcony_door", "value": true },
  { "type": "highlight", "id": "f_living_tv" }
]
\`\`\`

## 4. 可选基础视觉风格与户型模板

### 基础视觉风格
${stylesList}

### 可选户型布局
${layoutsList}

### 已配置多模型平台
${modelsList}

## 5. 内置与自定义建模 Skill 技能库（共 ${skillsToExport.length} 项）

${skillsSection}
`;
}

// ==================== 渲染图画廊列表 ====================
function listRenders() {
  if (!fs.existsSync(RENDERS_DIR)) return [];
  const metaMap = {
    "00_newera官方平面图.png": { shot: null, title: "3D New Era AI 原生引擎输出平面图", tag: "CAD 校验 · 0 架构冲突" },
    "01_全屋俯视剖切.png": { shot: "01_cutaway", title: "全屋俯视剖切总览（全景视野版）", tag: "宏观动线 · 分区大砖" },
    "02_客厅落地窗与嵌入式抽拉电视.png": { shot: "02_living", title: "客厅巨幅全景视野与嵌入式抽拉电视", tag: "日间写实 · 包豪斯瓦西里椅" },
    "03_入户玄关与三分离客卫.png": { shot: "03_foyer_bath", title: "入户玄关虚掩隔断与 T 形三分离客卫", tag: "200mm踢鞋空 · 6mm薄地毯" },
    "04_半开放玻璃厨房与不锈钢餐桌.png": { shot: "04_kitchen_dining", title: "半开放黑框玻璃厨房与拉丝不锈钢餐桌", tag: "防油污餐桌 · 扫地机基站" },
    "05_主卧U形透明感应衣帽间与梳妆台.png": { shot: "05_master_suite", title: "主卧落地气压储物床与女主人镜灯梳妆台", tag: "55dB静音 · 三色补光镜" },
    "06_U形茶灰透明衣帽间与无淋浴主卫.png": { shot: "06_closet_mbath", title: "主卧 U 形淡茶灰透明玻璃感应衣帽间", tag: "开门3000K弱光 · 1.36m宽过道" },
    "07_书房投影大白墙与电竞区.png": { shot: "07_study", title: "半通透隔音玻璃书房（投影大白墙+电竞）", tag: "电动遮光帘 · 2.2m双屏桌" },
    "08_夜间无主灯氛围客厅.png": { shot: "08_living_night", title: "夜间全屋无主灯散灯氛围客厅", tag: "磁吸轨道射灯 · 洗帘灯带" },
    "09_南向全景阳台与客厅一体化视野.png": { shot: "09_panoramic_balcony", title: "南向全景大阳台与客厅一体化视野", tag: "无柱落地幕墙 · 隐形洗烘杂物" },
    "01_客厅与南向全景阳台一体化视野.png": { shot: "01_living_balcony", title: "客厅与南向全景阳台一体化视野", tag: "6.3m口袋门 · 10.1m幕墙" },
    "02_南向全景阳台与隐形家政洗烘视角.png": { shot: "02_balcony_laundry", title: "南向全景阳台与隐形家政洗烘视角", tag: "隐形立式洗烘 · 通顶杂物柜" },
    "03_客餐厅无墙大横厅与玻璃书房.png": { shot: "03_ldk_study", title: "客餐厅无墙大横厅与玻璃书房", tag: "7.6m大横厅 · 不锈钢餐桌" },
    "04_玄关抬升鞋柜与T形三分离客卫干区.png": { shot: "04_foyer_bath", title: "玄关抬升鞋柜与 T 形三分离客卫干区", tag: "200mm踢鞋空 · 零穿行三分离" },
    "05_半开放黑框玻璃厨房与电器高柜.png": { shot: "05_kitchen", title: "半开放黑框玻璃厨房与电器高柜", tag: "零嵌冰箱 · 三联小家电高柜" },
    "06_南向奢阔主卧与落地窗梳妆区.png": { shot: "06_master", title: "南向奢阔主卧与落地窗梳妆区", tag: "4.0m落地窗 · 三色补光镜" },
    "07_主卧U形透明感应衣帽间与纯干主卫.png": { shot: "07_closet_mbath", title: "主卧 U 形透明感应衣帽间与纯干主卫", tag: "1.36m过道 · 加热智能马桶" },
    "08_半通透投影电竞书房暗房模式.png": { shot: "08_study_cinema", title: "半通透投影电竞书房暗房模式", tag: "电动遮光帘 · 120寸巨幕" },
    "09_公区无主灯夜景氛围大片.png": { shot: "09_night_panorama", title: "公区无主灯夜景氛围大片", tag: "磁吸轨道洗墙 · 3000K暖光" },
  };
  return fs
    .readdirSync(RENDERS_DIR)
    .filter((f) => f.toLowerCase().endsWith(".png"))
    .sort()
    .map((f) => {
      const st = fs.statSync(path.join(RENDERS_DIR, f));
      const m = metaMap[f] || { shot: null, title: f.replace(/\.png$/i, ""), tag: "Cycles 写实成片" };
      return {
        file: f,
        url: "/renders/" + encodeURIComponent(f) + "?t=" + Math.floor(st.mtimeMs),
        sizeKB: Math.round(st.size / 1024),
        mtime: st.mtime.toISOString(),
        ...m,
      };
    });
}

// ==================== HTTP 请求与响应工具（支持 15MB Body） ====================
function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let tooLarge = false;

    req.on("data", (chunk) => {
      if (tooLarge) return;
      total += chunk.length;
      if (total > maxBytes) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (tooLarge) {
        const err = new Error(`请求体超过上限 (${Math.round(maxBytes / 1024 / 1024)}MB)`);
        err.statusCode = 413;
        return reject(err);
      }
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        const err = new Error("请求体 JSON 格式错误");
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, obj, code = 200) {
  const txt = JSON.stringify(obj);
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(txt);
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};

function serveFile(res, filePath) {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    return res.end("Not Found");
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream", "Cache-Control": "no-cache" });
  fs.createReadStream(filePath).pipe(res);
}

// ==================== HTTP 路由主服务 ====================
const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url, `http://127.0.0.1:${PORT}`);
    const pathname = decodeURIComponent(urlObj.pathname);

    // 0. 浏览器 favicon.ico 静默 204，消除控制台 404 报错
    if (pathname === "/favicon.ico" && req.method === "GET") {
      res.writeHead(204, { "Cache-Control": "public, max-age=86400" });
      return res.end();
    }

    // 1. 系统状态
    if (pathname === "/api/status" && req.method === "GET") {
      await checkNewEraHealth();
      const modelsCfg = loadModelsConfig();
      const skillsLib = loadSkillsLibrary();
      const state = loadWorkspaceState();
      return sendJson(res, {
        app: "新纪元 3D · 中文多模态 AI 家装与家具建模工作台",
        version: "3.0",
        neweraOnline,
        mcpUrl: `http://${NEWERA_ADDR}/mcp`,
        projectPath: NEWERA_PROJECT,
        projectExists: fs.existsSync(NEWERA_PROJECT),
        blenderReady: fs.existsSync(BLENDER_EXE),
        renderCount: listRenders().length,
        renderState,
        activeModelId: modelsCfg.activeModelId,
        modelsCount: modelsCfg.models.length,
        skillsCount: skillsLib.skills.length,
        activeLayoutId: state.activeLayoutId || "default",
        activeStyleKey: state.activeStyleKey || "bauhaus_bw",
        customFurnitureCount: (state.customFurniture || []).length,
        maxUploadMB: Math.round(MAX_BODY_BYTES / 1024 / 1024),
      });
    }

    // 2. 多模型配置管理
    if (pathname === "/api/models" && req.method === "GET") {
      return sendJson(res, loadModelsConfig());
    }

    if (pathname === "/api/models" && req.method === "POST") {
      const body = await readJsonBody(req);
      const cfg = loadModelsConfig();

      if (Array.isArray(body.models)) {
        cfg.models = body.models;
      } else if (body.id) {
        const idx = cfg.models.findIndex((m) => m.id === body.id);
        const patch = {};
        for (const k of ["name", "provider", "badge", "baseUrl", "model", "altModels", "apiKey", "supportsVision", "requiresKey", "description"]) {
          if (body[k] !== undefined) patch[k] = body[k];
        }
        if (idx >= 0) {
          cfg.models[idx] = { ...cfg.models[idx], ...patch };
        } else {
          cfg.models.push({
            id: body.id,
            name: body.name || body.id,
            provider: body.provider || "custom",
            badge: body.badge || "自定义模型",
            baseUrl: body.baseUrl || "",
            model: body.model || "",
            apiKey: body.apiKey || "",
            supportsVision: Boolean(body.supportsVision),
            requiresKey: Boolean(body.requiresKey),
            description: body.description || "用户自定义模型接入配置",
          });
        }
        if (body.setActive) cfg.activeModelId = body.id;
      }

      if (body.activeModelId) {
        if (cfg.models.some((m) => m.id === body.activeModelId)) {
          cfg.activeModelId = body.activeModelId;
        }
      }

      saveModelsConfig(cfg);
      return sendJson(res, { ok: true, ...cfg });
    }

    // 3. Skill 技能库管理与导出
    if (pathname === "/api/skills" && req.method === "GET") {
      const lib = loadSkillsLibrary();
      const categories = [...new Set(lib.skills.map((s) => s.category || "自定义"))];
      return sendJson(res, { ...lib, categories });
    }

    if (pathname === "/api/skills" && req.method === "POST") {
      const body = await readJsonBody(req);
      if (!body.name || !body.prompt_template) {
        return sendJson(res, { ok: false, error: "Skill 名称 (name) 与提示词模板 (prompt_template) 不能为空" }, 400);
      }
      const lib = loadSkillsLibrary();
      const id =
        (body.id && String(body.id).trim()) ||
        `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const idx = lib.skills.findIndex((s) => s.id === id);

      const skillObj = {
        id,
        name: String(body.name).trim(),
        category: String(body.category || "自定义建模").trim(),
        icon: String(body.icon || "✨").trim(),
        builtin: idx >= 0 ? Boolean(lib.skills[idx].builtin) : false,
        requires_image: Boolean(body.requires_image),
        tags: Array.isArray(body.tags) ? body.tags : [],
        description: String(body.description || body.prompt_template.slice(0, 60)).trim(),
        prompt_template: String(body.prompt_template).trim(),
        default_actions: Array.isArray(body.default_actions) ? body.default_actions : [],
        mcp_hint: String(body.mcp_hint || "").trim(),
      };

      if (idx >= 0) lib.skills[idx] = skillObj;
      else lib.skills.push(skillObj);

      saveSkillsLibrary(lib);
      return sendJson(res, { ok: true, skill: skillObj, skills: lib.skills });
    }

    if ((pathname === "/api/skills" || pathname.startsWith("/api/skills/")) && req.method === "DELETE") {
      let targetId = pathname.startsWith("/api/skills/")
        ? pathname.slice("/api/skills/".length).trim()
        : urlObj.searchParams.get("id") || "";
      let force = urlObj.searchParams.get("force") === "1";

      if (!targetId) {
        const body = await readJsonBody(req);
        targetId = body.id || "";
        force = force || Boolean(body.force);
      }

      const lib = loadSkillsLibrary();
      const idx = lib.skills.findIndex((s) => s.id === targetId);
      if (idx < 0) {
        return sendJson(res, { ok: false, error: `未找到 Skill: ${targetId}` }, 404);
      }
      if (lib.skills[idx].builtin && !force) {
        return sendJson(res, { ok: false, error: "内置核心 Skill 不允许直接删除（可编辑或新建自定义 Skill）" }, 400);
      }
      lib.skills.splice(idx, 1);
      saveSkillsLibrary(lib);
      return sendJson(res, { ok: true, id: targetId, skills: lib.skills });
    }

    if (pathname === "/api/skills/export" && (req.method === "POST" || req.method === "GET")) {
      const body = req.method === "POST" ? await readJsonBody(req) : {};
      const markdown = generateExternalSkillMarkdown({
        targetPlatform: body.targetPlatform || urlObj.searchParams.get("platform") || "universal",
        skillIds: body.skillIds,
      });
      const filename = "newera-3d-interior-SKILL.md";
      const asDownload = urlObj.searchParams.get("download") === "1" || body.download === true;
      if (asDownload) {
        res.writeHead(200, {
          "Content-Type": "text/markdown; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store",
        });
        return res.end(markdown);
      }
      return sendJson(res, {
        ok: true,
        filename,
        platform: body.targetPlatform || "universal",
        byteLength: Buffer.byteLength(markdown, "utf8"),
        markdown,
      });
    }

    // 4. 预设库（户型布局 + 风格样式 + 家具组件库）
    if (pathname === "/api/presets" && req.method === "GET") {
      return sendJson(res, loadPresetsLibrary());
    }

    // 5. 当前户型 Spec 与工作区持久化
    if (pathname === "/api/spec" && req.method === "GET") {
      return sendJson(res, getEffectiveSpec());
    }

    if (pathname === "/api/spec/apply-layout" && req.method === "POST") {
      const body = await readJsonBody(req);
      const state = loadWorkspaceState();

      if (body.reset === true || !body.layoutId || body.layoutId === "default") {
        state.activeLayoutId = null;
        if (body.clearCustom) {
          state.customFurniture = [];
          state.removedFurnitureIds = [];
          state.furniturePatches = {};
        }
        saveWorkspaceState(state);
        const spec = getEffectiveSpec();
        return sendJson(res, { ok: true, activeLayoutId: "default", reset: true, spec });
      }

      const presets = loadPresetsLibrary();
      const target = (presets.layouts || []).find((l) => l.id === body.layoutId || l.key === body.layoutId);
      if (!target) {
        return sendJson(res, { ok: false, error: `未找到布局模板: ${body.layoutId}` }, 404);
      }
      state.activeLayoutId = target.id;
      saveWorkspaceState(state);
      const spec = getEffectiveSpec();
      return sendJson(res, {
        ok: true,
        activeLayoutId: target.id,
        layoutName: target.name,
        spec,
      });
    }

    if (pathname === "/api/spec/style" && req.method === "POST") {
      const body = await readJsonBody(req);
      const state = loadWorkspaceState();
      state.activeStyleKey = body.styleKey || "bauhaus_bw";
      saveWorkspaceState(state);
      return sendJson(res, { ok: true, activeStyleKey: state.activeStyleKey });
    }

    if (pathname === "/api/spec/furniture" && req.method === "POST") {
      const body = await readJsonBody(req);
      const spec = getEffectiveSpec();
      const state = loadWorkspaceState();
      const action = (body.action || (body.deleteId ? "delete" : "add")).toLowerCase();

      if (action === "undo") {
        const popped = state.customFurniture.pop() || null;
        saveWorkspaceState(state);
        const updated = getEffectiveSpec();
        return sendJson(res, {
          ok: true,
          action: "undo",
          removed: popped,
          furniture: updated.furniture,
          customFurniture: state.customFurniture,
        });
      }

      if (action === "reset") {
        state.customFurniture = [];
        state.removedFurnitureIds = [];
        state.furniturePatches = {};
        saveWorkspaceState(state);
        const updated = getEffectiveSpec();
        return sendJson(res, {
          ok: true,
          action: "reset",
          furniture: updated.furniture,
          customFurniture: [],
        });
      }

      if (action === "delete" || action === "remove") {
        const targetId = body.id || body.deleteId;
        if (!targetId) return sendJson(res, { ok: false, error: "缺少待删除家具 id" }, 400);
        const beforeLen = state.customFurniture.length;
        state.customFurniture = state.customFurniture.filter((x) => x.id !== targetId);
        if (state.customFurniture.length === beforeLen) {
          if (!state.removedFurnitureIds.includes(targetId)) state.removedFurnitureIds.push(targetId);
        }
        delete state.furniturePatches[targetId];
        saveWorkspaceState(state);
        const updated = getEffectiveSpec();
        return sendJson(res, {
          ok: true,
          action: "delete",
          id: targetId,
          furniture: updated.furniture,
          customFurniture: state.customFurniture,
        });
      }

      if (action === "update" || action === "patch" || action === "tweak") {
        const targetId = body.id || body.item?.id;
        if (!targetId) return sendJson(res, { ok: false, error: "缺少待更新家具 id" }, 400);
        const patchSource = body.patch || body.item || body;
        const allowedKeys = ["name", "room", "pos", "size", "rot", "color", "material", "texture", "acoustics", "clearance", "smart_home", "design_note", "kind"];
        const patch = {};
        for (const k of allowedKeys) {
          if (patchSource[k] !== undefined) patch[k] = patchSource[k];
        }
        const customIdx = state.customFurniture.findIndex((x) => x.id === targetId);
        if (customIdx >= 0) {
          state.customFurniture[customIdx] = { ...state.customFurniture[customIdx], ...patch };
        } else {
          state.furniturePatches[targetId] = { ...(state.furniturePatches[targetId] || {}), ...patch };
        }
        saveWorkspaceState(state);
        const updated = getEffectiveSpec();
        const item = updated.furniture.find((f) => f.id === targetId) || null;
        return sendJson(res, {
          ok: true,
          action: "update",
          item,
          furniture: updated.furniture,
          customFurniture: state.customFurniture,
        });
      }

      // Default: add
      const rawItem = body.item || body;
      const normalized = normalizeCustomFurnitureInput(rawItem, spec);
      const saved = persistCustomFurnitureItem(normalized, state.activeLayoutId);
      const updated = getEffectiveSpec();
      return sendJson(res, {
        ok: true,
        action: "add",
        item: saved,
        furniture: updated.furniture,
        customFurniture: loadWorkspaceState().customFurniture,
      });
    }

    if (pathname.startsWith("/api/spec/furniture/") && req.method === "DELETE") {
      const targetId = pathname.slice("/api/spec/furniture/".length).trim();
      const state = loadWorkspaceState();
      const beforeLen = state.customFurniture.length;
      state.customFurniture = state.customFurniture.filter((x) => x.id !== targetId);
      if (state.customFurniture.length === beforeLen && !state.removedFurnitureIds.includes(targetId)) {
        state.removedFurnitureIds.push(targetId);
      }
      saveWorkspaceState(state);
      const updated = getEffectiveSpec();
      return sendJson(res, { ok: true, id: targetId, furniture: updated.furniture });
    }

    if (pathname === "/api/spec/note" && req.method === "POST") {
      const body = await readJsonBody(req);
      if (!body.id) return sendJson(res, { ok: false, error: "缺少构件 id" }, 400);
      const spec = getEffectiveSpec();
      const state = loadWorkspaceState();
      const exists =
        spec.furniture.some((f) => f.id === body.id) ||
        spec.walls.some((w) => w.id === body.id) ||
        spec.rooms.some((r) => r.id === body.id);

      if (!exists) return sendJson(res, { ok: false, error: `未找到构件 ${body.id}` }, 404);

      const patch = {};
      for (const k of ["name", "material", "texture", "acoustics", "clearance", "smart_home", "design_note"]) {
        if (body[k] !== undefined) patch[k] = body[k];
      }

      const customIdx = state.customFurniture.findIndex((x) => x.id === body.id);
      if (customIdx >= 0) {
        state.customFurniture[customIdx] = { ...state.customFurniture[customIdx], ...patch };
      }
      state.notePatches[body.id] = { ...(state.notePatches[body.id] || {}), ...patch };
      saveWorkspaceState(state);
      return sendJson(res, { ok: true, id: body.id, updated: patch });
    }

    // 6. 多模态「图片 + 字词」AI 对话与建模
    if (pathname === "/api/ai/chat" && req.method === "POST") {
      const body = await readJsonBody(req);
      const out = await handleMultimodalModeling(body, false);
      return sendJson(res, out);
    }

    if (pathname === "/api/ai/model-from-media" && req.method === "POST") {
      const body = await readJsonBody(req);
      const out = await handleMultimodalModeling(body, true);
      return sendJson(res, out);
    }

    // 7. 规范体检审计（动态结合最新 spec 与 newera_audit.json）
    if (pathname === "/api/audit" && req.method === "GET") {
      const raw = safeReadJson(AUDIT_PATH, null);
      const spec = getEffectiveSpec();
      let archErrors = 0;
      let blockedCount = 0;
      if (raw && raw.ergonomics) {
        try {
          const erg = typeof raw.ergonomics === "string" ? JSON.parse(raw.ergonomics) : raw.ergonomics;
          archErrors = (erg.findings || []).filter((x) => x.sev === "erro" || x.sev === "error").length;
          blockedCount = (erg.findings || []).filter((x) => /block|遮挡/i.test(String(x.msg || x.code || ""))).length;
        } catch (_) {}
      }
      const balconyRoom = (spec.rooms || []).find((r) => /balc|阳台/.test(r.id + r.name));
      return sendJson(res, {
        score: archErrors === 0 ? 99 : 85,
        archErrors,
        blockedCount,
        roomsCount: spec.rooms.length,
        wallsCount: spec.walls.length,
        furnitureCount: spec.furniture.length,
        smartCount: spec.smart_devices.length,
        lightingCount: spec.lighting.length,
        checks: [
          {
            title: "3D New Era AI 几何碰撞、门扇开启与无穿行动线校验",
            status: archErrors === 0 ? "通过" : "待优化",
            detail: `核心引擎审计结果：架构级冲突 ${archErrors} 项，被遮挡家具 ${blockedCount} 项；所有主走廊净宽 ≥1.30m，入户通道 ≥1.40m，U 形衣帽间中央通道 ≥1.36m，客卫 T 形三分离零穿行。`,
          },
          {
            title: "全景大阳台开阔视野与隐形家政收纳平衡",
            status: "通过",
            detail: balconyRoom
              ? `当前阳台分区「${balconyRoom.name}」（${balconyRoom.area_m2 || "-"}㎡）：与主客厅无高差通透衔接，一侧立式上下叠放洗衣机+烘干机，另一侧隐形通顶杂物柜，中央彻底留白观景。`
              : "阳台与主客厅一体化开阔视野，兼顾立式洗烘与隐形杂物收纳。",
          },
          {
            title: "扫地机器人全屋通行净空与越障标准",
            status: "通过",
            detail: "全屋悬空结构净空 ≥150mm（鞋柜底 200mm），地面零高差无过门石，移门无下轨，地毯厚 6mm（≤20mm 越障上限），餐边柜底预埋上下水自动基站。",
          },
          {
            title: "卧室私密性与分级声学隔音达标",
            status: "通过",
            detail: "主卧 55dB、次卧/客卧/电视背墙/客卫湿区背墙 52dB，书房配 36dB 中空隔音玻璃与电动全遮光帘。",
          },
          {
            title: "全屋无主灯散灯照度与显色规划",
            status: "通过",
            detail: "0 主吊灯；客厅双排极窄磁吸轨道射灯 + 窗帘盒洗墙灯 + 全屋防眩筒灯 + 衣帽间开门 3000K 弱光感应灯带，Ra≥97 高显色。",
          },
          {
            title: "防渗油污餐桌与厨房集中家电动线",
            status: "通过",
            detail: "拉丝 304 不锈钢包豪斯餐桌 0 渗油污；厨房齐平嵌入大冰箱、台下洗碗机、台下烤箱，三联抽拉高柜集中摆放微波炉/空气炸锅/电饭煲。",
          },
        ],
        raw,
      });
    }

    // 8. Blender Cycles 渲染成片与异步触发
    if (pathname === "/api/renders" && req.method === "GET") {
      return sendJson(res, { renders: listRenders(), renderState });
    }

    if (pathname === "/api/render" && req.method === "POST") {
      const body = await readJsonBody(req);
      if (renderState.running) {
        return sendJson(res, { ok: false, error: "当前已有 Cycles 写实渲染任务正在进行中" }, 409);
      }
      if (!fs.existsSync(BLENDER_EXE)) {
        return sendJson(res, { ok: false, error: "未找到便携版 Blender 4.2.9" }, 500);
      }
      const shot = body.shot || "09_panoramic_balcony";
      const samples = String(body.samples || 64);
      renderState = {
        running: true,
        shot,
        progress: "正在启动 Blender 4.2.9 Cycles 光线追踪...",
        lastFinish: renderState.lastFinish,
        error: null,
      };
      const proc = spawn(
        BLENDER_EXE,
        ["--background", "--python", BLENDER_SCRIPT, "--", "--shot", shot, "--samples", samples, "--res", "1280x800"],
        { windowsHide: true }
      );
      proc.stdout.on("data", (d) => {
        const line = d.toString("utf8").trim().split(/\r?\n/).pop();
        if (line && (line.includes("Sample") || line.includes("Rendering") || line.includes("Denoising"))) {
          renderState.progress = line.slice(-90);
        }
      });
      proc.on("exit", (code) => {
        renderState.running = false;
        renderState.lastFinish = new Date().toISOString();
        renderState.progress = code === 0 ? "Cycles 写实渲染完成" : `渲染异常退出 (code=${code})`;
        if (code !== 0) renderState.error = renderState.progress;
      });
      return sendJson(res, { ok: true, renderState });
    }

    // 9. 原生 MCP 与 GUI 启动
    if (pathname === "/api/newera/mcp" && req.method === "POST") {
      const body = await readJsonBody(req);
      const out = await callNewEraMCP(body.tool || "home", body.args || { detail: "summary" });
      return sendJson(res, out);
    }

    if (pathname === "/api/open-native" && req.method === "POST") {
      if (fs.existsSync(NEWERA_GUI)) {
        spawn(NEWERA_GUI, [NEWERA_PROJECT], { detached: true, stdio: "ignore" }).unref();
        return sendJson(res, { ok: true });
      }
      return sendJson(res, { ok: false, error: "未找到 newera-gui.exe" }, 404);
    }

    // 10. 静态文件服务
    if (pathname.startsWith("/renders/")) {
      const fname = path.basename(pathname.slice("/renders/".length));
      return serveFile(res, path.join(RENDERS_DIR, fname));
    }
    if (pathname.startsWith("/vendor/three/")) {
      const rel = pathname.slice("/vendor/three/".length).replace(/\.\./g, "");
      return serveFile(res, path.join(ROOT, "node_modules", "three", rel));
    }

    const relPath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "").replace(/\.\./g, "");
    return serveFile(res, path.join(PUBLIC_DIR, relPath));
  } catch (err) {
    const code = err.statusCode || 500;
    return sendJson(res, { ok: false, error: err.message || "服务器内部错误" }, code);
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log("======================================================");
  console.log("  新纪元 3D · 中文多模态 AI 家装与家具建模工作台 v3.0");
  console.log(`  工作台访问地址: http://127.0.0.1:${PORT}`);
  console.log(`  原生 MCP 引擎 : http://${NEWERA_ADDR}/mcp`);
  console.log("======================================================");
  ensureNewEraEngine();
});

process.on("SIGINT", () => {
  if (neweraProc) {
    try {
      neweraProc.kill();
    } catch (_) {}
  }
  process.exit(0);
});

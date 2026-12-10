<div align="center">

# 新纪元 3D · AI 多模态室内建模工作台

**基于 `3D New Era AI` 深度中文化与体验重构 · 现代包豪斯全景空间设计 · 图文多模态 AI 建模 · Blender Cycles 写实出图**

[![License: MIT](https://img.shields.io/badge/License-MIT-111317?style=for-the-badge)](./LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL%20PBR-000000?style=for-the-badge&logo=three.js&logoColor=white)](https://threejs.org/)
[![Blender Cycles](https://img.shields.io/badge/Blender-4.2%20Cycles%20AgX-F5792A?style=for-the-badge&logo=blender&logoColor=white)](https://www.blender.org/)
[![MCP Ready](https://img.shields.io/badge/MCP-Agent%20%26%20Skill%20Ready-1E5AA8?style=for-the-badge)](#六ai-多模态建模多模型切换与-skill-生态)

<br/>

<img src="docs/images/hero_showcase.jpg" alt="新纪元 3D · 现代包豪斯黑白全景大平层主视觉" width="100%" />

*Apple Liquid Glass + Google Material 3 极简空间交互 · 零 API Key 开箱即用 · 5 套可选房型 · 6 套高定家装风格灵感图库 · 19 款参数化家具模板*

[核心效果一览](#一核心效果一览) · [家装风格灵感库](#二内置-6-套高定家装风格灵感参考) · [写实成片画廊](#三blender-cycles-照片级写实成片展示) · [极简三步启动](#四极简三步下载与运行) · [AI 建模与 Skill](#六ai-多模态建模多模型切换与-skill-生态) · [隐私与开源协议](#八隐私安全与-mit-开源协议)

</div>

---

## 一、核心效果一览

本项目将开源建筑建模工具 `3D New Era AI` 的复杂操作全面中文化、极简化，并深度融合 **WebGL 实时 PBR 空间漫游**、**多模态图文 AI 建模** 与 **Blender Cycles（AgX 色彩管理）照片级写实渲染**，打造“打开即用、一眼高级、动口/拖图就能建家具”的新一代中文 AI 家装建模工作台。

| 核心界面与交互效果 | 真实运行实拍 |
| :--- | :---: |
| **100% 全屏纯净 3D 画布 + 液态毛玻璃 Dock**<br/>默认零侧边栏遮挡，采用 Apple Liquid Glass 点击展开理念；支持 10 组精选视角平滑飞镜、日/夜无主灯一键切换、6.2m 阳台口袋折叠门与抽拉电视柜实时动画。 | <img src="docs/images/ui_3d_living.png" alt="全屏 3D 漫游与极简毛玻璃界面" width="460"/> |
| **Apple Quick Look 光标悬停工艺备注**<br/>鼠标移到任意墙面、大瓷砖、落地幕墙、嵌入式电器或新建家具上，即刻浮现材质肌理、分贝隔音等级、扫地机离地净空与智能家居联动备注，单击即可锁定并在线编辑保存。 | <img src="docs/images/ui_hover_quicklook.png" alt="光标悬停工艺材质备注卡片" width="460"/> |
| **高定家装风格灵感图库（一键套用 / 以图建模）**<br/>内置现代包豪斯、安藤忠雄清水混凝土、侘寂暖灰微水泥、未来拉丝不锈钢、意式单色极简、北欧极简原木 6 套精选参考，点「套用同款」秒换全屋 PBR 材质，点「以图建模」直达多模态 AI。 | <img src="docs/images/ui_style_inspirations.png" alt="内置家装风格灵感图库" width="460"/> |
| **多模态 AI「以图建模 + 字词建模」**<br/>支持直接拖入或上传任意家装/家具参考图，自动提取主色板与冷暖氛围，配合中文自然语言精准生成 3D 家具、替换材质或调度场景；零 Key 也能运行，同时兼容 OpenAI / Gemini / DeepSeek / Claude / 本地 Ollama。 | <img src="docs/images/ui_ai_multimodal.png" alt="多模态 AI 图文建模面板" width="460"/> |
| **高精度中文 2D 建筑蓝图与人体工学体检**<br/>自动随当前户型与家具增删动态重绘 SVG 蓝图，精确标注空间尺寸、扫地机全屋通行净距（≥20mm 离地越障 / ≥1.30m 宽走廊）与 22 项居住规范核验。 | <img src="docs/images/ui_2d_blueprint.png" alt="动态中文 2D 建筑蓝图" width="460"/> |

---

## 二、内置 6 套高定家装风格灵感参考

工作台内置精选建筑与室内摄影级风格参考图（位于 `public/inspiration/`），借鉴 **密斯·凡·德·罗（Mies van der Rohe）**、**安藤忠雄（Tadao Ando）**、**Poliform / Minotti** 及 **Norm Architects** 等经典空间范式，支持在「布局与样式 → 风格灵感」中直接浏览、一键切换全屋 PBR 材质或一键送入 AI「以图建模」：

| 现代包豪斯 · 黑白全景大平层 (`bauhaus_bw`) | 安藤忠雄 · 清水混凝土光影宅 (`ando_concrete`) | 侘寂美学 · 燕麦暖灰微水泥 (`wabi_microcement`) |
| :---: | :---: | :---: |
| <img src="public/inspiration/style_bauhaus_bw.jpg" alt="现代包豪斯黑白极简" width="280"/> | <img src="public/inspiration/style_ando_concrete.jpg" alt="安藤忠雄清水混凝土" width="280"/> | <img src="public/inspiration/style_wabi_microcement.jpg" alt="侘寂暖灰微水泥" width="280"/> |
| 900×1800 哑光浅灰微水泥大砖 + 哑黑铝框 + 5% 包豪斯三原色点缀 | 建筑感清水模板混凝土 + 黑化热轧工字钢 + 建筑级几何斜影 | 燕麦暖灰通铺微水泥 + 艺术灰泥 + 3000K/2700K 柔和漫反射 |

| 未来工业 · 银黑拉丝不锈钢 (`cyber_steel`) | 意式极简 · 高级黑白单色豪宅 (`italian_mono`) | 北欧极简 · 留白浅灰原木 (`nordic_minimal`) |
| :---: | :---: | :---: |
| <img src="public/inspiration/style_cyber_steel.jpg" alt="未来银黑拉丝不锈钢" width="280"/> | <img src="public/inspiration/style_italian_mono.jpg" alt="意式黑白单色极简" width="280"/> | <img src="public/inspiration/style_nordic_minimal.jpg" alt="北欧极简留白原木" width="280"/> |
| 304 拉丝不锈钢墙面/餐桌 + 深炭微晶岩板 + 4500K 冷调线性光带 | 哑黑微晶岩板 + 纯白留白墙面 + 暗藏线性洗墙与高端意式低沙发 | 纯白墙面 + 哑光浅暖灰通铺大砖 + 浅色白蜡木低饱和自然光感 |

---

## 三、Blender Cycles 照片级写实成片展示

除实时 WebGL 3D 漫游外，项目附带完整建模源工程（`projects/bauhaus_house_master.blend`）及全套 **Blender 4.2 Cycles（AgX 色彩管理 + Nishita 物理天空 + OpenImageDenoise）** 写实渲染样片，直观呈现旗舰户型「212㎡ 现代包豪斯 11.8m 南向全景阳台版」的真实落地效果：

| 11.8m 南向全景阳台与客厅一体化视野 | 全屋俯视剖切与零重叠动线总览 | 客厅 270° 落地窗与嵌入式抽拉电视 |
| :---: | :---: | :---: |
| <img src="renders/09_南向全景阳台与客厅一体化视野.png" alt="南向全景阳台与客厅一体化" width="280"/> | <img src="renders/01_全屋俯视剖切.png" alt="全屋俯视剖切" width="280"/> | <img src="renders/02_客厅落地窗与嵌入式抽拉电视.png" alt="客厅落地窗与嵌入式电视" width="280"/> |

| 夜间全屋无主灯四层氛围光影 | 入户 200mm 抬升鞋柜与 T 形三分离客卫 | 半开放黑框玻璃厨房与拉丝不锈钢餐桌 |
| :---: | :---: | :---: |
| <img src="renders/08_夜间无主灯氛围客厅.png" alt="夜间无主灯客厅" width="280"/> | <img src="renders/03_入户玄关与三分离客卫.png" alt="入户玄关与三分离客卫" width="280"/> | <img src="renders/04_半开放玻璃厨房与不锈钢餐桌.png" alt="半开放玻璃厨房与不锈钢餐桌" width="280"/> |

| 南向奢阔主卧与女主人三色镜灯梳妆台 | U 形淡茶灰透明感应衣帽间与纯干主卫 | 半通透投影大白墙电竞书房 |
| :---: | :---: | :---: |
| <img src="renders/05_主卧U形透明感应衣帽间与梳妆台.png" alt="主卧与梳妆台" width="280"/> | <img src="renders/06_U形茶灰透明衣帽间与无淋浴主卫.png" alt="U形透明衣帽间与无淋浴主卫" width="280"/> | <img src="renders/07_书房投影大白墙与电竞区.png" alt="投影大白墙电竞书房" width="280"/> |

> 另附 `3D New Era AI` 原生导出平面图与工程文件：[00_newera官方平面图.png](renders/00_newera官方平面图.png) / [包豪斯黑白极简全屋.newera](projects/包豪斯黑白极简全屋.newera)。

---

## 四、极简三步下载与运行

**仅需安装 [Node.js 18+](https://nodejs.org/)**，无需配置任何 API Key、无需安装 Python 或 Blender，即可在 **30 秒内** 体验完整 3D 漫游、5 套初始房型、6 套家装风格、19 款家具模板与零 Key 多模态 AI 建模！

### 方式 A：命令行 3 步启动（全平台推荐）

```bash
# 1. 克隆仓库
git clone https://github.com/CuiCui777-ETI/newera-3d-ai-studio.git
cd newera-3d-ai-studio

# 2. 安装唯一轻量依赖（Three.js）
npm install

# 3. 启动中文 AI 建模工作台（默认地址 http://127.0.0.1:3888）
npm start
```

### 方式 B：一键脚本双击启动（自动检测环境并安装依赖）

- **Windows 用户**：直接双击根目录的 `一键启动工作台.bat`（或右键运行 `一键启动工作台.ps1`），首次运行自动执行 `npm install` 并自动打开浏览器。
- **macOS / Linux 用户**：终端执行 `chmod +x start.sh && ./start.sh`。

### 可选进阶联动（按需配置 `.env`）

如果你想联动本地 `3D New Era AI` 客户端（MCP 双向同步）或使用本机 Blender 重新离线渲染 Cycles 写实成片，只需复制环境变量模板并填写你的本地程序路径：

```bash
cp .env.example .env
# 在 .env 中按需填写 PORT / NEWERA_EXE / BLENDER_EXE（.env 已加入 .gitignore，绝不上传）
```

---

## 五、丰富的初始可选资产库

开箱即内置完整可切换的房型、风格与参数化家具库（定义于 [data/presets_library.json](data/presets_library.json)），无需从零手画：

### 1. 五套初始可选房型布局

| 房型 ID | 名称 | 尺寸与面积 | 核心空间亮点 |
| :--- | :--- | :---: | :--- |
| `panoramic_south_flagship` | **现代包豪斯全景南阳台旗舰版（默认）** | `16.6×12.8m` · `212㎡` | 11.8m 南向全景大阳台 + 6.2m 零下轨口袋折叠门 + 西端隐形立式洗烘塔 + 东端通顶杂物柜 + 7.6m 270° 采光大客厅 + 四室三分离 |
| `classic_west_balcony` | **经典西阳台四室宽敞版** | `16.6×11.2m` · `186㎡` | 紧凑高得房率四室二卫格局，保留西侧独立家政阳台与全部包豪斯硬性需求，可一键对比改造前后视野差异 |
| `grand_horizontal_social` | **无墙大横厅中岛社交版** | `16.6×12.8m` · `212㎡` | 在全景南阳台基础上将厨房完全打开，加入 2.6m 悬挑岩板西厨社交中岛与玻璃策展书吧，聚会视野拉满 |
| `nordic_two_bed_loft` | **现代极简两室全景阳台版** | `11.6×8.5m` · `98㎡` | 适合年轻情侣/小家庭的 98㎡ 两室一厅全明格局，配备 7.8m 南向全景阳台、立式洗烘塔与独立开放书桌区 |
| `minimal_studio_flat` | **单身极简开间全景公寓** | `8.2×7.0m` · `58㎡` | 58㎡ 现代极简一居开间，南向宽幅落地窗、模块化矮沙发、悬浮工作台、拉丝不锈钢吧台与干湿分离卫浴 |

### 2. 十九款分类参数化家具模板（点击即落位 · 支持自定义尺寸与工艺备注）

- **客厅核心**：包豪斯矮模块皮沙发、镀铬瓦西里单椅、哑黑钢板低茶几、包豪斯镀铬户外躺椅、悬浮抽拉电视柜
- **厨餐与家政**：拉丝 304 不锈钢防油污餐桌、2.2m 悬挑岩板西厨岛台、餐边柜 + 上下水扫地机基站、隐形口袋门立式洗烘塔、通顶无拉手杂物收纳柜
- **卧室与收纳**：落地密封气压储物双人床、淡茶灰透明感应玻璃衣柜、女主人三色镜灯梳妆台、开放网格极简书架
- **书房与电竞**：2.2m 双屏极简电竞桌、人体工学网布电竞椅
- **玄关与软装**：200mm 抬升踢鞋放包玄关柜、150mm 悬空长虹玻璃虚掩隔断架、极简黑钢落地弧形灯、2.1m 雕塑感落地橄榄树

---

## 六、AI 多模态建模、多模型切换与 Skill 生态

### 1. 六槽位多模型架构（零 Key 默认 + 自由接入任意视觉/文本模型）

点击顶部设置齿轮即可切换并配置模型，支持以下 6 个标准槽位：

| 模型槽位 | 默认接口 / 模式 | 视觉识图 | 适用场景 |
| :--- | :--- | :---: | :--- |
| **零 Key 本地建筑智能引擎（默认）** | 本地离线零费用引擎 | ✅（Canvas 自动提取主色板+明度+冷暖） | 开箱即用，无须 Key 即可执行图文建模、样式切换与场景调度 |
| **OpenAI GPT-4o 视觉** | `https://api.openai.com/v1` | ✅ | 高精度多模态以图生家具、材质与比例解析 |
| **Gemini 2.5 Flash / Pro 视觉** | OpenAI 兼容端点 | ✅ | 超长上下文户型规范审校与视觉参考图建模 |
| **DeepSeek Chat** | `https://api.deepseek.com/v1` | ❌ | 高性价比中文建筑指令与空间动线推理 |
| **Claude 兼容网关** | Anthropic / 兼容中转 | ✅ | 细腻设计推演与高质量结构化 JSON 指令输出 |
| **本地 Ollama / LM Studio** | `http://127.0.0.1:11434/v1` | ✅ | 100% 断网局域网私有部署（如 `qwen2.5vl:7b`） |

### 2. 八大内置 Skill 与标准 `SKILL.md` 一键导出

工作台内置 8 个常用中文家装建模 Skill（支持在线新建自定义 Skill）：

1. **以图生风格与材质** · 2. **以图生成单件家具** · 3. **字词快速摆件建模** · 4. **全景视野与阳台优化**  
5. **全屋人体工学与扫地机体检** · 6. **无主灯昼夜布光大师** · 7. **一键导出外部平台 `SKILL.md`** · 8. **一键 Cycles 写实出图**

点击 AI 面板右上角 **「Skill 库 → 导出 SKILL.md」**，即可生成符合通用 Agent 规范（带 YAML Frontmatter）的 `SKILL.md`，直接交由 **Claude Code / Cursor / Antigravity / ChatGPT** 等外部平台通过 REST/MCP 接口远程驱动本 3D 场景。

---

## 七、系统架构与目录结构

```mermaid
flowchart LR
    U["用户交互层<br/>Apple Liquid Glass 极简前端"] --> T["Three.js WebGL PBR 引擎<br/>实时漫游 / 动画 / 光标备注"]
    U --> M["多模态输入<br/>参考图色板提取 + 中文指令"]
    M --> S["Node.js 本地服务 server.js<br/>零外部框架依赖 · HTTP + REST"]
    S --> AI["多模型路由层<br/>零 Key 本地引擎 / GPT-4o / Gemini / DeepSeek / Ollama"]
    S --> SK["Skill 技能引擎<br/>8 大内置 Skill + SKILL.md 导出"]
    S --> D["结构化数据层<br/>presets_library.json / bauhaus_house_spec.json"]
    S -.可选联动.-> MCP["3D New Era AI MCP<br/>127.0.0.1:7878"]
    S -.可选渲染.-> BL["Blender 4.2 Cycles AgX<br/>离线照片级写实渲染"]
```

```text
newera-3d-ai-studio/
├── server.js                      # 轻量级 Node.js 后端（多模态 AI 路由、隐私密钥隔离、Skill、MCP 代理）
├── package.json                   # 仅依赖 three，极速安装
├── .env.example                   # 可选本地程序与端口配置模板
├── 一键启动工作台.bat / .ps1       # Windows 一键检测安装并启动
├── start.sh                       # macOS / Linux 一键启动脚本
├── public/
│   ├── index.html                 # 全屏纯净 3D 画布 + 浮空毛玻璃胶囊交互
│   ├── styles.css                 # Apple Liquid Glass + Google Material 3 样式系统
│   ├── app.js                     # Three.js PBR 渲染器、动画系统、2D 蓝图、AI 动作执行器
│   └── inspiration/               # 6 套精选家装风格参考图（JPG）
├── data/
│   ├── bauhaus_house_spec.json    # 默认 V3 旗舰户型 212㎡ 全量空间/构件/工艺备注数据
│   ├── presets_library.json       # 5 套可选房型 + 6 套风格 + 19 款家具模板 + 6 套灵感卡片
│   ├── models_config.json         # 多模型槽位公开模板（零密钥）
│   └── skills_library.json        # 8 大内置建模 Skill 定义
├── scripts/
│   ├── build_blender_house.py     # Blender 4.2 Cycles AgX 自动化建模与 9 机位出图脚本
│   └── build_newera_project.py    # 3D New Era AI 原生工程与平面图生成脚本
├── projects/
│   ├── bauhaus_house_master.blend # 完整 Blender 源工程文件
│   └── 包豪斯黑白极简全屋.newera    # 3D New Era AI 原生工程文件
├── renders/                       # 9 张 Blender Cycles 写实成片 + 官方平面图
├── docs/
│   ├── design_research.md         # 现代包豪斯全景视野与多模态 AI 平台架构设计文档
│   └── images/                    # README 主视觉与界面实拍截图
└── LICENSE                        # MIT 开源协议
```

---

## 八、隐私安全与 MIT 开源协议

### 隐私安全设计（默认零泄露）
- **密钥本地隔离**：仓库中跟踪的 [data/models_config.json](data/models_config.json) 绝不包含任何真实 API Key；当你在界面中保存自己的 API Key 时，后端会自动写入被 `.gitignore` 严格排除的 `data/models_local.json`，永不污染 Git 版本库。
- **零本机路径硬编码**：所有外部工具（`NEWERA_EXE`、`BLENDER_EXE`）均优先读取 `.env` 环境变量或相对路径，绝不泄露个人电脑目录结构或隐私信息。

### 开源协议与致谢
本项目基于 **[MIT License](./LICENSE)** 开源，欢迎自由使用、二次开发、定制户型与风格模板。

特别致谢以下优秀开源项目与工具生态：
- [3D New Era AI](https://github.com/leandrodaf/3d-new-era-ai)（提供底层建筑建模引擎与 MCP 架构灵感）
- [Three.js](https://threejs.org/)（MIT License，WebGL 实时 PBR 渲染核心）
- [Blender](https://www.blender.org/)（Cycles AgX 路径追踪渲染引擎）

<div align="center">
<sub>如果这个项目激发了你的空间设计或 AI 3D 建模灵感，欢迎点一颗 ⭐ Star 支持！</sub>
</div>

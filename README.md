# House-Design-Tool

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-green.svg)](https://nodejs.org/)

自己折腾房子设计和装修方案时，顺手做的一个本地中文 3D 室内建模工具。

最早是拿开源项目 [3D New Era AI](https://github.com/leandrodaf/3d-new-era-ai) 来画户型，但原版全是英文，很多操作偏 CAD、上手有点门槛。干脆自己套了一层中文 Web 界面，把 **Three.js 实时漫游**、**几套常用的初始房型和家具**、**家装风格参考图**、**Blender Cycles 写实渲染** 和 **AI 对话/以图建模** 揉到了一起。

只装个 Node.js 就能直接跑起来，不填任何 API Key 也能用。

![主视觉预览](docs/images/hero_showcase.jpg)

---

## 为什么做这个 & 实际能干嘛

一开始只是想给自己画一套黑白极简、偏现代包豪斯风格的房子，列了一堆很具体的居住需求：
- 通铺哑光大砖、全屋无主灯、手机能联动智能家居状态；
- 入户玄关柜底部抬升 20cm 直接踢鞋进去、配一块薄地毯方便放包和外套，进门有虚掩隔断挡住客厅沙发，旁边紧挨着干湿三分离客卫方便回家洗手；
- 阳台放立式洗烘塔和杂物柜，同时尽量把客厅和南向阳台打通，视野要开阔；
- 餐厅用不容易渗油污的不锈钢餐桌，平时吃饭写东西都能用；厨房留好嵌入式冰箱、洗碗机、台下烤箱和集中放微波炉/空气炸锅/电饭煲的位置；
- 主卧带 U 形透明玻璃衣帽间（开门亮弱灯）、梳妆台、不带淋浴的纯干主卫，另外还有次卧、客卧和带大白墙投影+电竞区的书房；
- 所有悬空结构和离地高度都给上下水扫地机器人留足通行空间。

画着画着觉得把这套东西做成通用工具挺有意思的，就顺手把常见小户型/两室/大横厅、几种主流家装风格和常用家具都塞了进去，做成现在这个 `House-Design-Tool`。

---

## 界面长什么样（实拍）

界面尽量做得干净了一点，平时整个屏幕就是 3D 场景，需要切视角、换户型、加家具或者找 AI 聊天的时候，点一下底部的胶囊栏再展开，点空白处就收起来。

### 1. 全屏 3D 漫游 & 光标悬停看材质备注

鼠标直接移到墙面、地砖、玻璃门或者家具上，旁边会弹一个小卡片，写着材质、隔音分贝、扫地机离地净空这些细节；左键点一下可以锁定并直接改备注保存。

| 3D 实时漫游（客厅与南向全景阳台） | 鼠标悬停查看材质/隔音/净空备注 |
| :---: | :---: |
| <img src="docs/images/ui_3d_living.png" alt="3D 漫游界面" width="460"/> | <img src="docs/images/ui_hover_quicklook.png" alt="光标悬停工艺备注" width="460"/> |

### 2. 风格参考图库 & 拖图/打字让 AI 建模

不知道配什么颜色或材质时，可以直接翻内置的风格参考图：点 **「套用同款」** 会直接把当前 3D 房间的材质灯光换掉，点 **「以图建模」** 会把图片主色调提出来直接发给 AI 面板。也可以自己拖本地找的装修图进去，再打字告诉它想在哪个房间放什么家具。

| 内置 6 套家装风格参考 | AI 面板（支持传图 + 打字建模 + Skill） |
| :---: | :---: |
| <img src="docs/images/ui_style_inspirations.png" alt="风格灵感参考" width="460"/> | <img src="docs/images/ui_ai_multimodal.png" alt="AI 图文建模面板" width="460"/> |

### 3. 自动生成的 2D 平面蓝图

顶部切到「2D 蓝图」就能看到当前户型的平面尺寸、隔音墙和扫地机器人通行路线，换房型或者新加家具后会跟着实时变。

<img src="docs/images/ui_2d_blueprint.png" alt="2D 中文平面蓝图" width="760"/>

---

## 内置的家装风格参考图

平时逛建筑和装修图库整理了 6 种比较耐看的极简风格（图在 `public/inspiration/` 目录里），可以在软件里直接切换对比：

| 现代包豪斯 · 黑白极简 | 安藤风 · 清水混凝土 | 侘寂 · 暖灰微水泥 |
| :---: | :---: | :---: |
| <img src="public/inspiration/style_bauhaus_bw.jpg" alt="现代包豪斯黑白" width="280"/> | <img src="public/inspiration/style_ando_concrete.jpg" alt="清水混凝土" width="280"/> | <img src="public/inspiration/style_wabi_microcement.jpg" alt="侘寂微水泥" width="280"/> |

| 未来感 · 拉丝不锈钢 | 意式极简 · 黑白单色 | 北欧极简 · 留白原木 |
| :---: | :---: | :---: |
| <img src="public/inspiration/style_cyber_steel.jpg" alt="拉丝不锈钢" width="280"/> | <img src="public/inspiration/style_italian_mono.jpg" alt="意式黑白单色" width="280"/> | <img src="public/inspiration/style_nordic_minimal.jpg" alt="北欧极简原木" width="280"/> |

---

## Blender Cycles 写实渲染成片

Web 端的 Three.js 主要图个实时流畅，真想看接近实拍的光影效果，还是得靠 Blender Cycles。仓库里直接带了完整的 `.blend` 源工程（`projects/bauhaus_house_master.blend`）和 9 张默认 212㎡ 包豪斯户型的渲染图（AgX 色彩管理 + 物理天空）：

| 南向 11.8m 全景阳台与客厅打通 | 全屋俯视剖切 | 客厅落地窗与嵌入式抽拉电视 |
| :---: | :---: | :---: |
| <img src="renders/09_南向全景阳台与客厅一体化视野.png" alt="南向全景阳台" width="280"/> | <img src="renders/01_全屋俯视剖切.png" alt="全屋俯视剖切" width="280"/> | <img src="renders/02_客厅落地窗与嵌入式抽拉电视.png" alt="客厅落地窗与电视" width="280"/> |

| 夜间全屋无主灯效果 | 入户抬升鞋柜与三分离客卫 | 玻璃厨房与不锈钢餐桌 |
| :---: | :---: | :---: |
| <img src="renders/08_夜间无主灯氛围客厅.png" alt="夜间无主灯客厅" width="280"/> | <img src="renders/03_入户玄关与三分离客卫.png" alt="玄关与三分离客卫" width="280"/> | <img src="renders/04_半开放玻璃厨房与不锈钢餐桌.png" alt="厨房与餐桌" width="280"/> |

| 主卧落地窗与梳妆台 | U 形透明玻璃衣帽间与纯干主卫 | 投影大白墙与电竞书房 |
| :---: | :---: | :---: |
| <img src="renders/05_主卧U形透明感应衣帽间与梳妆台.png" alt="主卧与梳妆台" width="280"/> | <img src="renders/06_U形茶灰透明衣帽间与无淋浴主卫.png" alt="衣帽间与主卫" width="280"/> | <img src="renders/07_书房投影大白墙与电竞区.png" alt="投影电竞书房" width="280"/> |

另外还有一份 `3D New Era AI` 导出的原版平面图和工程文件：[00_newera官方平面图.png](renders/00_newera官方平面图.png) / [包豪斯黑白极简全屋.newera](projects/包豪斯黑白极简全屋.newera)。

---

## 怎么下载和运行

只需要本机装了 **[Node.js 18+](https://nodejs.org/)**，整个项目唯一的外部依赖就是 `three`，装起来很快。

### 命令行启动

```bash
git clone https://github.com/CuiCui777-ETI/House-Design-Tool.git
cd House-Design-Tool
npm install
npm start
```

启动后浏览器打开 `http://127.0.0.1:3888` 就行。

### 懒人一键脚本

- **Windows**：直接双击根目录的 `一键启动工作台.bat`（或者运行 `一键启动工作台.ps1`），没装依赖会自动帮你 `npm install` 并弹出浏览器。
- **macOS / Linux**：终端跑一下 `chmod +x start.sh && ./start.sh`。

### 如果想联动本地 Blender 或 3D New Era AI（可选）

普通预览和 AI 建模不需要这一步。如果你自己电脑上装了 Blender 4.x 或 `3D New Era AI` 客户端，想重新跑离线渲染或 MCP 同步，可以复制一份环境变量文件填上路径：

```bash
cp .env.example .env
```

然后在 `.env` 里填 `BLENDER_EXE` / `NEWERA_EXE` 即可（`.env` 已经在 `.gitignore` 里，不用担心误传）。

---

## 里面自带了哪些初始内容

不想从空白画布开始的话，直接在「布局与样式」里选就行，数据都放在 [data/presets_library.json](data/presets_library.json) 里，也可以自己改 JSON 往里加：

- **5 套初始房型**：
  1. `212㎡` 现代包豪斯全景南阳台版（默认，11.8m 南向大阳台 + 隐形洗烘杂物柜 + 7.6m 客厅 + 四室两卫）
  2. `186㎡` 经典西阳台四室版（早期方案，留着方便对比改造前后的视野）
  3. `212㎡` 无墙大横厅中岛版（把厨房打开加了 2.6m 岩板中岛）
  4. `98㎡` 现代极简两室全景阳台版（适合小家庭/情侣）
  5. `58㎡` 单身极简开间公寓（一居室带落地窗和吧台）
- **6 套材质风格**：包豪斯黑白 / 安藤清水混凝土 / 侘寂微水泥 / 拉丝不锈钢 / 意式单色 / 北欧原木。
- **19 款基础家具模板**：按客厅、厨餐、卧室、书房、玄关软装分好类了，矮沙发、瓦西里椅、拉丝不锈钢餐桌、20cm 抬升鞋柜、扫地机基站餐边柜、透明玻璃衣柜、电竞桌、落地橄榄树这些点一下就能放进房间，也可以自己调长宽高和离地高度。

---

## 关于 AI 建模、多模型和 Skill

- **没 API Key 也能跑**：默认选的是本地离线引擎，上传参考图时前端会用 Canvas 提取主色板、明度和冷暖倾向，再配合简单的中文解析去换风格或加家具，日常体验够用。
- **接外部大模型**：点顶部右上角齿轮，可以切换并配置 **OpenAI (GPT-4o)**、**Gemini**、**DeepSeek**、**Claude** 或者本地 **Ollama (`qwen2.5vl`)**。需要看图建模的话建议用带视觉能力的模型。
- **内置 8 个常用 Skill + 导出 `SKILL.md`**：把“以图换风格 / 以图建家具 / 夜间无主灯演示 / 扫地机净空检查”这些常用操作做成了快捷 Skill，也支持一键导出标准 `SKILL.md`，丢给 Claude Code、Cursor 或者 Antigravity 之类的 Agent 就能直接通过本地 HTTP/MCP 接口帮你改场景。

---

## 目录大概结构

```text
House-Design-Tool/
├── server.js                  # Node 后端（无框架，负责静态服务、AI 转发、本地配置和 MCP 代理）
├── public/                    # 前端页面、样式、Three.js 场景代码、6 套风格参考图
├── data/                      # 户型 JSON、预设库、Skill 库、模型公开模板（不含任何 Key）
├── scripts/                   # Blender Cycles 建模渲染脚本 & New Era 工程生成脚本
├── projects/                  # .blend 工程文件与 .newera 工程文件
├── renders/                   # 9 张 Blender Cycles 渲染图 + 平面图
├── docs/                      # 设计笔记和 README 截图
├── .env.example               # 本地可选路径配置模板
└── LICENSE                    # MIT 协议
```

---

## 隐私说明 & 现阶段的一些不足（TODO）

**隐私方面**：仓库里的 `data/models_config.json` 没有任何 API Key；在网页设置里填了自己的 Key 后，后端会单独存到本地的 `data/models_local.json`（已被 `.gitignore` 忽略），不会提交到 Git。

**目前还比较粗糙的地方 / 后面有空想继续改的**：
- 网页端 3D 家具目前都是用 Three.js 基础几何体拼的参数化模型，用来推敲尺寸、动线和配色没问题，但细节肯定比不上 Blender 渲染图；后面考虑支持导入 `.glb` 模型。
- 5 套房型目前是通过 JSON 预设切换的，还没做鼠标在 2D 蓝图上自由拖拽改墙体的编辑器。
- 本地无 Key 引擎的中文意图解析比较偏规则匹配，复杂一点的空间摆放需求建议还是接个支持视觉的大模型。

---

## 协议与致谢

基于 **[MIT License](./LICENSE)** 开源，随便拿去改、拿去画自己家都行。

感谢以下开源项目和工具：
- [3D New Era AI](https://github.com/leandrodaf/3d-new-era-ai)
- [Three.js](https://threejs.org/)
- [Blender](https://www.blender.org/)

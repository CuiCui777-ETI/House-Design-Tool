# House-Design-Tool

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-green.svg)](https://nodejs.org/)

A local 3D residential layout and interior modeling workbench adapted from [3D New Era AI](https://github.com/leandrodaf/3d-new-era-ai). It provides a localized Chinese web interface over **Three.js** for real-time spatial inspection, paired with **multimodal (image + text) AI furniture modeling**, starter floor plans, interior style references, and **Blender Cycles** offline rendering scripts.

The application runs locally with only Node.js 18+ and works out of the box without external API keys.

![Architectural overview](docs/images/hero_showcase.jpg)

---

## Overview

`House-Design-Tool` was developed to simplify residential spatial planning and interior prototyping compared with traditional CAD tools. The default project models a 212 m² modern Bauhaus black-and-white residence with explicit functional constraints:

- Large-format matte floor tiles throughout, glare-free recessed/linear lighting without central ceiling fixtures, and smart-home state controls.
- Entry foyer with a 200 mm raised shoe cabinet, low-profile entry mat, privacy partition screening the living area, and an adjacent three-way separated guest bathroom.
- 11.8 m south-facing panoramic balcony integrated with the living room via pocket folding doors, concealing a stacked washer-dryer tower and floor-to-ceiling utility storage at both ends.
- Brushed 304 stainless-steel dining/work table, recessed refrigerator, under-counter dishwasher and oven, and dedicated appliance tall cabinet.
- Master suite with a U-shaped transparent glass walk-in closet (door-activated low lighting), vanity desk, and dry-only half bath, plus a secondary bedroom, guest room, and projection/gaming study.
- Minimum 20 mm floor clearance across suspended cabinetry and furniture for an automated robot vacuum with plumbing hookups.

---

## Interface & Capabilities

The web workspace keeps the 3D viewport unobstructed by default. Camera presets, layout/style selectors, AI modeling, lighting toggles, and component controls expand on click from the floating bottom dock.

### 1. Real-Time 3D Walkthrough & Hover Material Notes

Hovering over any wall, floor finish, glazing system, or furniture element displays a compact specification card covering materials, surface finish, acoustic rating, floor clearance, and smart-home linkage. Clicking locks the card for inline editing and persistence.

| 3D Viewport (Living Room & South Balcony) | Hover Specification Card |
| :---: | :---: |
| <img src="docs/images/ui_3d_living.png" alt="3D viewport" width="460"/> | <img src="docs/images/ui_hover_quicklook.png" alt="Hover specification card" width="460"/> |

### 2. Style Reference Library & Multimodal AI Modeling

Users can browse six built-in interior style references, apply matching PBR material palettes with one click, or send a reference image directly to the AI panel. Uploading or dragging any local image extracts its dominant color palette, luminance, and color temperature via Canvas for either offline rule-based modeling or vision-capable LLMs.

| Built-in Style Reference Gallery | Multimodal AI Panel (Image + Text + Skills) |
| :---: | :---: |
| <img src="docs/images/ui_style_inspirations.png" alt="Style reference gallery" width="460"/> | <img src="docs/images/ui_ai_multimodal.png" alt="Multimodal AI panel" width="460"/> |

### 3. Dynamic 2D Architectural Floor Plan

Switching to the 2D view generates a live SVG floor plan reflecting the active layout, acoustic partitions, room areas, custom-added furniture, and robot vacuum clearance paths.

<img src="docs/images/ui_2d_blueprint.png" alt="Dynamic 2D floor plan" width="760"/>

---

## Built-in Interior Style References

Six architectural and interior finish profiles are bundled under `public/inspiration/` and mapped to Three.js PBR material sets:

| Modern Bauhaus Monochrome | Exposed Concrete (Ando-Inspired) | Warm Microcement (Wabi-Sabi) |
| :---: | :---: | :---: |
| <img src="public/inspiration/style_bauhaus_bw.jpg" alt="Modern Bauhaus monochrome" width="280"/> | <img src="public/inspiration/style_ando_concrete.jpg" alt="Exposed concrete" width="280"/> | <img src="public/inspiration/style_wabi_microcement.jpg" alt="Warm microcement" width="280"/> |

| Brushed Stainless Industrial | Italian Minimalist Monochrome | Nordic Minimalist Light Wood |
| :---: | :---: | :---: |
| <img src="public/inspiration/style_cyber_steel.jpg" alt="Brushed stainless industrial" width="280"/> | <img src="public/inspiration/style_italian_mono.jpg" alt="Italian minimalist monochrome" width="280"/> | <img src="public/inspiration/style_nordic_minimal.jpg" alt="Nordic minimalist light wood" width="280"/> |

---

## Blender Cycles Photorealistic Renders

For physically based lighting beyond real-time WebGL, the repository includes the complete Blender scene (`projects/bauhaus_house_master.blend`), automated build/render script (`scripts/build_blender_house.py`), and nine Cycles renders using AgX color management and Nishita physical sky:

| South Panoramic Balcony & Living Room | Top-Down Cutaway Overview | Living Room Glazing & Recessed TV |
| :---: | :---: | :---: |
| <img src="renders/09_南向全景阳台与客厅一体化视野.png" alt="South panoramic balcony" width="280"/> | <img src="renders/01_全屋俯视剖切.png" alt="Top-down cutaway" width="280"/> | <img src="renders/02_客厅落地窗与嵌入式抽拉电视.png" alt="Living room glazing and TV" width="280"/> |

| Nighttime Indirect Lighting | Entry Foyer & Three-Way Bathroom | Glass-Enclosed Kitchen & Steel Dining Table |
| :---: | :---: | :---: |
| <img src="renders/08_夜间无主灯氛围客厅.png" alt="Nighttime lighting" width="280"/> | <img src="renders/03_入户玄关与三分离客卫.png" alt="Entry foyer and bathroom" width="280"/> | <img src="renders/04_半开放玻璃厨房与不锈钢餐桌.png" alt="Kitchen and dining table" width="280"/> |

| Master Bedroom & Vanity Area | U-Shaped Glass Closet & Dry Master Bath | Projection Wall & Gaming Study |
| :---: | :---: | :---: |
| <img src="renders/05_主卧U形透明感应衣帽间与梳妆台.png" alt="Master bedroom and vanity" width="280"/> | <img src="renders/06_U形茶灰透明衣帽间与无淋浴主卫.png" alt="U-shaped glass closet" width="280"/> | <img src="renders/07_书房投影大白墙与电竞区.png" alt="Projection and gaming study" width="280"/> |

Native `3D New Era AI` exports are also included: [00_newera官方平面图.png](renders/00_newera官方平面图.png) and [包豪斯黑白极简全屋.newera](projects/包豪斯黑白极简全屋.newera).

---

## Getting Started

### Requirements

- [Node.js 18+](https://nodejs.org/)
- `three` is the only runtime dependency. Python, Blender, and API keys are optional.

### Quick Start

```bash
git clone https://github.com/CuiCui777-ETI/House-Design-Tool.git
cd House-Design-Tool
npm install
npm start
```

Open `http://127.0.0.1:3888` in your browser.

### Launcher Scripts

- **Windows**: Double-click `一键启动工作台.bat` (or run `一键启动工作台.ps1`). Dependencies are installed automatically on first launch.
- **macOS / Linux**: Run `chmod +x start.sh && ./start.sh`.

### Optional Local Tool Integration

To enable `3D New Era AI` MCP synchronization or re-render scenes locally with Blender 4.x, copy the environment template and set your local paths:

```bash
cp .env.example .env
```

Configure `NEWERA_EXE` and/or `BLENDER_EXE` inside `.env` (excluded from Git via `.gitignore`).

---

## Starter Assets & Presets

All starter configurations are defined in [data/presets_library.json](data/presets_library.json) and can be extended directly:

- **5 Starter Floor Plans**:
  1. `panoramic_south_flagship` (212 m²) — 11.8 m south panoramic balcony, concealed laundry/storage cabinets, 7.6 m living room, 4 bedrooms, 2 baths.
  2. `classic_west_balcony` (186 m²) — Compact four-bedroom layout with a west utility balcony.
  3. `grand_horizontal_social` (212 m²) — Open-plan kitchen with a 2.6 m cantilevered stone island.
  4. `nordic_two_bed_loft` (98 m²) — Two-bedroom apartment with a 7.8 m south balcony.
  5. `minimal_studio_flat` (58 m²) — Single-occupant open studio with full-height south glazing and bar counter.
- **6 Material & Lighting Styles**: Bauhaus monochrome, exposed concrete, warm microcement, brushed stainless steel, Italian monochrome, and Nordic light wood.
- **19 Parametric Furniture Templates**: Categorized across living, kitchen/dining, bedroom, study, and entry/decor with configurable dimensions and clearance notes.

---

## AI Models, Skills & Agent Integration

- **Zero-Key Default Engine**: Runs fully offline by extracting image color palettes and parsing structured Chinese layout/furniture prompts.
- **Multi-Model Support**: Configurable slots in the settings modal for **OpenAI (GPT-4o)**, **Gemini**, **DeepSeek**, **Claude**, and local **Ollama (`qwen2.5vl`)** via OpenAI-compatible endpoints.
- **Built-in Skills & `SKILL.md` Export**: Includes 8 reusable workflow skills (style transfer from image, furniture generation, clearance audit, day/night lighting demo, Cycles rendering) and supports exporting a standard `SKILL.md` file so external agents (Claude Code, Cursor, Antigravity) can drive the workbench via REST/MCP.

---

## Project Structure

```text
House-Design-Tool/
├── server.js                  # Dependency-free Node.js HTTP server, AI router, local secret isolation, MCP proxy
├── public/                    # Frontend UI (HTML/CSS/Three.js) and 6 style reference images
├── data/                      # Floor plan specs, presets library, skills library, public model templates
├── scripts/                   # Blender Cycles automation script and 3D New Era AI builder script
├── projects/                  # Master .blend file and native .newera project file
├── renders/                   # 9 Cycles renders and exported floor plan
├── docs/                      # Architecture notes and UI screenshots
├── .env.example               # Optional local executable and port configuration template
└── LICENSE                    # MIT License
```

---

## Privacy & Known Limitations

**Privacy & Secret Isolation**
- `data/models_config.json` tracked in Git contains no API keys.
- User-entered API keys saved through the UI are written exclusively to `data/models_local.json`, which is ignored by `.gitignore`.

**Current Limitations**
- Real-time web furniture uses parametric Three.js primitives rather than high-poly meshes; `.glb` import is planned.
- Floor plans switch via structured JSON presets; freehand wall editing directly on the 2D canvas is not yet implemented.
- The offline zero-key engine relies on heuristic parsing and palette extraction; complex spatial edits work best with a vision-enabled LLM.

---

## License & Acknowledgments

Released under the **[MIT License](./LICENSE)**.

Built with and inspired by:
- [3D New Era AI](https://github.com/leandrodaf/3d-new-era-ai)
- [Three.js](https://threejs.org/)
- [Blender](https://www.blender.org/)

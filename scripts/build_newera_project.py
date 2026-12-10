import json
import os
import shutil
import subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPEC_PATH = os.path.join(ROOT, "data", "bauhaus_house_spec.json")
NEWERA_EXE = (
    os.environ.get("NEWERA_EXE")
    or shutil.which("newera")
    or os.path.abspath(os.path.join(ROOT, "..", "3D New Era AI", "newera.exe"))
)
OUT_PROJECT = os.path.join(ROOT, "projects", "包豪斯黑白极简全屋.newera")
OUT_AUDIT = os.path.join(ROOT, "projects", "newera_audit.json")
OUT_PLAN_PNG = os.path.join(ROOT, "renders", "00_newera官方平面图.png")

with open(SPEC_PATH, "r", encoding="utf-8") as f:
    spec = json.load(f)

DEPTH_M = spec["meta"]["dimensions_m"]["depth"]


def to_cm(x, y):
    return [round(x * 100, 1), round((DEPTH_M - y) * 100, 1)]


class NewEraMCP:
    def __init__(self, exe):
        self.p = subprocess.Popen(
            [exe, "mcp", "--standalone"],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        self.seq = 0
        self.rpc(
            "initialize",
            {
                "protocolVersion": "2024-11-05",
                "capabilities": {},
                "clientInfo": {"name": "bauhaus-builder-v3", "version": "3.0"},
            },
        )
        self.p.stdin.write(json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}) + "\n")
        self.p.stdin.flush()

    def rpc(self, method, params):
        self.seq += 1
        req = {"jsonrpc": "2.0", "id": self.seq, "method": method, "params": params}
        self.p.stdin.write(json.dumps(req, ensure_ascii=False) + "\n")
        self.p.stdin.flush()
        line = self.p.stdout.readline()
        if not line:
            raise RuntimeError(f"newera exited early: {self.p.stderr.read()}")
        return json.loads(line)

    def call(self, name, args):
        res = self.rpc("tools/call", {"name": name, "arguments": args})
        if "error" in res:
            print(f"[WARN] {name} error:", res["error"])
            return res
        content = res.get("result", {}).get("content", [])
        return content[0].get("text", "") if content else ""

    def close(self):
        try:
            self.p.terminate()
            self.p.wait(timeout=3)
        except Exception:
            self.p.kill()


def main():
    client = NewEraMCP(NEWERA_EXE)
    try:
        client.call("file", {"action": "new"})
        client.call(
            "edit_home",
            {
                "name": spec["meta"]["project_name"],
                "north": 0,
                "compass_visible": True,
                "people": {"occupants": 3, "stature": 168},
            },
        )

        walls_payload = []
        for w in spec["walls"]:
            if w["kind"] == "screen_bauhaus":
                continue
            color = "#f5f5f3"
            if w["kind"] in ("glass_kitchen", "glass_study", "glass_sliding", "glass_pocket"):
                color = "#cfd6dc"
            elif w["kind"] == "frosted_glass":
                color = "#dde2e5"
            walls_payload.append(
                {
                    "pts": [to_cm(*w["a"]), to_cm(*w["b"])],
                    "t": round(w["t"] * 100, 1),
                    "h": round(w["h"] * 100, 1),
                    "sides": color,
                }
            )

        floor_mat_map = {
            "tile_light_matte": "tiles #e7e7e4 90",
            "tile_dark_matte": "tiles #45474a 75",
            "tile_warm_matte": "tiles #ddd9d2 90",
        }
        rooms_payload = []
        for r in spec["rooms"]:
            x0, y0, x1, y1 = r["rect"]
            pts = [to_cm(x0, y1), to_cm(x1, y1), to_cm(x1, y0), to_cm(x0, y0)]
            rooms_payload.append(
                {
                    "name": r["name"],
                    "pts": pts,
                    "floor_mat": floor_mat_map.get(r["floor_type"], "tiles #e7e7e4 90"),
                    "ceil_mat": "#f8f8f6",
                }
            )

        print("Create walls/rooms:", str(client.call("create", {"walls": walls_payload, "rooms": rooms_payload, "exact": True}))[:240])

        op_map = {
            "door_entry": "door",
            "window_floor": "french-window",
            "window": "window",
            "sliding_glass": "door-sliding",
            "pocket_sliding_glass": "door-sliding",
            "door": "door",
            "door_open": "passage",
            "door_glass": "door",
            "door_frosted": "door",
        }
        openings_items = [
            {
                "cat": op_map.get(op["type"], "door"),
                "at": to_cm(op["pos"][0], op["pos"][1]),
                "w": round(op["w"] * 100, 1),
                "h": round(op["h"] * 100, 1),
                "elev": round(op["sill"] * 100, 1),
                "name": op["name"],
                "color": [26, 26, 28],
            }
            for op in spec["openings"]
        ]
        print("Openings:", str(client.call("place", {"items": openings_items}))[:240])

        place_items = [
            # === South Panoramic Balcony (11.8m x 1.90m: West concealed stacked laundry + 6.2m clear flow + East-Central lounge + East storage) ===
            {"cat": "washer", "at": to_cm(0.48, 0.95), "w": 64, "d": 64, "h": 85, "facing": "+x", "color": [30, 30, 32], "name": "滚筒洗衣机(阳台西端隐形立式下层)"},
            {"cat": "dryer", "at": to_cm(0.48, 0.95), "w": 64, "d": 64, "h": 85, "elev": 88, "facing": "+x", "color": [30, 30, 32], "name": "热泵烘干机(阳台西端隐形立式上层)"},
            {"cat": "wardrobe", "at": to_cm(11.34, 0.95), "w": 144, "d": 64, "h": 265, "facing": "-x", "color": [242, 242, 240], "name": "阳台东端隐形通顶杂物收纳柜"},
            {"cat": "armchair", "at": to_cm(7.70, 0.96), "w": 76, "d": 80, "h": 72, "facing": "+y", "color": [28, 28, 30], "name": "包豪斯镀铬户外躺椅(左)"},
            {"cat": "side-table", "at": to_cm(8.55, 0.92), "w": 46, "d": 46, "h": 45, "color": [26, 26, 28], "name": "阳台极简黑钢圆边几"},
            {"cat": "armchair", "at": to_cm(9.40, 0.96), "w": 76, "d": 80, "h": 72, "facing": "+y", "color": [28, 28, 30], "name": "包豪斯镀铬户外躺椅(右)"},
            {"cat": "plant", "at": to_cm(10.42, 0.95), "w": 56, "d": 56, "h": 210, "color": [68, 86, 62], "name": "2.1m雕塑感室内橄榄树"},

            # === Entry Foyer (3.0m wide, 1.45m entry passage) ===
            {"cat": "rug", "at": to_cm(6.20, 12.05), "w": 140, "d": 90, "h": 1, "color": [40, 40, 42], "name": "入户极薄地毯(6mm)"},
            {"cat": "wardrobe", "at": to_cm(4.90, 11.25), "w": 230, "d": 42, "h": 250, "elev": 20, "facing": "+x", "color": [244, 244, 242], "name": "200mm抬升玄关鞋柜"},
            {"cat": "bookcase", "at": to_cm(5.42, 9.96), "w": 145, "d": 28, "h": 252, "elev": 15, "facing": "+y", "color": [28, 28, 30], "name": "包豪斯虚掩隔断架"},

            # === T-Shaped 3-Way Split Guest Bath (ZERO cross-traffic) ===
            {"cat": "basin-cabinet", "at": to_cm(8.30, 12.38), "w": 118, "d": 50, "h": 85, "elev": 18, "facing": "+y", "color": [36, 36, 38], "name": "外置悬空洗手台+护肤镜柜"},
            {"cat": "toilet", "at": to_cm(9.68, 12.02), "w": 55, "d": 65, "h": 10, "facing": "+y", "color": [245, 245, 245], "name": "独立节地蹲坑"},
            {"cat": "shower", "at": to_cm(11.15, 12.22), "w": 95, "d": 95, "h": 220, "facing": "+y", "color": [220, 224, 228], "name": "独立毛玻璃隐私淋浴房"},

            # === 270° Panoramic Grand Living Room (7.6m wide!) ===
            {"cat": "tv-stand", "at": to_cm(7.32, 3.80), "w": 255, "d": 36, "h": 35, "elev": 15, "facing": "-x", "color": [25, 25, 27], "name": "抽拉隐藏式电视柜"},
            {"cat": "tv", "at": to_cm(7.46, 3.80), "w": 218, "d": 6, "h": 124, "elev": 75, "facing": "-x", "color": [18, 18, 20], "name": "墙体嵌入式98寸巨幅电视"},
            {"cat": "sofa-3", "at": to_cm(3.45, 3.95), "w": 272, "d": 100, "h": 68, "facing": "+x", "color": [34, 34, 36], "name": "矮款低背沙发(150mm高脚)"},
            {"cat": "armchair", "at": to_cm(4.95, 5.75), "w": 76, "d": 68, "h": 73, "facing": "+y", "color": [28, 28, 30], "name": "包豪斯瓦西里单椅"},
            {"cat": "coffee-table", "at": to_cm(5.15, 3.95), "w": 130, "d": 90, "h": 34, "color": [24, 24, 26], "name": "黑白极简低茶几"},

            # === Wall-Free Grand Dining Room ===
            {"cat": "dining-table-6", "at": to_cm(4.20, 7.75), "w": 195, "d": 92, "h": 75, "color": [205, 210, 214], "name": "拉丝304不锈钢包豪斯餐桌"},
            {"cat": "sideboard", "at": to_cm(0.36, 7.75), "w": 195, "d": 46, "h": 240, "facing": "+x", "color": [30, 30, 32], "name": "餐边柜(底部藏上下水扫地机基站)"},

            # === Semi-Open Glass Kitchen ===
            {"cat": "fridge", "at": to_cm(0.46, 11.35), "w": 90, "d": 66, "h": 205, "facing": "+x", "color": [242, 242, 240], "name": "嵌入式双开门大冰箱"},
            {"cat": "base-cabinet", "at": to_cm(0.46, 10.15), "w": 120, "d": 64, "h": 235, "facing": "+x", "color": [32, 32, 34], "name": "三联小家电集中高柜(微波炉/空气炸锅/电饭煲)"},
            {"cat": "dishwasher", "at": to_cm(1.60, 12.36), "w": 60, "d": 60, "h": 85, "facing": "+y", "color": [30, 30, 32], "name": "台下嵌入式洗碗机"},
            {"cat": "sink-counter", "at": to_cm(2.65, 12.36), "w": 135, "d": 62, "h": 86, "facing": "+y", "color": [240, 240, 238], "name": "石英石台面大单槽"},
            {"cat": "oven", "at": to_cm(3.95, 12.36), "w": 60, "d": 60, "h": 85, "facing": "+y", "color": [24, 24, 26], "name": "台下嵌入式大烤箱"},
            {"cat": "cooktop", "at": to_cm(3.95, 12.36), "w": 75, "d": 50, "h": 6, "elev": 86, "facing": "+y", "color": [20, 20, 22], "name": "极简嵌入灶具"},
            {"cat": "hood", "at": to_cm(3.95, 12.36), "w": 85, "d": 48, "h": 55, "elev": 165, "facing": "+y", "color": [26, 26, 28], "name": "极简隐藏吸油烟机"},

            # === Study ===
            {"cat": "desk", "at": to_cm(9.05, 6.85), "w": 220, "d": 76, "h": 76, "facing": "-y", "color": [28, 28, 30], "name": "2.2m包豪斯双屏电竞长桌"},
            {"cat": "office-chair", "at": to_cm(9.05, 7.65), "w": 64, "d": 64, "h": 110, "facing": "+y", "color": [26, 26, 28], "name": "人体工学电竞椅"},

            # === Master Bedroom Suite + U-Closet + Dry Master Bath ===
            {"cat": "bed-king", "at": to_cm(13.00, 3.15), "w": 190, "d": 210, "h": 58, "facing": "+x", "color": [42, 42, 45], "name": "主卧1.8m落地气压棉被储物床"},
            {"cat": "dresser", "at": to_cm(16.15, 3.15), "w": 150, "d": 50, "h": 76, "elev": 18, "facing": "-x", "color": [244, 244, 242], "name": "女主人三色镜灯梳妆台"},
            {"cat": "armchair", "at": to_cm(14.80, 1.05), "w": 76, "d": 80, "h": 72, "facing": "-y", "color": [180, 180, 182], "name": "主卧南窗阳光阅读单椅"},
            {"cat": "wardrobe", "at": to_cm(12.16, 7.22), "w": 154, "d": 48, "h": 270, "facing": "+x", "color": [68, 66, 64], "name": "U形茶灰透明感应衣柜(西)"},
            {"cat": "wardrobe", "at": to_cm(13.10, 8.33), "w": 140, "d": 48, "h": 270, "facing": "+y", "color": [68, 66, 64], "name": "U形茶灰透明感应衣柜(北)"},
            {"cat": "wardrobe", "at": to_cm(14.04, 7.22), "w": 154, "d": 48, "h": 270, "facing": "-x", "color": [68, 66, 64], "name": "U形茶灰透明感应衣柜(东)"},
            {"cat": "toilet", "at": to_cm(16.08, 7.95), "w": 42, "d": 70, "h": 52, "facing": "-x", "color": [248, 248, 248], "name": "主卫旗舰智能加热马桶"},
            {"cat": "basin-cabinet", "at": to_cm(16.12, 6.95), "w": 115, "d": 48, "h": 85, "elev": 18, "facing": "-x", "color": [34, 34, 36], "name": "主卫悬空梳洗台与镜柜"},

            # === Second Bedroom ===
            {"cat": "bed-double", "at": to_cm(10.60, 3.30), "w": 158, "d": 205, "h": 55, "facing": "-x", "color": [120, 120, 124], "name": "次卧1.5m落地气压棉被储物床"},
            {"cat": "wardrobe", "at": to_cm(7.98, 3.45), "w": 220, "d": 56, "h": 270, "facing": "+x", "color": [244, 244, 242], "name": "次卧通顶衣柜"},

            # === Guest Bedroom ===
            {"cat": "bed-double", "at": to_cm(13.75, 11.25), "w": 160, "d": 206, "h": 55, "facing": "+y", "color": [88, 88, 92], "name": "客卧1.5m落地气压棉被储物床"},
            {"cat": "wardrobe", "at": to_cm(16.15, 10.75), "w": 220, "d": 58, "h": 270, "facing": "-x", "color": [244, 244, 242], "name": "客卧通顶衣柜"},
        ]
        for l in spec["lighting"]:
            place_items.append({"cat": "downlight", "at": to_cm(l["pos"][0], l["pos"][1]), "elev": 280, "name": l["name"]})

        print("Furniture/lights:", str(client.call("place", {"items": place_items}))[:240])

        audit_layout = client.call("layout", {})
        audit_ergo = client.call("ergonomics", {"occupants": 3, "stature": 168})
        audit_light = client.call("lighting", {})
        home_summary = client.call("home", {"detail": "summary"})

        with open(OUT_AUDIT, "w", encoding="utf-8") as f:
            json.dump(
                {"summary": home_summary, "layout": audit_layout, "ergonomics": audit_ergo, "lighting": audit_light},
                f,
                ensure_ascii=False,
                indent=2,
            )

        print("Save:", client.call("file", {"action": "save", "path": OUT_PROJECT}))
        print("Export plan PNG:", client.call("export", {"path": OUT_PLAN_PNG, "what": "plan", "w": 1920, "h": 1480}))
        print("=== LAYOUT AUDIT ===\n", audit_layout)
    finally:
        client.close()


if __name__ == "__main__":
    main()

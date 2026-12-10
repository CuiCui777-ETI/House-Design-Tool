#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
echo "============================================================"
echo "  新纪元 3D · 中文多模态 AI 家装与家具建模工作台 (MIT 开源)"
echo "============================================================"
if ! command -v node >/dev/null 2>&1; then
  echo "[错误] 未检测到 Node.js，请先安装 Node.js 18+: https://nodejs.org/"
  exit 1
fi
if [ ! -d "node_modules/three" ]; then
  echo "[首次启动] 正在自动安装依赖 (three)..."
  npm install --no-audit --no-fund
fi
URL="http://127.0.0.1:${PORT:-3888}"
echo "[启动中] 工作台地址: $URL"
(sleep 1.5 && (open "$URL" 2>/dev/null || xdg-open "$URL" 2>/dev/null || true)) &
node server.js

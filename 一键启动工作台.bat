@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo   新纪元 3D · 中文多模态 AI 家装与家具建模工作台 (MIT 开源)
echo ============================================================
where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未检测到 Node.js，请先安装 Node.js 18+：https://nodejs.org/
  pause
  exit /b 1
)
if not exist "node_modules\three" (
  echo [首次启动] 正在自动安装前端 3D 依赖 (three)...
  call npm install --no-audit --no-fund
)
echo [启动中] 即将打开工作台：http://127.0.0.1:3888
start "" "http://127.0.0.1:3888"
node server.js
pause

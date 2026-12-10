Set-Location $PSScriptRoot
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  新纪元 3D · 中文多模态 AI 家装与家具建模工作台 (MIT 开源)" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host "[错误] 未检测到 Node.js，请先安装 Node.js 18+: https://nodejs.org/" -ForegroundColor Red
  exit 1
}
if (-not (Test-Path "node_modules\three")) {
  Write-Host "[首次启动] 正在自动安装前端 3D 依赖 (three)..." -ForegroundColor Yellow
  npm install --no-audit --no-fund
}
$port = if ($env:PORT) { $env:PORT } else { "3888" }
Start-Process "http://127.0.0.1:$port"
node server.js

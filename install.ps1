# 安装 Antigravity 皮肤（改包路线）
# 用法：先完全退出 MiniMax Code，然后：
#   powershell -ExecutionPolicy Bypass -File .\install.ps1
$ErrorActionPreference = 'Stop'

$appRoot = 'D:\MiniMax Code'
$exe = Join-Path $appRoot 'MiniMax Code.exe'
$asar = Join-Path $appRoot 'resources\app.asar'
$patched = Join-Path $PSScriptRoot 'build\app.asar'
$backupDir = Join-Path $PSScriptRoot 'build\backup'
$expectedVersion = '3.1.24.242'

if (-not (Test-Path -LiteralPath $exe)) { throw "找不到 $exe" }
if (-not (Test-Path -LiteralPath $asar)) { throw "找不到 $asar" }
if (-not (Test-Path -LiteralPath $patched)) { throw "找不到补丁包 $patched" }

$running = Get-Process -Name 'MiniMax Code' -ErrorAction SilentlyContinue
if ($running) { throw "请先完全退出 MiniMax Code（当前还有 $($running.Count) 个进程）" }

$version = (Get-Item -LiteralPath $exe).VersionInfo.ProductVersion
if ($version -ne $expectedVersion) {
  throw "版本不匹配：当前 $version，补丁基于 $expectedVersion。请重新运行 tools\patch-asar.mjs 生成补丁。"
}

$statePath = Join-Path $env:APPDATA 'MiniMax\hot-update\state.json'
if (Test-Path -LiteralPath $statePath) {
  $state = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
  if ($state.active) {
    throw "检测到生效的热更新渲染层（$($state.active)），补丁会被绕过。请先在应用内切回内置版本。"
  }
}

New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$backup = Join-Path $backupDir ("app.asar." + $version + ".bak")
if (-not (Test-Path -LiteralPath $backup)) {
  Copy-Item -LiteralPath $asar -Destination $backup
  Write-Host "已备份原包 -> $backup"
} else {
  Write-Host "备份已存在，跳过 -> $backup"
}

Copy-Item -LiteralPath $patched -Destination $asar -Force

$src = (Get-FileHash -LiteralPath $patched -Algorithm SHA256).Hash
$dst = (Get-FileHash -LiteralPath $asar -Algorithm SHA256).Hash
if ($src -ne $dst) { throw "写入后校验失败：$asar 的哈希与补丁包不一致" }

Write-Host "安装完成：$asar"
Write-Host "现在可以启动 MiniMax Code。"
Write-Host "还原：powershell -ExecutionPolicy Bypass -File .\restore.ps1"

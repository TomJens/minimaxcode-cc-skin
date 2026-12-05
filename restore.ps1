# 还原 MiniMax Code 原始 app.asar
# 用法：先完全退出 MiniMax Code，然后：
#   powershell -ExecutionPolicy Bypass -File .\restore.ps1
$ErrorActionPreference = 'Stop'

$asar = 'D:\MiniMax Code\resources\app.asar'
$backupDir = Join-Path $PSScriptRoot 'build\backup'

if (-not (Test-Path -LiteralPath $asar)) { throw "找不到 $asar" }

$running = Get-Process -Name 'MiniMax Code' -ErrorAction SilentlyContinue
if ($running) { throw "请先完全退出 MiniMax Code（当前还有 $($running.Count) 个进程）" }

$backups = Get-ChildItem -LiteralPath $backupDir -Filter 'app.asar.*.bak' -File -ErrorAction SilentlyContinue |
  Sort-Object LastWriteTime -Descending
if (-not $backups) { throw "找不到备份（$backupDir）" }

$backup = $backups[0]
Copy-Item -LiteralPath $backup.FullName -Destination $asar -Force

$src = (Get-FileHash -LiteralPath $backup.FullName -Algorithm SHA256).Hash
$dst = (Get-FileHash -LiteralPath $asar -Algorithm SHA256).Hash
if ($src -ne $dst) { throw "还原后校验失败" }

Write-Host "已还原：$asar （来源 $($backup.Name)）"
Write-Host "现在可以启动 MiniMax Code。"

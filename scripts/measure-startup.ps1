# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

# Measures how long the real app takes to show its window. Run from the repo root after
#   npm run tauri build -- --no-bundle
# Usage: .\scripts\measure-startup.ps1 [-Runs 5] [-BudgetMs 3000]
param([int]$Runs = 5, [int]$BudgetMs = 3000, [string]$Exe = "src-tauri\target\release\pocketop.exe")

$exe = (Resolve-Path $Exe).Path
$env:POCKETOP_ROOT = Join-Path $env:TEMP "pocketop-perf-drive"
New-Item -ItemType Directory -Force $env:POCKETOP_ROOT | Out-Null
$times = @()
for ($i = 0; $i -lt $Runs; $i++) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $p = Start-Process $exe -PassThru
    while (-not $p.HasExited -and $p.MainWindowHandle -eq 0 -and $sw.ElapsedMilliseconds -lt 15000) {
        Start-Sleep -Milliseconds 20; $p.Refresh()
    }
    $times += $sw.ElapsedMilliseconds
    Stop-Process -Id $p.Id -Force
    Start-Sleep -Milliseconds 500
}
$median = ($times | Sort-Object)[[int][math]::Floor($times.Count / 2)]
Write-Host "window shown (ms): $($times -join ', ')  median=$median  budget=$BudgetMs"
Remove-Item -Recurse -Force $env:POCKETOP_ROOT -ErrorAction SilentlyContinue
if ($median -gt $BudgetMs) { Write-Error "Startup over budget"; exit 1 }

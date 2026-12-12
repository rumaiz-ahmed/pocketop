# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

# Builds the drive layout into a folder or a USB drive, ready to double-click.
# Usage: .\scripts\package-local.ps1 -Out E:\ [-Developer] [-WithApps]  (-WithApps downloads the pinned third-party apps)
param([Parameter(Mandatory)][string]$Out, [switch]$Developer, [switch]$SkipBuild, [switch]$WithApps)

$ErrorActionPreference = "Stop"
$repo = Resolve-Path "$PSScriptRoot\.."
if (-not $SkipBuild) { Push-Location $repo; npm run tauri build -- --no-bundle; Pop-Location }
$exe = Join-Path $repo "src-tauri\target\release\pocketop.exe"
if (-not (Test-Path $exe)) { throw "Build the app first (or drop -SkipBuild)." }

foreach ($d in "Shell", "Apps", "Data", "Licenses") { New-Item -ItemType Directory -Force (Join-Path $Out $d) | Out-Null }
Copy-Item $exe (Join-Path $Out "Shell\Pocketop.exe") -Force
Copy-Item (Join-Path $repo "LICENSE") (Join-Path $Out "Licenses\Pocketop-MPL-2.0.txt") -Force
Set-Content (Join-Path $Out "Start-Pocketop.bat") '@echo off', 'start "" "%~dp0Shell\Pocketop.exe"' -Encoding ascii
if ($Developer) { Set-Content (Join-Path $Out "Shell\edition.txt") "developer" -Encoding ascii }
if ($WithApps) { & (Join-Path $PSScriptRoot "fetch-apps.ps1") -Drive $Out }
Write-Host "Ready: double-click $Out\Start-Pocketop.bat"

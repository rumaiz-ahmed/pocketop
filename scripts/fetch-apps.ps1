# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

# Downloads the pinned third-party apps listed in packaging/apps.lock.json into <Drive>\Apps,
# verifying SHA-256 before extracting. Refuses entries with a missing hash or license.
# Usage: .\scripts\fetch-apps.ps1 -Drive D:\   (or the dev-drive folder)
param([Parameter(Mandatory)][string]$Drive, [string]$Lock = "$PSScriptRoot\..\packaging\apps.lock.json")

$ErrorActionPreference = "Stop"
$lock = Get-Content $Lock -Raw | ConvertFrom-Json
if (-not $lock.apps -or $lock.apps.Count -eq 0) { Write-Host "No apps pinned yet in $Lock. Nothing to fetch."; exit 0 }

foreach ($a in $lock.apps) {
    foreach ($f in "id", "version", "url", "sha256", "license", "licenseUrl") {
        if (-not $a.$f) { throw "App '$($a.id)' is missing '$f'. Refusing to fetch." }
    }
    $tmp = Join-Path $env:TEMP "pocketop-$($a.id)-$($a.version).zip"
    Write-Host "Downloading $($a.id) $($a.version) ..."
    Invoke-WebRequest -Uri $a.url -OutFile $tmp
    $hash = (Get-FileHash $tmp -Algorithm SHA256).Hash.ToLower()
    if ($hash -ne $a.sha256.ToLower()) { Remove-Item $tmp; throw "SHA-256 mismatch for $($a.id): expected $($a.sha256), got $hash" }
    $dest = Join-Path $Drive "Apps\$($a.id)"
    New-Item -ItemType Directory -Force $dest | Out-Null
    Expand-Archive $tmp -DestinationPath $dest -Force
    $manifest = Join-Path $PSScriptRoot "..\packaging\Apps\$($a.id)\pocketop-app.json"
    if (Test-Path $manifest) { Copy-Item $manifest $dest -Force }
    Invoke-WebRequest -Uri $a.licenseUrl -OutFile (Join-Path $Drive "Licenses\$($a.id)-LICENSE.txt")
    Remove-Item $tmp
}

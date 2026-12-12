# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

# Downloads the pinned third-party apps in packaging/apps.lock.json into <Drive>\Apps,
# verifying SHA-256 BEFORE extracting, and copies their license texts to <Drive>\Licenses.
# Refuses entries with a missing version, url, hash or license.
# Usage: .\scripts\fetch-apps.ps1 -Drive E:\
param([Parameter(Mandatory)][string]$Drive, [string]$Lock)

$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$pkg = (Resolve-Path (Join-Path $here "..\packaging")).Path
if (-not $Lock) { $Lock = Join-Path $pkg "apps.lock.json" }
$cfg = Get-Content $Lock -Raw | ConvertFrom-Json
if (-not $cfg.apps -or @($cfg.apps).Count -eq 0) { Write-Host "No apps pinned in $Lock."; exit 0 }
New-Item -ItemType Directory -Force (Join-Path $Drive "Licenses") | Out-Null

foreach ($a in $cfg.apps) {
    foreach ($f in "id", "version", "url", "sha256", "license", "licenseFiles") {
        if (-not $a.$f) { throw "App '$($a.id)' is missing '$f'. Refusing to fetch." }
    }
    $work = Join-Path $env:TEMP ("pocketop-fetch-" + [guid]::NewGuid())   # fresh, empty folder per download
    New-Item -ItemType Directory $work | Out-Null
    try {
        $zip = Join-Path $work "download.zip"
        Write-Host "Downloading $($a.id) $($a.version) ($([math]::Round($a.sizeBytes/1MB,1)) MB) ..."
        Invoke-WebRequest -Uri $a.url -OutFile $zip
        $hash = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
        if ($hash -ne $a.sha256.ToLower()) { throw "SHA-256 mismatch for $($a.id): expected $($a.sha256), got $hash" }
        $extract = Join-Path $work "x"
        Expand-Archive $zip -DestinationPath $extract
        $src = $extract
        if ($a.stripTopFolder) { $src = (Get-ChildItem $extract -Directory | Select-Object -First 1).FullName }
        $dest = Join-Path $Drive "Apps\$($a.id)"
        if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
        New-Item -ItemType Directory -Force $dest | Out-Null
        Copy-Item (Join-Path $src "*") $dest -Recurse -Force
        $manifest = Join-Path $pkg "Apps\$($a.id)\pocketop-app.json"
        if (Test-Path $manifest) { Copy-Item $manifest $dest -Force }
        $licDest = Join-Path $Drive "Licenses\$($a.id)"
        New-Item -ItemType Directory -Force $licDest | Out-Null
        foreach ($l in $a.licenseFiles) { Copy-Item (Join-Path $pkg "licenses\$l") $licDest -Force }
        if (-not $a.portableVerified) { Write-Warning "$($a.id): portable behaviour not yet verified (see docs/THIRD_PARTY.md)." }
    } finally { Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue }
}

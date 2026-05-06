# make-portable.ps1
# Creates a self-contained portable folder of Filemind. No installation needed.
# Run from rag-desktop/ after npm run tauri build has completed.

$ErrorActionPreference = "Stop"

$releaseDir = "$PSScriptRoot\src-tauri\target\release"
$outDir     = "$PSScriptRoot\Filemind-portable"

$appExe     = "$releaseDir\tauri-app.exe"
$backendExe = "$releaseDir\filemind-backend.exe"

if (-not (Test-Path $appExe)) {
    Write-Error "tauri-app.exe not found. Run: npm run tauri build"
    exit 1
}
if (-not (Test-Path $backendExe)) {
    Write-Error "filemind-backend.exe not found. Run: backend\build-backend.ps1 first."
    exit 1
}

if (Test-Path $outDir) {
    Remove-Item -Recurse -Force $outDir
}
New-Item -ItemType Directory -Path $outDir | Out-Null

Write-Host "Copying files..." -ForegroundColor Cyan
Copy-Item $appExe     "$outDir\Filemind.exe"
Copy-Item $backendExe "$outDir\filemind-backend.exe"

$icon = "$releaseDir\resources\icon.ico"
if (Test-Path $icon) {
    New-Item -ItemType Directory -Path "$outDir\resources" -Force | Out-Null
    Copy-Item $icon "$outDir\resources\icon.ico"
}

$sizeMB = [math]::Round(((Get-ChildItem $outDir -Recurse | Measure-Object -Property Length -Sum).Sum / 1MB), 1)

Write-Host ""
Write-Host "Portable folder ready:" -ForegroundColor Green
Write-Host "  $outDir  ($sizeMB MB)" -ForegroundColor White
Write-Host ""
Write-Host "Copy the Filemind-portable folder anywhere and run Filemind.exe." -ForegroundColor DarkGray
Write-Host "data and logs folders are created next to Filemind.exe on first run." -ForegroundColor DarkGray

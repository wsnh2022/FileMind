# build-backend.ps1
# Builds the Filemind Python backend into a standalone .exe using PyInstaller.
# Run this from rag-desktop/backend/ before running `npm run tauri build`.
#
# Usage:
#   cd rag-desktop/backend
#   .\build-backend.ps1

Set-StrictMode -Off
$ErrorActionPreference = "Stop"

$triple = "x86_64-pc-windows-msvc"
$name   = "filemind-backend"

Write-Host ""
Write-Host "=== Filemind Backend Builder ===" -ForegroundColor Cyan
Write-Host ""

# ── activate venv ──────────────────────────────────────────────────────────────
$venvPython = "$PSScriptRoot\venv\Scripts\python.exe"
if (-not (Test-Path $venvPython)) {
    Write-Error "venv not found at $PSScriptRoot\venv - run: python -m venv venv && venv\Scripts\pip install -r requirements.txt"
    exit 1
}
Write-Host "Python : $venvPython" -ForegroundColor DarkGray

# ── run PyInstaller ────────────────────────────────────────────────────────────
Write-Host "Building with PyInstaller (this takes 2-4 minutes)..." -ForegroundColor Yellow
& $venvPython -m PyInstaller "$PSScriptRoot\filemind-backend.spec" `
    --distpath "$PSScriptRoot\dist" `
    --workpath "$PSScriptRoot\build\pyinstaller" `
    --noconfirm

if ($LASTEXITCODE -ne 0) {
    Write-Error "PyInstaller failed - check output above for errors"
    exit 1
}

# ── rename with Tauri target-triple suffix ─────────────────────────────────────
# Tauri looks for: dist/filemind-backend-x86_64-pc-windows-msvc.exe
$src = "$PSScriptRoot\dist\$name.exe"
$dst = "$PSScriptRoot\dist\$name-$triple.exe"

if (-not (Test-Path $src)) {
    Write-Error "Expected output not found: $src"
    exit 1
}

Copy-Item -Force $src $dst
Write-Host ""
Write-Host "Done! Sidecar binary ready:" -ForegroundColor Green
Write-Host "  $dst" -ForegroundColor White
Write-Host ""
Write-Host "Next step: cd .. && npm run tauri build" -ForegroundColor Cyan
Write-Host ""

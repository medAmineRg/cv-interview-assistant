# CV Interview Assistant - Service Launcher
# Usage: .\scripts\start-services.ps1 <path-to-cv.pdf> [--force]

param(
    [Parameter(Position=0)]
    [string]$CvPath,
    [switch]$Force
)

if (-not $CvPath) {
    Write-Host "Usage: .\scripts\start-services.ps1 <chemin-vers-cv.pdf> [--force]" -ForegroundColor Red
    exit 1
}

Write-Host "`n=== Demarrage des services ===" -ForegroundColor Cyan

# Start ChromaDB server
Write-Host "Demarrage de ChromaDB..." -ForegroundColor Yellow
$chromaJob = Start-Job -ScriptBlock {
    Set-Location $using:PSScriptRoot\..
    & "$env:APPDATA\Python\Python312\Scripts\chroma.exe" run --path ./chroma-data --port 8000
}

# Start Whisper Flask service
Write-Host "Demarrage du service Whisper..." -ForegroundColor Yellow
$whisperJob = Start-Job -ScriptBlock {
    Set-Location $using:PSScriptRoot\..
    python whisper-service/server.py
}

# Wait for services to be ready
Write-Host "Attente du demarrage des services (10s)..." -ForegroundColor Yellow
Start-Sleep -Seconds 10

# Start main app
Write-Host "Lancement de l'assistant..." -ForegroundColor Green
$forceFlag = if ($Force) { "--force" } else { "" }
node src/index.js $CvPath $forceFlag

# Cleanup on exit
Write-Host "`nArret des services..." -ForegroundColor Yellow
Stop-Job $chromaJob, $whisperJob -ErrorAction SilentlyContinue
Remove-Job $chromaJob, $whisperJob -ErrorAction SilentlyContinue
Write-Host "Services arretes." -ForegroundColor Green

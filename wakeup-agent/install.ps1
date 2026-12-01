# Wakeup Companion Installation Script (Windows)
$ErrorActionPreference = "Stop"

$AgentDir = "$env:LOCALAPPDATA\WakeupCompanion"
if (!(Test-Path $AgentDir)) {
    New-Item -ItemType Directory -Force -Path $AgentDir | Out-Null
}

$CertsDir = "$AgentDir\certs"
if (!(Test-Path $CertsDir)) {
    New-Item -ItemType Directory -Force -Path $CertsDir | Out-Null
}

Write-Host "Downloading Wakeup Companion..." -ForegroundColor Cyan

$baseUrl = "https://raw.githubusercontent.com/CoderKavyaG/wakeup/main/wakeup-agent"
foreach ($file in @("index.js", "identity.js", "gateway-client.js", "autostart.js", "picker.ps1")) {
    Invoke-WebRequest -Uri "$baseUrl/$file" -OutFile "$AgentDir\$file" -UseBasicParsing
}
Invoke-WebRequest -Uri "$baseUrl/certs/local.key" -OutFile "$CertsDir\local.key" -UseBasicParsing
Invoke-WebRequest -Uri "$baseUrl/certs/local.crt" -OutFile "$CertsDir\local.crt" -UseBasicParsing

$packageJson = @{
    name = "wakeup-companion"
    version = "2.0.0"
    main = "index.js"
    dependencies = @{
        express = "^4.19.2"
        ws = "^8.17.0"
    }
} | ConvertTo-Json

Set-Content -Path "$AgentDir\package.json" -Value $packageJson

Write-Host "Installing dependencies..." -ForegroundColor Cyan
Push-Location $AgentDir
npm install --omit=dev --no-audit --no-fund
Pop-Location

Write-Host "Starting Wakeup Companion and opening pairing..." -ForegroundColor Green
node "$AgentDir\index.js" --pair --install-autostart

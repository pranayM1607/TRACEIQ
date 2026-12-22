<#
.SYNOPSIS
Starts the Unified TRACEIQ application (Frontend :5173 + Objective 2 Backend :8001)
using an isolated %TEMP%\traceiq-live-runtime workspace so the Desktop repository
stays free of node_modules and Python virtual environments (~28-30 MiB).
#>
param(
    [switch]$Stop,
    [switch]$RefreshDependencies,
    [switch]$PrepareOnly
)

$ErrorActionPreference = 'Stop'

$desktopRoot = Split-Path -Parent $PSScriptRoot
$runtimeRoot = Join-Path $env:TEMP 'traceiq-live-runtime'
$snapshotFreeze = 'C:\Users\prana\TRACEIQ-dependency-snapshots-20261220\objective2-backend-pip-freeze.txt'

function Stop-UnifiedTraceIq {
    foreach ($port in 5173, 8001) {
        Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
            Select-Object -ExpandProperty OwningProcess -Unique |
            ForEach-Object {
                Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue
            }
    }
    Write-Output "Stopped any running Unified TRACEIQ listeners on ports 5173 and 8001."
}

if ($Stop) {
    Stop-UnifiedTraceIq
    exit 0
}

# Stop any prior listeners on 5173/8001 before starting cleanly
Stop-UnifiedTraceIq

# Prefer Python 3.13 (matches pinned snapshot wheels), then fallback to PATH
$basePython = $null
if (Test-Path 'C:\Users\prana\AppData\Local\Programs\Python\Python313\python.exe') {
    $basePython = 'C:\Users\prana\AppData\Local\Programs\Python\Python313\python.exe'
}
if (-not $basePython) {
    try {
        $py313 = (& py -3.13 -c "import sys; print(sys.executable)" 2>$null | Select-Object -First 1).Trim()
        if ($py313 -and (Test-Path $py313)) { $basePython = $py313 }
    } catch {}
}
if (-not $basePython) {
    $basePython = (Get-Command python -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Source)
}
if (-not $basePython) {
    throw "Python interpreter not found on PATH."
}

# Sync source files into isolated %TEMP%\traceiq-live-runtime without disturbing installed %TEMP% deps
if (-not (Test-Path -LiteralPath $runtimeRoot)) {
    New-Item -ItemType Directory -Path $runtimeRoot | Out-Null
}
robocopy $desktopRoot $runtimeRoot /E /XD node_modules .venv venv dist __pycache__ .pytest_cache /NFL /NDL /NJH /NJS /NC /NS /NP | Out-Null
if ($LASTEXITCODE -ge 8) {
    throw "Failed to sync TRACEIQ source into $runtimeRoot (robocopy exit=$LASTEXITCODE)."
}

# Restore root node_modules inside %TEMP% runtime if missing, incomplete, lockfile-stale, or refresh requested
$rtNodeModules = Join-Path $runtimeRoot 'node_modules'
$nodeStampFile = Join-Path $runtimeRoot '.traceiq-node-deps.stamp'
$pkgJsonHash = (Get-FileHash -LiteralPath (Join-Path $runtimeRoot 'package.json') -Algorithm SHA256).Hash
$pkgLockHash = (Get-FileHash -LiteralPath (Join-Path $runtimeRoot 'package-lock.json') -Algorithm SHA256).Hash
$expectedNodeStamp = "$pkgJsonHash|$pkgLockHash"
$requiredNodePkgs = @('jspdf', 'jspdf-autotable', 'docx', 'jszip', '@xyflow\react')
$missingRequiredPkg = $requiredNodePkgs | Where-Object { -not (Test-Path -LiteralPath (Join-Path $rtNodeModules $_)) } | Select-Object -First 1
$currentNodeStamp = if (Test-Path -LiteralPath $nodeStampFile) { (Get-Content -LiteralPath $nodeStampFile -Raw).Trim() } else { '' }

if ($RefreshDependencies -or -not (Test-Path -LiteralPath $rtNodeModules) -or $missingRequiredPkg -or ($currentNodeStamp -ne $expectedNodeStamp)) {
    Write-Output "Installing root Node dependencies in $runtimeRoot (missing=$missingRequiredPkg)..."
    npm --prefix $runtimeRoot ci --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw "npm ci failed in $runtimeRoot" }
    Set-Content -LiteralPath $nodeStampFile -Value $expectedNodeStamp -Encoding UTF8
}

# Restore Objective 2 backend .venv inside %TEMP% runtime if missing, stale, or refresh requested
$rtVenv = Join-Path $runtimeRoot 'objective2\backend\.venv'
$rtPy = Join-Path $rtVenv 'Scripts\python.exe'
$reqFile = if (Test-Path -LiteralPath $snapshotFreeze) { $snapshotFreeze } else { Join-Path $runtimeRoot 'objective2\backend\requirements.txt' }
$pyStampFile = Join-Path $runtimeRoot '.traceiq-py-deps.stamp'
$expectedPyStamp = (Get-FileHash -LiteralPath $reqFile -Algorithm SHA256).Hash
$currentPyStamp = if (Test-Path -LiteralPath $pyStampFile) { (Get-Content -LiteralPath $pyStampFile -Raw).Trim() } else { '' }

$pyHealthy = $false
if (Test-Path -LiteralPath $rtPy) {
    & cmd.exe /c "`"$rtPy`" -c `"import fastapi, pydantic_core, pytest`" >nul 2>nul"
    if ($LASTEXITCODE -eq 0) { $pyHealthy = $true }
}

if ($RefreshDependencies -or -not $pyHealthy -or ($currentPyStamp -ne $expectedPyStamp)) {
    Write-Output "Creating Objective 2 Python virtual environment in $rtVenv using $basePython..."
    if (Test-Path -LiteralPath $rtVenv) {
        Remove-Item -LiteralPath $rtVenv -Recurse -Force -ErrorAction SilentlyContinue
    }
    & $basePython -m venv $rtVenv
    if ($LASTEXITCODE -ne 0) { throw "python -m venv failed using $basePython" }
    & $rtPy -m pip install -q -r $reqFile
    if ($LASTEXITCODE -ne 0) { throw "pip install failed using $reqFile" }
    Set-Content -LiteralPath $pyStampFile -Value $expectedPyStamp -Encoding UTF8
}

if ($PrepareOnly) {
    Write-Output "Unified TRACEIQ runtime prepared in $runtimeRoot."
    exit 0
}

Write-Output "Starting Objective 2 FastAPI Backend on http://127.0.0.1:8001 ..."
$backendProc = Start-Process -FilePath $rtPy `
    -ArgumentList '-m', 'uvicorn', 'app.main:app', '--app-dir', 'objective2/backend', '--host', '127.0.0.1', '--port', '8001' `
    -WorkingDirectory $runtimeRoot `
    -PassThru

$deadline = (Get-Date).AddSeconds(25)
$backendReady = $false
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 350
    try {
        $resp = Invoke-WebRequest -Uri 'http://127.0.0.1:8001/api/v1/health' -UseBasicParsing -TimeoutSec 2
        if ($resp.StatusCode -eq 200) { $backendReady = $true; break }
    } catch {}
}
if (-not $backendReady) {
    Stop-Process -Id $backendProc.Id -Force -ErrorAction SilentlyContinue
    throw "Objective 2 Backend failed to become healthy on 127.0.0.1:8001"
}

Write-Output "Starting Unified TRACEIQ Frontend on http://127.0.0.1:5173 ..."
$frontendProc = Start-Process -FilePath 'cmd.exe' `
    -ArgumentList '/c', 'npm run dev -- --host 127.0.0.1 --port 5173' `
    -WorkingDirectory $runtimeRoot `
    -PassThru

$deadline = (Get-Date).AddSeconds(25)
$frontendReady = $false
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 350
    try {
        $resp = Invoke-WebRequest -Uri 'http://127.0.0.1:5173' -UseBasicParsing -TimeoutSec 2
        if ($resp.StatusCode -eq 200) { $frontendReady = $true; break }
    } catch {}
}
if (-not $frontendReady) {
    Stop-UnifiedTraceIq
    throw "Unified Frontend failed to respond on 127.0.0.1:5173"
}

Write-Output "Unified TRACEIQ is running:"
Write-Output "  Frontend : http://127.0.0.1:5173 (PID $($frontendProc.Id))"
Write-Output "  Backend  : http://127.0.0.1:8001 (PID $($backendProc.Id))"
Write-Output "  Runtime  : $runtimeRoot"

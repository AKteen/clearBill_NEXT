$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Backend = Join-Path $Root "backend"
$Frontend = Join-Path $Root "frontend"
$Python = "C:\Users\vipad\AppData\Local\Programs\Python\Python313\python.exe"

if (-not (Test-Path $Python)) {
    $PythonCmd = Get-Command python -ErrorAction SilentlyContinue
    if (-not $PythonCmd) {
        throw "Python 3.13 was not found. Install it or edit the `$Python path in start.ps1."
    }
    $Python = $PythonCmd.Source
}

function Test-Port([int]$Port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $connect = $client.BeginConnect("127.0.0.1", $Port, $null, $null)
        if (-not $connect.AsyncWaitHandle.WaitOne(1000, $false)) {
            return $false
        }
        $client.EndConnect($connect)
        return $true
    } catch {
        return $false
    } finally {
        $client.Dispose()
    }
}

function Test-Celery {
    $workers = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -and $_.CommandLine -like "*celery*app.workers.celery_app*worker*" }
    return [bool]$workers
}

function Start-RedisIfNeeded {
    # WSL shuts down when nothing is attached to it, and Redis goes with it.
    # This hidden process stays attached so Redis keeps running.
    $keepAlive = Get-CimInstance Win32_Process -Filter "Name = 'wsl.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -like "*clearbill-redis*" }
    if ((Test-Port 6379) -and $keepAlive) {
        Write-Host "Redis is already running on port 6379."
        return
    }

    Write-Host "Starting Redis in WSL Ubuntu..."
    if (-not $keepAlive) {
        $redis = "redis-cli ping >/dev/null 2>&1 || redis-server --daemonize yes; exec -a clearbill-redis sleep infinity"
        Start-Process -FilePath "wsl.exe" -ArgumentList "-d Ubuntu -- bash -lc `"$redis`"" -WindowStyle Hidden | Out-Null
    } else {
        wsl -d Ubuntu -- bash -lc "redis-cli ping >/dev/null 2>&1 || redis-server --daemonize yes"
    }
    if (-not (Wait-Port 6379 20)) {
        throw "Redis is not reachable on port 6379. Start Redis, then run .\start.ps1 again."
    }
    Write-Host "Redis started."
}

function Start-Window([string]$Title, [string]$WorkingDirectory, [string]$Command) {
    $cmd = "title $Title && cd /d `"$WorkingDirectory`" && $Command"
    Start-Process -FilePath "cmd.exe" -ArgumentList @("/k", $cmd) -WorkingDirectory $WorkingDirectory | Out-Null
}

function Wait-Port([int]$Port, [int]$Seconds) {
    for ($i = 0; $i -lt $Seconds; $i++) {
        if (Test-Port $Port) { return $true }
        Start-Sleep -Seconds 1
    }
    return $false
}

Start-RedisIfNeeded

if (Test-Port 8000) {
    Write-Host "API is already running on http://127.0.0.1:8000"
} else {
    Start-Window "ClearBill API" $Backend "`"$Python`" -m uvicorn app.main:app --reload"
    Write-Host "Started API window."
}

if (Test-Celery) {
    Write-Host "Celery worker is already running."
} else {
    Start-Window "ClearBill Celery" $Backend "`"$Python`" -m celery -A app.workers.celery_app worker --loglevel=info --pool=solo"
    Write-Host "Started Celery window."
}

if (Test-Port 3000) {
    Write-Host "Frontend is already running on http://localhost:3000"
} else {
    Start-Window "ClearBill Frontend" $Frontend "npm run dev"
    Write-Host "Started frontend window."
}

Write-Host "Waiting for services..."
$apiReady = Wait-Port 8000 40
$feReady = Wait-Port 3000 40
$celeryReady = $false
for ($i = 0; $i -lt 40; $i++) {
    if (Test-Celery) { $celeryReady = $true; break }
    Start-Sleep -Seconds 1
}

Write-Host ""
if ($apiReady) { Write-Host "API:      http://127.0.0.1:8000" } else { Write-Host "API did not start. Check the ClearBill API window." }
if ($celeryReady) { Write-Host "Celery:   ready" } else { Write-Host "Celery did not start. Check the ClearBill Celery window." }
if ($feReady) { Write-Host "Frontend: http://localhost:3000" } else { Write-Host "Frontend did not start. Check the ClearBill Frontend window." }

if (-not ($apiReady -and $celeryReady -and $feReady)) {
    exit 1
}

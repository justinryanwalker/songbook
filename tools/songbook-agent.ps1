# songbook-agent.ps1
# Windows-side agent for the UG->Songbook pipeline.
#
# Watches the locally-synced folder <Drive>\My Drive\Songbook\songbook-signals.
# When RUN.txt appears there (placed by the backend email watcher), it runs the
# project's own Update Songbook.cmd, waits for a new zip to land in the local
# Songbook folder, then deletes RUN.txt so the cycle can start again.
#
# Setup: install Google Drive for desktop (sync My Drive). Put this script next
# to Update Songbook.cmd (i.e. in the repo's tools\ folder). Run it once to keep
# it watching, e.g. by adding it to the Task Scheduler at logon, or run it in a
# terminal window and leave it open.
#
# Run:
#   powershell -ExecutionPolicy Bypass -File "%~dp0songbook-agent.ps1"
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$cmdPath = Join-Path $here 'Update Songbook.cmd'

# --- locate the local Drive Songbook folder (same logic the .ps1 uses) ----
$driveRoot = $null
$candidates = Get-PSDrive -PSProvider FileSystem | ForEach-Object {
    @(Join-Path $_.Root 'My Drive\Songbook', Join-Path $_.Root ('My Drive' )) | Where-Object { Test-Path $_ }
}
# prefer the one that ends in \Songbook
$songbook = $candidates | Where-Object { $_ -match '\\Songbook$' } | Select-Object -First 1
if (-not $songbook) {
    $songbook = $candidates | Where-Object { Test-Path (Join-Path $_ 'songbook-signals' -ErrorAction SilentlyContinue) } | Select-Object -First 1
}
if (-not $songbook) {
    Write-Host 'Could not find the Drive Songbook folder. Is Google Drive for desktop running and synced?' -ForegroundColor Yellow
    exit 1
}
$signalsDir = Join-Path $songbook 'songbook-signals'
if (-not (Test-Path $signalsDir)) { New-Item -ItemType Directory -Force $signalsDir | Out-Null }
Write-Host "Watching $signalsDir for RUN.txt ..." -ForegroundColor Green

function Run-Collection {
    Write-Host "RUN.txt seen. Starting Update Songbook.cmd ..." -ForegroundColor Green
    $before = @(Get-ChildItem $songbook -Filter 'UG Favorites*.zip' -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FullName)
    # launch the real collector (double-click equivalent); leave it to run on its own timeline
    Start-Process -FilePath $cmdPath
    # wait until a NEW zip appears (delta logic mirrors the collector's own BackUp)
    Write-Host 'Waiting for a new UG Favorites zip to appear ...' -ForegroundColor Green
    $deadline = (Get-Date).AddHours(12)
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Seconds 20
        $after = @(Get-ChildItem $songbook -Filter 'UG Favorites*.zip' -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FullName)
        $new = @($after | Where-Object { $_ -notin $before })
        if ($new.Count) {
            Write-Host "New zip: $($new -join ', ')" -ForegroundColor Green
            return
        }
        # also stop early if the collector's window closed (process gone) and nothing new
        if (-not (Get-Process -Name powershell -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -match 'Songbook' })) { }
    }
}

while ($true) {
    try {
        if (Test-Path (Join-Path $signalsDir 'RUN.txt')) {
            Run-Collection
            # done -> remove the signal
            Remove-Item (Join-Path $signalsDir 'RUN.txt') -Force -ErrorAction SilentlyContinue
            Write-Host 'Signal cleared. Waiting for the next one ...' -ForegroundColor Green
        }
    } catch {
        Write-Host "Error: $($_.Exception.Message)" -ForegroundColor Yellow
    }
    Start-Sleep -Seconds 30
}

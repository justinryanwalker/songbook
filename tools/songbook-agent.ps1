# songbook-agent.ps1
# Windows-side agent for the UG -> Songbook pipeline.
#
# Watches the locally-synced folder <Drive>\My Drive\Songbook\songbook-signals.
# When RUN.txt appears there (placed by the backend email watcher), it runs the
# project's own Update Songbook.cmd, waits for a new zip to land in the local
# Songbook folder, then deletes RUN.txt so the cycle can start again.
#
# Designed to run continuously on the always-on box. Install it to start at
# logon (see install-songbook-agent.cmd). It logs to tools\songbook-agent.log
# so you can check what it did.
#
# Run once in a terminal:
#   powershell -ExecutionPolicy Bypass -File "%~dp0songbook-agent.ps1"

param(
    [int]$PollSeconds = 30,
    [int]$WaitHours = 12,          # max time to wait for a new zip before giving up
    [string]$LogFile = ""
)

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$cmdPath = Join-Path $here 'Update Songbook.cmd'
if (-not $LogFile) { $LogFile = Join-Path $here 'songbook-agent.log' }

function Write-Log($msg) {
    $line = "{0}  {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg
    Write-Host $line
    try { Add-Content -Path $LogFile -Value $line -Encoding UTF8 } catch {}
}

# --- locate the local Drive Songbook folder (matches update-songbook.ps1) ----
function Find-SongbookFolder {
    $songbook = $null
    # direct: <drive>:\My Drive\Songbook
    Get-PSDrive -PSProvider FileSystem | ForEach-Object {
        $p = Join-Path $_.Root 'My Drive\Songbook'
        if (Test-Path $p -ErrorAction SilentlyContinue) { $songbook = $p }
    }
    # fallback: a folder that already contains songbook-signals
    if (-not $songbook) {
        Get-PSDrive -PSProvider FileSystem | ForEach-Object {
            $root = $_.Root
            Get-ChildItem -Path $root -Directory -Filter 'Songbook' -ErrorAction SilentlyContinue |
                Where-Object { Test-Path (Join-Path $_.FullName 'songbook-signals') } |
                ForEach-Object { $songbook = $_.FullName }
        }
    }
    return $songbook
}

$songbook = Find-SongbookFolder
if (-not $songbook) {
    Write-Log 'Could not find the Drive Songbook folder. Is Google Drive for desktop installed, signed in, and synced?'
    exit 1
}
$signalsDir = Join-Path $songbook 'songbook-signals'
if (-not (Test-Path $signalsDir)) { New-Item -ItemType Directory -Force $signalsDir | Out-Null }
Write-Log "Songbook folder: $songbook"
Write-Log "Watching $signalsDir for RUN.txt ..."

function Run-Collection {
    Write-Log 'RUN.txt seen. Starting Update Songbook.cmd ...'
    # snapshot zips that exist before we trigger, so we only call it a success if a NEW one appears
    $before = @(Get-ChildItem $songbook -Filter 'UG Favorites*.zip' -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty FullName)

    Start-Process -FilePath $cmdPath

    Write-Log "Waiting up to $WaitHours h for a new UG Favorites zip ..."
    $deadline = (Get-Date).AddHours($WaitHours)
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Seconds $PollSeconds
        $after = @(Get-ChildItem $songbook -Filter 'UG Favorites*.zip' -ErrorAction SilentlyContinue |
            Select-Object -ExpandProperty FullName)
        $new = @($after | Where-Object { $_ -notin $before })
        if ($new.Count) {
            Write-Log "New zip appeared: $($new -join ', ')"
            return $true
        }
    }
    Write-Log "Timed out after $WaitHours h with no new zip (may mean 'no new favorites', or a problem)."
    return $false
}

# daemon loop
while ($true) {
    try {
        $runFile = Join-Path $signalsDir 'RUN.txt'
        if (Test-Path $runFile) {
            $ok = Run-Collection
            # always clear the signal so the next email can trigger a fresh cycle
            Remove-Item $runFile -Force -ErrorAction SilentlyContinue
            Write-Log 'Signal cleared. Waiting for the next one ...'
        }
    } catch {
        Write-Log "Error: $($_.Exception.Message)"
    }
    Start-Sleep -Seconds $PollSeconds
}

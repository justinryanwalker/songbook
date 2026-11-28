# Publish app changes: send edits in this folder to GitHub, so Songbook updates on Sabrina's iPad.
#
# Double-click "Publish App.cmd" (next to this file) to run it.
#   1. Gets any newer changes from GitHub first.
#   2. If an app file changed (index.html, the tag files, icons...), raises VERSION in sw.js
#      by one, so iPads pick up the new copy.
#   3. Commits everything with a short note you type, and pushes to GitHub.
#   4. Waits until the live site serves the new version.
# The iPad updates the next time Songbook is opened online and then closed and reopened.

param([string]$Note)   # optional: the change note, so it can run without asking
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $repo
function Say($msg, $color = 'Gray') { Write-Host $msg -ForegroundColor $color }
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Say 'Git is not installed. Install it from git-scm.com and run this again.' 'Red'; exit 1 }

git pull --ff-only
if ($LASTEXITCODE -ne 0) { Say 'Could not get the latest copy from GitHub. Ask for help before going on.' 'Red'; exit 1 }

$changed = @(git status --porcelain | ForEach-Object { $_.Substring(3).Trim('"') })
if (-not $changed.Count) { Say 'Nothing has changed, so there is nothing to publish.' 'Green'; exit 0 }
Say 'Changed:'; $changed | ForEach-Object { Say "  $_" }

# App files are the ones the iPad downloads: everything at the top level except the docs.
$appChanged = $changed | Where-Object { $_ -notmatch '^(tools|collector)/' -and $_ -notmatch '\.md$' -and $_ -ne '.gitignore' }
$swPath = Join-Path $repo 'sw.js'
$sw = [IO.File]::ReadAllText($swPath)
$m = [regex]::Match($sw, "songbook-v(\d+)")
$version = $m.Value
if ($appChanged -and $changed -notcontains 'sw.js') {
  $version = 'songbook-v' + ([int]$m.Groups[1].Value + 1)
  [IO.File]::WriteAllText($swPath, $sw.Replace($m.Value, $version))
  Say "App changed, so the version goes up to $version." 'Green'
}

$note = if ($Note) { $Note } else { Read-Host 'In a few words, what changed?' }
if (-not $note) { $note = 'Update Songbook' }
git add -A
git commit -q -m "$note ($version)"
git push -q
if ($LASTEXITCODE -ne 0) { Say 'Push failed. If a GitHub sign-in window opened, finish it and run this again.' 'Red'; exit 1 }
Say 'Pushed to GitHub.' 'Green'

if ($appChanged) {
  $remote = git remote get-url origin
  $user = ([regex]::Match($remote, 'github\.com[:/]([^/]+)/')).Groups[1].Value
  $site = "https://$user.github.io/songbook/"
  Say "Waiting for $site to update (usually 1-2 minutes)..."
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 15
    try { $live = (Invoke-WebRequest "$($site)sw.js?x=$(Get-Random)" -UseBasicParsing -TimeoutSec 10).Content } catch { $live = '' }
    if ($live -match [regex]::Escape("'$version'")) { Say "Live as $version. On the iPad: open Songbook online, then close it fully and reopen it." 'Green'; exit 0 }
  }
  Say 'GitHub has the changes, but the site has not updated yet. Check again in a few minutes.' 'Yellow'
}

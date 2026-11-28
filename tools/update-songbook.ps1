# Update Songbook: fetch Sabrina's new Ultimate Guitar favorites into a zip in Google Drive.
#
# Double-click "Update Songbook.cmd" (next to this file) to run it.
#   1. Opens a Chrome window just for Songbook (its own profile, so it stays signed in to UG
#      and remembers which songs it has already fetched).
#   2. Opens her Favorites page and runs collector\ug-favorites-collector.js there by itself.
#   3. The collector fetches only new favorites, slowly (about one a minute), looks up each
#      song's release year, and saves "UG Favorites <date>.zip" straight into the Drive folder.
#   4. Sabrina imports that zip in Songbook on her iPad.
#
# Songs already in Songbook are read from every .cho / .zip in the Drive folder, so a new
# computer doesn't fetch them again. Keep at least one full zip or Songbook backup there.

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$repo = Split-Path -Parent $here
$collectorPath = Join-Path $repo 'collector\ug-favorites-collector.js'
$configPath = Join-Path $here 'config.json'
$profileDir = Join-Path $env:LOCALAPPDATA 'SongbookChrome'
$port = 9333
$favUrl = 'https://www.ultimate-guitar.com/user/mytabs'

function Say($msg, $color = 'Gray') { Write-Host $msg -ForegroundColor $color }

# ---------- settings: which Google Drive folder gets the zips ----------
$config = @{}
if (Test-Path $configPath) { $config = Get-Content $configPath -Raw | ConvertFrom-Json }
$drive = $config.driveFolder
if (-not $drive -or -not (Test-Path $drive)) {
  $guess = Get-PSDrive -PSProvider FileSystem | ForEach-Object { Join-Path $_.Root 'My Drive\Songbook' } | Where-Object { Test-Path $_ } | Select-Object -First 1
  if ($guess) { $drive = $guess }
  else {
    Say 'Which Google Drive folder should the zips go in? (for example  G:\My Drive\Songbook)' 'Yellow'
    $drive = (Read-Host 'Folder').Trim('"', ' ')
    if (-not (Test-Path $drive)) { New-Item -ItemType Directory -Force $drive | Out-Null }
  }
  @{ driveFolder = $drive } | ConvertTo-Json | Set-Content $configPath -Encoding UTF8
}
Say "Zips will be saved in: $drive"

# ---------- songs already in Songbook (tab ids from zips and .cho files in the Drive folder) ----------
Add-Type -AssemblyName System.IO.Compression.FileSystem
$known = New-Object 'System.Collections.Generic.HashSet[string]'
$idRe = [regex]'\{x_ug_id:\s*(\d+)'
foreach ($f in Get-ChildItem $drive -Recurse -File -Include *.zip, *.cho -ErrorAction SilentlyContinue) {
  try {
    if ($f.Extension -eq '.cho') { foreach ($m in $idRe.Matches([IO.File]::ReadAllText($f.FullName))) { [void]$known.Add($m.Groups[1].Value) } }
    else {
      $z = [IO.Compression.ZipFile]::OpenRead($f.FullName)
      foreach ($e in $z.Entries) {
        if ($e.Name -notlike '*.cho') { continue }
        $r = New-Object IO.StreamReader($e.Open()); $t = $r.ReadToEnd(); $r.Close()
        foreach ($m in $idRe.Matches($t)) { [void]$known.Add($m.Groups[1].Value) }
      }
      $z.Dispose()
    }
  } catch { Say "  (skipped $($f.Name): $($_.Exception.Message))" 'DarkGray' }
}
Say "Songs already in Songbook (from the Drive folder): $($known.Count)"

# ---------- Chrome, with its own Songbook profile and remote control turned on ----------
$chrome = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $chrome) { Say 'Google Chrome is not installed. Install it from google.com/chrome and run this again.' 'Red'; exit 1 }

function Get-Targets { try { Invoke-RestMethod "http://127.0.0.1:$port/json" -TimeoutSec 3 } catch { $null } }
if (-not (Get-Targets)) {
  Start-Process $chrome -ArgumentList @("--remote-debugging-port=$port", "--user-data-dir=`"$profileDir`"", '--no-first-run', '--no-default-browser-check', $favUrl)
  for ($i = 0; $i -lt 30 -and -not (Get-Targets); $i++) { Start-Sleep -Seconds 1 }
}
$page = @(Get-Targets) | ForEach-Object { $_ } | Where-Object { $_.type -eq 'page' } | Select-Object -First 1
if (-not $page) { Say 'Could not connect to the Songbook Chrome window. Close it and run this again.' 'Red'; exit 1 }

$ws = New-Object System.Net.WebSockets.ClientWebSocket
$ws.ConnectAsync([Uri]$page.webSocketDebuggerUrl, [Threading.CancellationToken]::None).Wait()
$script:id = 0
function Send-Raw($obj) {
  $bytes = [Text.Encoding]::UTF8.GetBytes(($obj | ConvertTo-Json -Depth 10 -Compress))
  $ws.SendAsync([ArraySegment[byte]]::new($bytes), 'Text', $true, [Threading.CancellationToken]::None).Wait()
}
function Send-Cdp($method, $params) {
  $script:id++; $myId = $script:id
  Send-Raw @{ id = $myId; method = $method; params = $params }
  while ($true) {
    $sb = New-Object Text.StringBuilder
    do {
      $buf = New-Object byte[] 1048576
      $r = $ws.ReceiveAsync([ArraySegment[byte]]::new($buf), [Threading.CancellationToken]::None).Result
      [void]$sb.Append([Text.Encoding]::UTF8.GetString($buf, 0, $r.Count))
    } while (-not $r.EndOfMessage)
    $o = $sb.ToString() | ConvertFrom-Json
    if ($o.method -eq 'Page.javascriptDialogOpening') {
      Say ('  Page says: ' + ($o.params.message -replace "`n", ' ')) 'DarkGray'
      $script:id++; Send-Raw @{ id = $script:id; method = 'Page.handleJavaScriptDialog'; params = @{ accept = $true } }
    }
    if ($o.id -eq $myId) { return $o }
  }
}
function Eval($expr) {
  $res = Send-Cdp 'Runtime.evaluate' @{ expression = $expr; returnByValue = $true }
  if ($res.result.exceptionDetails) { return $null }
  return $res.result.result.value
}
Send-Cdp 'Page.enable' @{} | Out-Null
Send-Cdp 'Browser.setDownloadBehavior' @{ behavior = 'allow'; downloadPath = $drive } | Out-Null

# ---------- 1. her Favorites page, signed in ----------
Send-Cdp 'Page.navigate' @{ url = $favUrl } | Out-Null
$favCheck = "!!(window.UGAPP && UGAPP.store && UGAPP.store.page && UGAPP.store.page.data && UGAPP.store.page.data.list && (UGAPP.store.page.data.list.list || []).length)"
Start-Sleep -Seconds 6
while (-not (Eval $favCheck)) {
  Say ''
  Say "The Favorites list isn't showing in the Songbook Chrome window." 'Yellow'
  Say "In that window, sign in to Sabrina's Ultimate Guitar account (and finish any 'are you human' check)," 'Yellow'
  Say "then open $favUrl so her favorites show." 'Yellow'
  Read-Host 'Press Enter here when her favorites are showing'
  Start-Sleep -Seconds 2
}
$count = Eval "UGAPP.store.page.data.list.list.length"
Say "Signed in. $count favorites on her list." 'Green'

$collector = [IO.File]::ReadAllText($collectorPath, [Text.Encoding]::UTF8)
$knownJs = '[' + (($known | ForEach-Object { '"' + $_ + '"' }) -join ',') + ']'
$inject = "globalThis.__UGSB_AUTO__ = true; globalThis.__UGSB_KNOWN__ = $knownJs;`n" + $collector + "`n'started'"
$started = Get-Date
[void](Eval $inject)

# ---------- 2. the collector moves to the first song page; start it there ----------
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Seconds 2
  if ((Eval 'location.hostname + "|" + document.readyState') -eq 'tabs.ultimate-guitar.com|complete') { break }
}
if ((Eval 'location.hostname') -ne 'tabs.ultimate-guitar.com') { Say 'The first song page did not open. Run this again.' 'Red'; exit 1 }
Start-Sleep -Seconds 2
[void](Eval $inject)
Say 'Collector running. Leave the Chrome window open; you can minimize this one.' 'Green'
Say 'New songs take about a minute each. A zip lands in the Drive folder when the new songs are in.'

# ---------- 3. wait for it to finish ----------
$last = ''; $quiet = 0
while ($true) {
  Start-Sleep -Seconds 20
  $s = Eval 'JSON.stringify({ host: location.hostname, done: globalThis.__UGSB_DONE__ || null, p: globalThis.__UGSB_PROGRESS__ || "" })'
  if (-not $s) { $quiet++ } else {
    $st = $s | ConvertFrom-Json
    if ($st.done) { break }
    if ($st.p -and $st.p -ne $last) { Say ("  {0:t}  {1}" -f (Get-Date), $st.p); $last = $st.p; $quiet = 0 } else { $quiet++ }
    if ($st.host -ne 'tabs.ultimate-guitar.com') { $quiet += 5 }
  }
  if ($quiet -ge 90) {   # about 30 minutes with no progress
    Say 'No progress for 30 minutes. If the Chrome window shows a security check, finish it, then run Update Songbook again. Songs already fetched are kept.' 'Yellow'
    break
  }
}

$done = (Eval 'JSON.stringify(globalThis.__UGSB_DONE__ || null)') | ConvertFrom-Json
Start-Sleep -Seconds 3
$zips = Get-ChildItem $drive -Filter 'UG Favorites*.zip' | Where-Object { $_.LastWriteTime -ge $started }
Say ''
if ($done -and $done.nothingNew) { Say 'No new favorites since last time. Nothing to send.' 'Green' }
elseif ($done) {
  Say ("Done: {0} new songs, {1} keys read." -f $done.songs, $done.transposes) 'Green'
  if ($done.problems.Count) { Say ("Skipped {0}: {1}" -f $done.problems.Count, ($done.problems -join '; ')) 'Yellow' }
}
if ($zips) {
  Say 'Saved to Google Drive:' 'Green'
  $zips | ForEach-Object { Say "  $($_.Name)" 'Green' }
  Say 'Let Sabrina know: in Songbook, tap Import songs and pick the newest zip from the Songbook folder in Drive.' 'Green'
}
$ws.Dispose()

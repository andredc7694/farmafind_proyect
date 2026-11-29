# Revision integrada: E2E Linux sobre farmafind-f025-postgres con base TEST efimera -> docs/evidencias/integration/review-2026-11/e2e.txt
$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $repoRoot
. (Join-Path $PSScriptRoot 'ephemeral-f025-db.ps1')

$log = 'docs/evidencias/integration/review-2026-11/e2e.txt'
"Revision integrada - E2E ($(Get-Date -Format s))" | Out-File -Encoding utf8 $log

$session = $null
try {
  $session = Start-ReviewEphemeralF025 -RepoRoot $repoRoot -NeedRedis
  $env:F01_TEST_DATABASE_URL = $session.DatabaseUrl
  "== base efimera: $($session.Database) (contenedor farmafind-f025-postgres-postgres-1)" | Out-File -Append -Encoding utf8 $log
  foreach ($s in 'f01','f011','f02','f021','f03','f04','f041','f061','f08','f081') {
    "== e2e $s" | Out-File -Append -Encoding utf8 $log
    $o = node "scripts/$s/run-browser-linux.mjs" 2>&1 | Out-String
    $m = ($o -split "`n") | Select-String -Pattern '\d+ passed|\d+ failed|\d+ skipped|Error:|no such|ECONN' | Select-Object -First 6
    foreach ($l in $m) { $l.ToString().Trim() | Out-File -Append -Encoding utf8 $log }
  }
  "== END" | Out-File -Append -Encoding utf8 $log
}
finally {
  Stop-ReviewEphemeralF025 -Session $session
}

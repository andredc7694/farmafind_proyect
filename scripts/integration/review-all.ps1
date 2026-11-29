# Revision integrada TEST/DEMO: regresion por capas sobre farmafind-f025-postgres con base TEST efimera.
# Uso: powershell -NoProfile -File scripts/integration/review-all.ps1 [-Stage all|smoke]
param([ValidateSet('all', 'smoke')][string]$Stage = 'all')
$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $repoRoot
. (Join-Path $PSScriptRoot 'ephemeral-f025-db.ps1')

$out = 'docs/evidencias/integration/review-2026-11'
New-Item -ItemType Directory -Force $out | Out-Null
$log = if ($Stage -eq 'smoke') { Join-Path $repoRoot '.cache\review-all-smoke.txt' } else { Join-Path $out 'regression.txt' }
New-Item -ItemType Directory -Force (Split-Path -Parent $log) | Out-Null

function Say($t) { $t | Out-File -Append -Encoding utf8 $log }
"Revision integrada - regresion ($Stage, $(Get-Date -Format s))" | Out-File -Encoding utf8 $log
function Run($label, [scriptblock]$cmd) {
  Say "== $label"
  $lines = & $cmd 2>&1 | Select-String -Pattern 'Test Files|Tests |FAIL|×|Contrato|Contratos|built in|check F03|archivos JS|error|OK' | Select-Object -First 8
  foreach ($l in $lines) { Say ($l.ToString().Trim()) }
}

$session = $null
try {
  $session = Start-ReviewEphemeralF025 -RepoRoot $repoRoot -NeedRedis:($Stage -eq 'all')
  $env:F01_TEST_DATABASE_URL = $session.DatabaseUrl
  Say "== base efimera: $($session.Database) (contenedor farmafind-f025-postgres-postgres-1)"

  if ($Stage -eq 'smoke') {
    foreach ($blocked in @('farmafind_f01_test', 'farmafind_f01_test_d0570879cf41', 'farmafind_f01_test_0e5a2f669e60')) {
      $rejected = $false
      try { Assert-SafeEphemeralDbName -Database $blocked -CacheDir $session.CacheDir } catch { $rejected = $true }
      if (-not $rejected) { throw "La guardia no rechazo $blocked" }
    }
    Say '== guardia bases protegidas: OK (farmafind_f01_test, d0570879cf41, 0e5a2f669e60 rechazadas)'
    $secret = (Get-Content -Raw -Path (Join-Path $session.CacheDir 'postgres-password.txt')).Trim()
    $probe = (docker exec -e "PGPASSWORD=$secret" farmafind-f025-postgres-postgres-1 psql -U f01_migrator -d $session.Database -tAc "SELECT current_database() || ' | ' || COALESCE(shobj_description(oid, 'pg_database'), '') FROM pg_database WHERE datname = current_database();" | Out-String).Trim()
    if ($probe -ne "$($session.Database) | FarmaFind F07 TEST efimera") {
      throw "Verificacion en base efimera inesperada: $probe"
    }
    Say "== conexion real base efimera: OK ($probe)"
    Say '== END'
    Get-Content $log
    return
  }

  foreach ($c in 'f00 all','f01 unit','f01 api','f01 rls','f02 unit','f02 rls','f03 unit','f03 integration','f03 rls','f04 unit','f04 api','f05 unit','f05 api','f06 unit','f06 api','f06 integration','f061 unit','f061 api','f061 integration','f07 unit','f07 api','f07 rls') {
    $p = $c.Split(' '); Run $c { node ("scripts/{0}/check.mjs" -f $p[0]) $p[1] }
  }
  Run 'f021-rls' { node node_modules/vitest/vitest.mjs run backend/tests/inventory/f021-rls.test.ts }
  Run 'check' { npm run check }
  Run 'build' { npm run build }
  foreach ($c in 'verify:contracts','verify:contracts:f011','verify:contracts:f041','verify:contracts:f081') { Run $c { npm run $c } }
  Run 'frontend' { node node_modules/vitest/vitest.mjs run frontend/tests/ --exclude "**/*.spec.js" }
  Run 'f04 rls (cluster F025)' { node scripts/f025/check-f04-rls.mjs }
  Say '== END'
}
finally {
  Stop-ReviewEphemeralF025 -Session $session
}

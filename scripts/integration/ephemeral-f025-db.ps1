# Helper compartido para review-all.ps1 y review-e2e.ps1:
# usa exclusivamente farmafind-f025-postgres-postgres-1 con una base TEST efimera nueva.
# Prohibido apuntar a farmafind_f01_test, farmafind_f01_test_d0570879cf41 o farmafind_f01_test_0e5a2f669e60.

$script:F025PostgresContainer = 'farmafind-f025-postgres-postgres-1'
$script:F03RedisContainer = 'farmafind-f03-search-redis-1'
$script:F025TestMarker = 'FarmaFind F07 TEST efimera'
$script:ProtectedDatabases = @(
  'farmafind_f01_test',
  'farmafind_f01_test_d0570879cf41',
  'farmafind_f01_test_0e5a2f669e60',
  'postgres',
  'template0',
  'template1'
)

function Resolve-F025CacheDir {
  param([string]$RepoRoot)
  $localCache = Join-Path $RepoRoot '.cache\f025-docker'
  if (Test-Path (Join-Path $localCache 'postgres-password.txt')) {
    return $localCache
  }
  $commonGit = (git -C $RepoRoot rev-parse --git-common-dir 2>$null | Out-String).Trim()
  if ($commonGit) {
    $gitPath = if ([System.IO.Path]::IsPathRooted($commonGit)) { $commonGit } else { Join-Path $RepoRoot $commonGit }
    $commonRoot = Split-Path -Parent ([System.IO.Path]::GetFullPath($gitPath))
    $sharedCache = Join-Path $commonRoot '.cache\f025-docker'
    if (Test-Path (Join-Path $sharedCache 'postgres-password.txt')) {
      return $sharedCache
    }
  }
  throw 'No se encontro .cache/f025-docker/postgres-password.txt'
}

function Get-ProtectedDatabaseSet {
  param([string]$CacheDir)
  $set = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
  foreach ($db in $script:ProtectedDatabases) { [void]$set.Add($db) }
  foreach ($file in @('state.local.json', 'demo.local.json')) {
    $path = Join-Path $CacheDir $file
    if (Test-Path $path) {
      try {
        $json = Get-Content -Raw -Path $path | ConvertFrom-Json
        if ($json.database) { [void]$set.Add([string]$json.database) }
      } catch {}
    }
  }
  return $set
}

function Assert-SafeEphemeralDbName {
  param(
    [Parameter(Mandatory = $true)][string]$Database,
    [Parameter(Mandatory = $true)][string]$CacheDir
  )
  if ($Database -notmatch '^farmafind_f01_test_[a-f0-9]{12}$') {
    throw "Nombre de base TEST efimera invalido: $Database"
  }
  $protected = Get-ProtectedDatabaseSet -CacheDir $CacheDir
  if ($protected.Contains($Database)) {
    throw "BLOQUEADO: $Database es una base protegida (DEMO o persistente) y nunca puede usarse aqui."
  }
}

function Test-ContainerRunning {
  param([string]$Name)
  $running = @(docker ps --filter "name=^/${Name}$" --format '{{.Names}}' 2>$null)
  return ($running -contains $Name)
}

function Start-ReviewEphemeralF025 {
  param(
    [Parameter(Mandatory = $true)][string]$RepoRoot,
    [switch]$NeedRedis
  )
  $cacheDir = Resolve-F025CacheDir -RepoRoot $RepoRoot
  $secret = (Get-Content -Raw -Path (Join-Path $cacheDir 'postgres-password.txt')).Trim()
  if ($secret -notmatch '^[a-f0-9]{64}$') {
    throw 'Secreto de farmafind-f025-postgres invalido.'
  }

  $pgWasRunning = Test-ContainerRunning -Name $script:F025PostgresContainer
  if (-not $pgWasRunning) {
    docker start $script:F025PostgresContainer | Out-Null
    Start-Sleep 8
  }

  $redisWasRunning = $true
  if ($NeedRedis) {
    $redisWasRunning = Test-ContainerRunning -Name $script:F03RedisContainer
    if (-not $redisWasRunning) {
      docker start $script:F03RedisContainer | Out-Null
      Start-Sleep 4
    }
  }

  $bytes = New-Object byte[] 6
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $hex = ([System.BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
  $dbName = "farmafind_f01_test_$hex"
  Assert-SafeEphemeralDbName -Database $dbName -CacheDir $cacheDir

  $exists = (docker exec -e "PGPASSWORD=$secret" $script:F025PostgresContainer psql -U f01_migrator -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$dbName';" | Out-String).Trim()
  if ($exists -eq '1') {
    throw "La base efimera generada ya existe: $dbName"
  }

  docker exec -e "PGPASSWORD=$secret" $script:F025PostgresContainer psql -U f01_migrator -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $dbName;" -c "COMMENT ON DATABASE $dbName IS '$($script:F025TestMarker)';" | Out-Null
  if ($LASTEXITCODE -ne 0) {
    throw "No se pudo crear la base TEST efimera $dbName en $($script:F025PostgresContainer)."
  }

  return [pscustomobject]@{
    Database        = $dbName
    DatabaseUrl     = "postgresql://f01_migrator:${secret}@127.0.0.1:55431/${dbName}"
    CacheDir        = $cacheDir
    PgWasRunning    = $pgWasRunning
    RedisWasRunning = $redisWasRunning
    NeedRedis       = [bool]$NeedRedis
  }
}

function Stop-ReviewEphemeralF025 {
  param($Session)
  if (-not $Session) { return }
  Assert-SafeEphemeralDbName -Database $Session.Database -CacheDir $Session.CacheDir
  $secret = (Get-Content -Raw -Path (Join-Path $Session.CacheDir 'postgres-password.txt')).Trim()

  $marker = (docker exec -e "PGPASSWORD=$secret" $script:F025PostgresContainer psql -U f01_migrator -d postgres -tAc "SELECT COALESCE(shobj_description(oid, 'pg_database'), '') FROM pg_database WHERE datname = '$($Session.Database)';" | Out-String).Trim()
  if ($marker -ne $script:F025TestMarker) {
    throw "BLOQUEADO: $($Session.Database) no tiene la marca '$($script:F025TestMarker)'; no se borrara."
  }

  docker exec -e "PGPASSWORD=$secret" $script:F025PostgresContainer psql -U f01_migrator -d postgres -v ON_ERROR_STOP=1 -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$($Session.Database)' AND pid <> pg_backend_pid();" -c "DROP DATABASE IF EXISTS $($Session.Database);" | Out-Null

  if (-not $Session.PgWasRunning) {
    docker stop $script:F025PostgresContainer | Out-Null
  }
  if ($Session.NeedRedis -and -not $Session.RedisWasRunning) {
    docker stop $script:F03RedisContainer | Out-Null
  }
}

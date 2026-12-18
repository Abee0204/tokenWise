# Requires PowerShell 7, psql, and the migrated local Supabase database.
# Uses a fresh synthetic hash and never connects to a remote database.
$ErrorActionPreference = "Stop"
$psql = (Get-Command psql -ErrorAction Stop).Source
$connection = @("-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1", "-p", "54322", "-U", "postgres", "-d", "postgres")
$seconds = & $psql @connection -c "select 600 - mod(floor(extract(epoch from clock_timestamp()))::bigint, 600);"
if ($LASTEXITCODE -ne 0) { throw "Could not read local database time." }
if ([int]$seconds -lt 120) { throw "Too close to a window boundary. Run again after the next window starts." }

$hash = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant()
$results = @(1..20 | ForEach-Object -Parallel {
  $executable = $using:psql
  $arguments = $using:connection
  $testHash = $using:hash
  $line = & $executable @arguments -c "set role service_role; select allowed::text || '|' || reset_at::text from public.consume_rate_limit('gemini_intake', '$testHash');"
  if ($LASTEXITCODE -ne 0) { throw "A local PostgreSQL call failed." }
  $line
} -ThrottleLimit 20)

$allowed = @($results | Where-Object { $_ -like "true|*" }).Count
$blocked = @($results | Where-Object { $_ -like "false|*" }).Count
$windows = @($results | ForEach-Object { ($_ -split "\|", 2)[1] } | Select-Object -Unique)
if ($results.Count -ne 20 -or $allowed -ne 5 -or $blocked -ne 15 -or $windows.Count -ne 1) {
  throw "Concurrency check failed. Allowed=$allowed Blocked=$blocked Windows=$($windows.Count)"
}
Write-Output "PostgreSQL concurrency check passed: 5 allowed, 15 blocked in one window."

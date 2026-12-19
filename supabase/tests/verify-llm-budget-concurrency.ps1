# Requires PowerShell 7 and psql. Use ONLY a disposable local database named
# tokenwise_budget_test with all migrations and Supabase roles installed.
$ErrorActionPreference = "Stop"
$psql = (Get-Command psql -ErrorAction Stop).Source
$connection = @("-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1",
  "-p", "54322", "-U", "postgres", "-d", "tokenwise_budget_test")
function Invoke-TestSql([string]$sql) {
  $result = & $psql @connection -c $sql
  if ($LASTEXITCODE -ne 0) { throw "Local test SQL failed." }
  return $result
}
$guard = Invoke-TestSql "select current_database() = 'tokenwise_budget_test' and not exists (select 1 from public.llm_daily_usage) and not exists (select 1 from public.llm_usage_reservations) and extract(epoch from ((date_trunc('day', clock_timestamp() at time zone 'UTC') + interval '1 day') - (clock_timestamp() at time zone 'UTC'))) > 120;"
if ($guard -ne "t") { throw "Requires an empty disposable test database, away from UTC midnight." }

$results = @(1..20 | ForEach-Object -Parallel {
  $executable = $using:psql
  $arguments = $using:connection
  $line = & $executable @arguments -c "set role service_role; select status || '|' || coalesce(reservation_id::text, '') from public.reserve_llm_budget(10, 100);"
  if ($LASTEXITCODE -ne 0) { throw "A local reservation failed." }
  $line
} -ThrottleLimit 20)
$reserved = @($results | Where-Object { $_ -like "reserved|*" })
$exhausted = @($results | Where-Object { $_ -eq "exhausted|" })
if ($results.Count -ne 20 -or $reserved.Count -ne 10 -or $exhausted.Count -ne 10) {
  throw "Expected 10 reservations and 10 rejections; got $($reserved.Count) and $($exhausted.Count)."
}
$id = ($reserved[0] -split '\|')[1]
$first = Invoke-TestSql "set role service_role; select status || '|' || accounting_error from public.reconcile_llm_budget('$id', 4, false);"
$again = Invoke-TestSql "set role service_role; select status || '|' || accounting_error from public.reconcile_llm_budget('$id', 4, false);"
if ($first -ne "confirmed|false" -or $again -ne $first) { throw "Idempotency check failed." }
# Simulate a request reserved before midnight, using only this disposable DB.
$previousId = Invoke-TestSql "with d as (insert into public.llm_daily_usage (budget_date, daily_limit_microusd, reserved_microusd, total_requests) values (((clock_timestamp() at time zone 'UTC')::date - 1), 100, 10, 1) returning budget_date) insert into public.llm_usage_reservations (budget_date, created_at, reserved_microusd) select budget_date, (budget_date::timestamp + interval '12 hours') at time zone 'UTC', 10 from d returning id;"
$previous = Invoke-TestSql "set role service_role; select status || '|' || accounting_error from public.reconcile_llm_budget('$previousId', 3, false);"
$previousBalance = Invoke-TestSql "select d.reserved_microusd || '|' || d.confirmed_microusd from public.llm_daily_usage d join public.llm_usage_reservations r on r.budget_date = d.budget_date where r.id = '$previousId';"
if ($previous -ne "confirmed|false" -or $previousBalance -ne "0|3") { throw "Previous UTC day reconciliation failed." }
$boundary = Invoke-TestSql "set role service_role; select status || '|' || coalesce(reservation_id::text, '') from public.reserve_llm_budget(6, 100);"
if ($boundary -notlike "reserved|*") { throw "Exact boundary check failed." }
$newId = ($boundary -split '\|')[1]
$overrun = Invoke-TestSql "set role service_role; select status || '|' || accounting_error from public.reconcile_llm_budget('$newId', 7, false);"
$blocked = Invoke-TestSql "set role service_role; select status from public.reserve_llm_budget(1, 100);"
if ($overrun -ne "confirmed|true" -or $blocked -ne "blocked") { throw "Overrun freeze check failed." }
Write-Output "Passed: concurrency, idempotency, previous-day reconciliation, boundary and overrun freeze."
Write-Output "Test records remain in the disposable database. Dispose of the test database after review."

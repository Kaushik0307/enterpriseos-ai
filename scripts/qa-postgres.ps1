param([string] $Evidence = 'docs/qa/evidence/postgres-results.txt', [switch] $VerifyMigrations)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot)
$suffix = [guid]::NewGuid().ToString('N').Substring(0,8)
$container = "enterpriseos-qa-$suffix"
$volume = "enterpriseos-qa-pg-$suffix"
$evidence = $Evidence
$savedEnvironment = @{}
foreach ($name in @('POSTGRES_PASSWORD', 'ENTERPRISEOS_TEST_POSTGRES', 'CDS_ENV',
    'cds_requires_db_credentials_port', 'cds_requires_db_credentials_host', 'cds_requires_db_credentials_user',
    'cds_requires_db_credentials_database', 'cds_requires_db_credentials_password')) {
    $savedEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
}
$env:POSTGRES_PASSWORD = [guid]::NewGuid().ToString('N')
$env:ENTERPRISEOS_TEST_POSTGRES = '1'
$env:CDS_ENV = 'postgres'

function Wait-QaPostgres {
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        docker exec $container pg_isready -h 127.0.0.1 -U enterpriseos -d enterpriseos | Out-Null
        if ($LASTEXITCODE -eq 0) { return }
        Start-Sleep -Seconds 1
    }
    throw 'QA PostgreSQL did not become ready.'
}

function Invoke-QaSql([string] $query) {
    $lines = docker exec $container psql -X -U enterpriseos -d enterpriseos -At -v ON_ERROR_STOP=1 -c $query
    if ($LASTEXITCODE -ne 0) { throw 'QA SQL query failed.' }
    return $lines
}

function Set-QaPort {
    $mapping = docker port $container 5432/tcp
    if ("$mapping" -notmatch '127\.0\.0\.1:(\d+)$') { throw 'Expected a loopback-only QA port.' }
    $env:cds_requires_db_credentials_port = $Matches[1]
    for ($attempt = 0; $attempt -lt 12; $attempt++) {
        $connection = [System.Net.Sockets.TcpClient]::new()
        try {
            $connection.Connect('127.0.0.1', [int]$env:cds_requires_db_credentials_port)
            return
        } catch [System.Net.Sockets.SocketException] {
            Start-Sleep -Milliseconds 500
        } finally {
            $connection.Dispose()
        }
    }
    throw 'The QA database port did not become reachable from the host.'
}

try {
    docker run --detach --name $container --label 'enterpriseos.scope=qa' --volume "${volume}:/var/lib/postgresql/data" -e POSTGRES_PASSWORD -e POSTGRES_USER=enterpriseos -e POSTGRES_DB=enterpriseos -p '127.0.0.1::5432' postgres:17-alpine | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not start QA PostgreSQL.' }
    Wait-QaPostgres
    Set-QaPort
    $env:cds_requires_db_credentials_host = '127.0.0.1'
    $env:cds_requires_db_credentials_user = 'enterpriseos'
    $env:cds_requires_db_credentials_database = 'enterpriseos'
    $env:cds_requires_db_credentials_password = $env:POSTGRES_PASSWORD
    npm.cmd run db:postgres
    if ($LASTEXITCODE -ne 0) { throw 'CAP schema deployment failed.' }
    node --test test/procurement.test.cjs test/persistent-workspace.test.cjs test/social-workspace.test.cjs *> qa-postgres.log
    $suite = $LASTEXITCODE
    Get-Content qa-postgres.log | Where-Object { $_ -match '^(✔|✖|ℹ (tests|pass|fail|skipped))' } | Set-Content -LiteralPath $evidence -Encoding utf8
    if ($suite -ne 0) {
        Get-Content qa-postgres.log -Tail 55
        throw 'QA PostgreSQL integration tests failed.'
    }

    $constraints = @(Invoke-QaSql "SELECT contype::text || '=' || count(*) FROM pg_constraint WHERE connamespace='public'::regnamespace GROUP BY contype ORDER BY contype;")
    @('PostgreSQL version:', (Invoke-QaSql 'SHOW server_version;'), 'Constraints (p: primary, u: unique, f: foreign):') + $constraints | Add-Content -LiteralPath $evidence
    if (-not ($constraints | Where-Object { $_ -match '^f=[1-9]' })) { throw 'Expected database-enforced foreign keys.' }
    $orphans = Invoke-QaSql 'SELECT count(*) FROM enterpriseos_invoicelines l LEFT JOIN enterpriseos_invoices i ON i.id=l.invoice_id WHERE i.id IS NULL;'
    if ("$orphans" -ne '0') { throw 'Unexpected orphan invoice lines.' }
    "Orphan invoice lines: $orphans" | Add-Content -LiteralPath $evidence
    $countsSql = "SELECT count(*) || ',' || count(*) FILTER (WHERE status='MATCHED') FROM enterpriseos_invoices;"
    $before = Invoke-QaSql $countsSql
    if ("$before" -notmatch '^[1-9]\d*,[1-9]\d*$') { throw 'Expected exercised invoice data.' }
    $queueSql = "SELECT status || ':' || count(*) FROM enterpriseos_notificationjobs GROUP BY status ORDER BY status;"
    $queueBefore = (Invoke-QaSql $queueSql) -join ', '
    if ($queueBefore -notmatch 'DEAD:[1-9]' -or $queueBefore -notmatch 'DELIVERED:[1-9]' -or $queueBefore -notmatch 'PENDING:[1-9]') {
        throw 'Expected persisted pending, delivered and exhausted notification jobs.'
    }

    'Sample query plan on small test fixture:' | Add-Content -LiteralPath $evidence
    Invoke-QaSql "EXPLAIN (ANALYZE, BUFFERS) SELECT orderline_id, quantity FROM enterpriseos_goodsreceiptlines WHERE organization='ASTER' AND purchaseorder_id=(SELECT purchaseorder_id FROM enterpriseos_goodsreceiptlines ORDER BY id LIMIT 1);" | Add-Content -LiteralPath $evidence
    docker restart $container | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Disposable database restart failed.' }
    Wait-QaPostgres
    Set-QaPort
    $after = Invoke-QaSql $countsSql
    if ($before -ne $after) { throw 'Invoice totals changed after database restart.' }
    "Invoice totals (all, matched), before/after PostgreSQL restart: $before / $after" | Add-Content -LiteralPath $evidence
    $queueAfter = (Invoke-QaSql $queueSql) -join ', '
    if ($queueAfter -ne $queueBefore) { throw 'Notification queue state changed after database restart.' }
    "Notification queue after restart: $queueAfter" | Add-Content -LiteralPath $evidence
    $sample = node scripts/qa-sample.cjs | Select-String -Pattern '^QA_SAMPLE '
    if ($LASTEXITCODE -ne 0 -or -not $sample) { throw 'Independent CAP restart/latency sample failed.' }
    $sample.Line | Add-Content -LiteralPath $evidence
    if ($VerifyMigrations) {
        docker exec $container createdb -U enterpriseos enterpriseos_qa_legacy
        if ($LASTEXITCODE -ne 0) { throw 'Could not create the isolated legacy database.' }
        $env:cds_requires_db_credentials_database = 'enterpriseos_qa_legacy'
        $legacy = node scripts/verify-legacy-postgres.cjs
        if ($LASTEXITCODE -ne 0) { throw 'Legacy migration test failed.' }
        $legacy | Add-Content -LiteralPath $evidence
        $env:cds_requires_db_credentials_database = 'enterpriseos'
        docker exec $container pg_dump -Fc -U enterpriseos -d enterpriseos -f /tmp/enterpriseos-m5.dump
        if ($LASTEXITCODE -ne 0) { throw 'Could not back up the temporary database.' }
        docker exec $container createdb -U enterpriseos enterpriseos_qa_restore
        if ($LASTEXITCODE -ne 0) { throw 'Could not create the isolated restore database.' }
        docker exec $container pg_restore --exit-on-error --single-transaction -U enterpriseos -d enterpriseos_qa_restore /tmp/enterpriseos-m5.dump
        if ($LASTEXITCODE -ne 0) { throw 'Could not restore the temporary backup.' }
        $restored = docker exec $container psql -X -U enterpriseos -d enterpriseos_qa_restore -At -v ON_ERROR_STOP=1 -c $countsSql
        if ($LASTEXITCODE -ne 0 -or $restored -ne $before) { throw 'Backup restore did not preserve invoice counts.' }
        "Logical backup restored into a separate database; invoice totals (all, matched): $restored" | Add-Content -LiteralPath $evidence
        $queueRestored = (docker exec $container psql -X -U enterpriseos -d enterpriseos_qa_restore -At -v ON_ERROR_STOP=1 -c $queueSql) -join ', '
        if ($LASTEXITCODE -ne 0 -or $queueRestored -ne $queueBefore) { throw 'Backup did not preserve the notification queue.' }
        "Notification queue restored: $queueRestored" | Add-Content -LiteralPath $evidence
    }
    'PostgreSQL container snapshot (post-sample):' | Add-Content -LiteralPath $evidence
    docker stats --no-stream --format '{{.CPUPerc}} CPU | {{.MemUsage}} memory' $container | Add-Content -LiteralPath $evidence
    Get-Content -LiteralPath $evidence
} finally {
    docker rm -f $container 2>$null | Out-Null
    docker volume rm $volume 2>$null | Out-Null
    foreach ($name in $savedEnvironment.Keys) {
        [Environment]::SetEnvironmentVariable($name, $savedEnvironment[$name], 'Process')
    }
    Pop-Location
}

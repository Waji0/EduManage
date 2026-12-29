# EduManage — Safe PostgreSQL Restore Verification Drill (Windows PowerShell)
# Verifies SHA-256 checksum and restores into an isolated test DB (never overwrites live DB).
# Usage: .\scripts\restore-db.ps1 -DumpFile .\backups\edumanage-YYYYMMDD-HHMMSS.dump
param(
  [Parameter(Mandatory = $true)]
  [string]$DumpFile,
  [string]$ContainerName = "edumanage-db",
  [string]$DbUser = "edumanage",
  [string]$TestDbName = "edumanage_restore_test"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $DumpFile)) {
  throw "Backup file not found: $DumpFile"
}

$hashFile = "$DumpFile.sha256"
if (Test-Path $hashFile) {
  $expected = (Get-Content $hashFile -First 1).Split(" ")[0].Trim()
  $actual = (Get-FileHash -Path $DumpFile -Algorithm SHA256).Hash
  if ($expected -ne $actual) {
    throw "SHA-256 checksum mismatch! Expected $expected but got $actual"
  }
  Write-Host "[Restore Drill] SHA-256 checksum verified: $actual"
} else {
  Write-Warning "[Restore Drill] No .sha256 sidecar found; proceeding without checksum verification."
}

Write-Host "[Restore Drill] Recreating isolated verification database '$TestDbName'..."
docker exec $ContainerName psql -U $DbUser -d postgres -c "DROP DATABASE IF EXISTS $TestDbName;"
docker exec $ContainerName psql -U $DbUser -d postgres -c "CREATE DATABASE $TestDbName;"

docker cp $DumpFile "${ContainerName}:/tmp/restore.dump"
Write-Host "[Restore Drill] Running pg_restore into '$TestDbName'..."
docker exec $ContainerName pg_restore -U $DbUser -d $TestDbName --no-owner --no-acl /tmp/restore.dump
if ($LASTEXITCODE -ne 0) {
  throw "pg_restore failed with exit code $LASTEXITCODE"
}
docker exec $ContainerName rm -f /tmp/restore.dump

Write-Host "[Restore Drill] Verifying restored table row counts:"
docker exec $ContainerName psql -U $DbUser -d $TestDbName -c "SELECT count(*) AS schools FROM \"School\"; SELECT count(*) AS users FROM \"User\"; SELECT count(*) AS students FROM \"Student\";"

Write-Host "[Restore Drill] Cleaning up temporary verification database '$TestDbName'..."
docker exec $ContainerName psql -U $DbUser -d postgres -c "DROP DATABASE IF EXISTS $TestDbName;"
Write-Host "[Restore Drill] PASSED — Backup is valid and restorable."

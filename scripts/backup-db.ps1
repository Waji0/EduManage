# EduManage — Automated PostgreSQL Backup Script (Windows PowerShell)
# Usage: .\scripts\backup-db.ps1
param(
  [string]$ContainerName = "edumanage-db",
  [string]$DbUser = "edumanage",
  [string]$DbName = "edumanage",
  [string]$OutDir = "backups"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $OutDir)) {
  New-Item -ItemType Directory -Path $OutDir | Out-Null
}

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$dumpFile = Join-Path $OutDir "edumanage-$timestamp.dump"
$hashFile = "$dumpFile.sha256"

Write-Host "[EduManage Backup] Dumping database '$DbName' from container '$ContainerName'..."
docker exec $ContainerName pg_dump -U $DbUser -d $DbName --format=custom --no-owner --no-acl -f /tmp/backup.dump
if ($LASTEXITCODE -ne 0) {
  throw "pg_dump failed with exit code $LASTEXITCODE"
}

docker cp "${ContainerName}:/tmp/backup.dump" $dumpFile
docker exec $ContainerName rm -f /tmp/backup.dump

$hash = (Get-FileHash -Path $dumpFile -Algorithm SHA256).Hash
"$hash  $(Split-Path -Leaf $dumpFile)" | Out-File -FilePath $hashFile -Encoding ascii

$sizeKb = [Math]::Round((Get-Item $dumpFile).Length / 1KB, 2)
Write-Host "[EduManage Backup] OK: $dumpFile ($sizeKb KB)"
Write-Host "[EduManage Backup] SHA-256: $hash (saved to $hashFile)"

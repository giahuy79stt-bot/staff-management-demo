# Sao lưu database vào C:\Users\<tên>\StaffManagementDB\sao-luu, mỗi ngày một file. Không tự xóa bản cũ.
param([switch]$NgayBayGio)
$project = Split-Path $PSScriptRoot
$db = Join-Path $HOME "StaffManagementDB"
$envFile = Join-Path $project ".env"
if (-not (Test-Path $envFile)) { return }
$line = Select-String -Path $envFile -Pattern '^DATABASE_URL="?([^"]+)"?' | Select-Object -First 1
if (-not $line) { return }
$folder = Join-Path $db "sao-luu"
New-Item -ItemType Directory -Force $folder | Out-Null
$stamp = if ($NgayBayGio) { Get-Date -Format "yyyy-MM-dd_HH-mm" } else { Get-Date -Format "yyyy-MM-dd" }
$file = Join-Path $folder "$stamp.dump"
if (Test-Path $file) { return }
& (Join-Path $db "pgsql\bin\pg_dump.exe") --format=custom --file="$file.tam" --dbname=$($line.Matches[0].Groups[1].Value)
if ($LASTEXITCODE -eq 0) { Move-Item "$file.tam" $file; Write-Host "Đã sao lưu: $file" } else { Write-Host "Sao lưu KHÔNG thành công." -ForegroundColor Yellow }

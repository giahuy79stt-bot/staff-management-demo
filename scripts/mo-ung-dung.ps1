# Mở Staff Management: chạy ứng dụng (nếu chưa chạy) rồi mở trình duyệt. Biểu tượng trên Desktop gọi file này.
$port = 3001
$url = "http://localhost:$port"
$Host.UI.RawUI.WindowTitle = "Staff Management"
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Set-Location (Split-Path $PSScriptRoot)

function Test-App {
  try { (Invoke-WebRequest "$url/dang-nhap" -UseBasicParsing -TimeoutSec 3).Content -match "Staff Management" } catch { $false }
}
function Stop-WithMessage($text) {
  Write-Host $text -ForegroundColor Yellow
  Read-Host "Nhấn Enter để đóng"
  exit 1
}

if (Test-App) { Start-Process $url; exit }
if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { Stop-WithMessage "Cổng $port đang được chương trình khác dùng. Hãy khởi động lại máy tính rồi thử lại." }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Stop-WithMessage "Máy chưa cài Node.js nên chưa mở được." }

Write-Host "Đang mở Staff Management, chờ một chút..."

# Bật database trên máy này (nếu có cài) và sao lưu mỗi ngày một lần.
$db = Join-Path $HOME "StaffManagementDB"
if ((Test-Path ".env") -and (Test-Path "$db\data")) {
  & "$db\pgsql\bin\pg_isready.exe" -h 127.0.0.1 -q
  if ($LASTEXITCODE -ne 0) {
    Start-Process "$db\pgsql\bin\pg_ctl.exe" -ArgumentList "-D", "`"$db\data`"", "-w", "start" -WindowStyle Hidden
    foreach ($i in 1..60) { & "$db\pgsql\bin\pg_isready.exe" -h 127.0.0.1 -q; if ($LASTEXITCODE -eq 0) { break }; Start-Sleep -Milliseconds 500 }
  }
  if ($LASTEXITCODE -ne 0) { Stop-WithMessage "Không bật được database. Hãy chụp màn hình này gửi người hỗ trợ kỹ thuật." }
  & "$PSScriptRoot\sao-luu.ps1"
}

$build = Get-Item ".next\BUILD_ID" -ErrorAction SilentlyContinue
$newest = Get-ChildItem src -Recurse -File | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $build -or $newest.LastWriteTime -gt $build.LastWriteTime) {
  Write-Host "Có bản mới, cần chuẩn bị khoảng một phút."
  npm.cmd run build
  if ($LASTEXITCODE -ne 0) { Stop-WithMessage "Chuẩn bị không thành công. Hãy chụp màn hình này gửi người hỗ trợ kỹ thuật." }
}
$app = Start-Process node -ArgumentList "node_modules/next/dist/bin/next", "start", "-p", $port -NoNewWindow -PassThru
foreach ($i in 1..60) { if ($app.HasExited -or (Test-App)) { break }; Start-Sleep -Milliseconds 500 }
if (-not (Test-App)) { Stop-WithMessage "Ứng dụng chưa chạy được. Hãy chụp màn hình này gửi người hỗ trợ kỹ thuật." }

Start-Process $url
$ip = (Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway } | Select-Object -First 1).IPv4Address.IPAddress
Write-Host ""
Write-Host "ĐÃ MỞ. Giữ cửa sổ này trong lúc dùng, đóng lại là tắt ứng dụng." -ForegroundColor Green
Write-Host "Máy tính:   $url"
if ($ip) { Write-Host "Điện thoại: http://${ip}:$port (cùng Wi-Fi)" }
$app.WaitForExit()

# Langkah 1, 3, 4, dan 5 sekaligus: periksa, salin di dalam database, jalankan dua migrasi, lalu verifikasi.
# Berhenti pada masalah pertama. Setiap migrasi berhasil seluruhnya atau tidak mengubah apa pun.
param(
  [Parameter(Mandatory)][string]$Koneksi,
  [Parameter(Mandatory)][string]$Alat,
  [securestring]$Sandi,
  [string]$Ssl = 'require'
)
$ErrorActionPreference = 'Stop'

function Stop-Deploy($message) { Write-Host "`nBERHENTI: $message" -ForegroundColor Red; exit 1 }

if ($Koneksi.Trim() -notmatch '^postgres(?:ql)?://(?<user>[^:@/]+)(?::.*)?@(?<server>[^:@/]+):(?<port>\d+)/(?<db>[^?\s]+)') { Stop-Deploy 'Connection string tidak dikenali.' }
$login = '-h', $Matches.server, '-p', $Matches.port, '-U', $Matches.user, '-d', $Matches.db, '-w'
if ($Matches.port -eq '6543') { Stop-Deploy 'Itu Transaction pooler (port 6543). Pilih Session pooler (port 5432).' }

function Invoke-Sql($file) {
  # A short lock wait keeps the shop from hanging if someone is still using the app.
  & "$Alat\psql.exe" @login -X -q -A -t -v ON_ERROR_STOP=1 -c "set lock_timeout = '15s'" -f (Join-Path $PSScriptRoot $file)
  if ($LASTEXITCODE) { Stop-Deploy "$file gagal. File itu tidak mengubah apa pun. Baca pesan di atas." }
}
function Show-Checks($file, $allowed) {
  $rows = @(Invoke-Sql $file | ForEach-Object { , ($_ -split '\|') } | ForEach-Object { [pscustomobject]@{ Pemeriksaan = $_[0]; Status = $_[1]; Keterangan = $_[2] } })
  $bad = @($rows | Where-Object { $allowed -notcontains $_.Status })
  Write-Host "  $(@($rows | Where-Object Status -eq 'OK').Count) OK, $($bad.Count) bermasalah"
  if ($bad) { $bad | Format-Table -AutoSize -Wrap | Out-Host }
  return ($rows.Count -gt 0 -and $bad.Count -eq 0)
}

if (-not $Sandi) { $Sandi = Read-Host 'Kata sandi database (hanya tampil sebagai bintang)' -AsSecureString }
try {
  $env:PGPASSWORD = [Net.NetworkCredential]::new('', $Sandi).Password
  $env:PGSSLMODE = $Ssl
  $env:PGCONNECT_TIMEOUT = '15'
  $env:PGCLIENTENCODING = 'UTF8'

  Write-Host "`n1. Memeriksa keadaan sekarang"
  if (-not (Show-Checks '1-periksa.sql' @('OK', 'INFO'))) { Stop-Deploy 'Database belum siap. Belum ada yang diubah.' }
  Write-Host '2. Membuat salinan di dalam database'
  $copied = @(Invoke-Sql '2-cadangan.sql')
  Write-Host "  $($copied.Count) tabel disalin"
  Write-Host '3. Menjalankan migrasi 202612250001'
  Invoke-Sql '..\migrations\202612250001_financial_records.sql'
  Write-Host '4. Menjalankan migrasi 202612250002'
  Invoke-Sql '..\migrations\202612250002_financial_report.sql'
  Write-Host '5. Verifikasi'
  if (-not (Show-Checks '3-verifikasi.sql' @('OK'))) { Stop-Deploy 'Migrasi sudah berjalan, tetapi verifikasinya tidak bersih. Jangan terbitkan aplikasi dulu.' }
  Write-Host "`nSELESAI. Migrasi terpasang dan data lama tidak berubah." -ForegroundColor Green
} finally {
  Remove-Item Env:PGPASSWORD, Env:PGSSLMODE, Env:PGCONNECT_TIMEOUT, Env:PGCLIENTENCODING -ErrorAction SilentlyContinue
}

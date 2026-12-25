# Langkah 2. Membuat file cadangan database di komputer ini. Database hanya dibaca.
# Kata sandi diminta saat dijalankan dan tidak disimpan.
param(
  [string]$Folder = "$HOME\Documents\cadangan-cuan",
  [string]$Koneksi,
  [securestring]$Sandi,
  [string]$Ssl = 'require',
  # Folder bin berisi pg_dump, jika tidak memakai PostgreSQL yang terpasang.
  [string]$Alat
)
$ErrorActionPreference = 'Stop'

function Stop-Backup($message) { Write-Host "`nBERHENTI: $message" -ForegroundColor Red; exit 1 }

if (-not $Alat) {
  $Alat = Get-ChildItem "$env:ProgramFiles\PostgreSQL\*\bin\pg_dump.exe" -ErrorAction SilentlyContinue |
    Sort-Object { [int]($_.Directory.Parent.Name -replace '\D') } | Select-Object -Last 1 -ExpandProperty DirectoryName
}
if (-not $Alat -or -not (Test-Path "$Alat\pg_dump.exe")) { Stop-Backup 'pg_dump tidak ditemukan. Pasang PostgreSQL dulu.' }
$bin = $Alat
$toolVersion = [int]((& "$bin\pg_dump.exe" --version) -replace '^\D*(\d+).*$', '$1')

if (-not $Koneksi) {
  Write-Host 'Di Supabase: Connect, pilih Session pooler, lalu salin connection string.'
  Write-Host 'Biarkan tulisan [YOUR-PASSWORD] apa adanya. Kata sandi diminta setelah ini.'
  $Koneksi = Read-Host 'Connection string'
}
if ($Koneksi.Trim() -notmatch '^postgres(?:ql)?://(?<user>[^:@/]+)(?::.*)?@(?<server>[^:@/]+):(?<port>\d+)/(?<db>[^?\s]+)') {
  Stop-Backup 'Connection string tidak dikenali. Bentuknya postgresql://postgres.xxxx:[YOUR-PASSWORD]@alamat:5432/postgres'
}
$user = $Matches.user; $server = $Matches.server; $port = $Matches.port; $db = $Matches.db
if ($port -eq '6543') { Stop-Backup 'Itu Transaction pooler (port 6543). Pilih Session pooler (port 5432).' }
if (-not $Sandi) { $Sandi = Read-Host 'Kata sandi database (tidak terlihat saat diketik)' -AsSecureString }

$partial = $null
try {
  $env:PGPASSWORD = [Net.NetworkCredential]::new('', $Sandi).Password
  $env:PGSSLMODE = $Ssl
  $env:PGCONNECT_TIMEOUT = '15'
  $env:PGCLIENTENCODING = 'UTF8'
  $login = '-h', $server, '-p', $port, '-U', $user, '-d', $db, '-w'

  $version = & "$bin\psql.exe" @login -X -A -t -c 'show server_version_num'
  if ($LASTEXITCODE) { Stop-Backup 'Tidak bisa masuk ke database. Baca pesan di atas: biasanya kata sandi atau alamatnya salah.' }
  $serverVersion = [int][math]::Floor([int]$version / 10000)
  if ($serverVersion -gt $toolVersion) {
    Stop-Backup "Supabase memakai PostgreSQL $serverVersion, sedangkan alat di komputer ini versi $toolVersion. Belum ada file yang dibuat."
  }

  $target = Join-Path $Folder (Get-Date -Format 'yyyy-MM-dd_HHmmss')
  New-Item -ItemType Directory -Force $target | Out-Null
  $partial = $target

  Write-Host "`nMenyalin data toko..."
  & "$bin\pg_dump.exe" @login -Fc --schema=public --schema=private -f "$target\toko.dump"
  if ($LASTEXITCODE) { Stop-Backup 'Data toko gagal disalin.' }
  Write-Host 'Menyalin akun pengguna dan daftar gambar...'
  & "$bin\pg_dump.exe" @login -Fc --data-only -t auth.users -t auth.identities -t storage.buckets -t storage.objects -f "$target\akun.dump"
  if ($LASTEXITCODE) { Stop-Backup 'Akun pengguna gagal disalin.' }

  # Count the rows inside the file and compare them with the database.
  $saved = @{}
  $table = $null
  & "$bin\pg_restore.exe" --data-only -f - "$target\toko.dump" | ForEach-Object {
    if ($table) { if ($_ -eq '\.') { $table = $null } else { $saved[$table]++ } }
    elseif ($_ -match '^COPY (\S+) \(') { $table = $Matches[1]; $saved[$table] = 0 }
  }
  if ($LASTEXITCODE) { Stop-Backup 'File toko.dump tidak bisa dibaca kembali.' }
  & "$bin\pg_restore.exe" --list "$target\akun.dump" | Out-Null
  if ($LASTEXITCODE) { Stop-Backup 'File akun.dump tidak bisa dibaca kembali.' }

  $count = "select format('%I.%I', n.nspname, c.relname) || '|' || (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text " +
    "from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('public', 'private') and c.relkind = 'r' order by 1"
  $rows = & "$bin\psql.exe" @login -X -A -t -c $count
  if ($LASTEXITCODE -or -not $rows) { Stop-Backup 'Jumlah baris di database tidak bisa dibaca.' }
  $result = foreach ($row in $rows) {
    $name, $total = $row -split '\|'
    [pscustomobject]@{ Tabel = $name; Database = [int]$total; File = $saved[$name]; Status = $(if ($saved[$name] -eq [int]$total) { 'OK' } else { 'BEDA' }) }
  }
  $result | Format-Table -AutoSize | Out-Host
  Get-ChildItem $target | Select-Object Name, Length | Format-Table -AutoSize | Out-Host

  if ($result.Status -contains 'BEDA') {
    Stop-Backup 'Jumlah baris di file dan database berbeda. Pastikan aplikasi tidak dipakai, lalu jalankan lagi.'
  }
  $partial = $null
  Write-Host "SELESAI. Cadangan tersimpan di $target" -ForegroundColor Green
  Write-Host 'Isinya data toko dan akun. Jangan dibagikan atau dimasukkan ke repositori.'
} finally {
  Remove-Item Env:PGPASSWORD, Env:PGSSLMODE, Env:PGCONNECT_TIMEOUT, Env:PGCLIENTENCODING -ErrorAction SilentlyContinue
  if ($partial) { Write-Host "Folder $partial belum lengkap, jangan dipakai sebagai cadangan." -ForegroundColor Yellow }
}

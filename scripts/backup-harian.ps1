# Cadangan harian otomatis ke Google Drive lewat Task Scheduler Windows. (ASCII saja: dibaca Windows PowerShell 5.1)
#   powershell -ExecutionPolicy Bypass -File scripts\backup-harian.ps1 -FolderDrive "<tautan folder>" [-Jam 21:00]
#     Sekali saja: atur kata sandi, izinkan Google Drive di browser, pasang jadwal, jalankan cadangan pertama.
#   ... -Jalankan   dipanggil oleh jadwal
# Butuh rclone: winget install Rclone.Rclone
param([string]$FolderDrive, [string]$Jam = "21:00", [switch]$Jalankan)

$root = Split-Path $PSScriptRoot
$task = "AyoASN Backup Harian"
$remote = "ayoasn-drive"
$dataDir = Join-Path $env:LOCALAPPDATA "AyoASN"
$config = Join-Path $dataDir "backup.xml"
$log = Join-Path $dataDir "backup.log"
$simpan = 30 # jumlah cadangan database yang dipertahankan di komputer ini; di Drive tidak ada yang dihapus
New-Item -ItemType Directory -Force $dataDir | Out-Null

function Write-Log($text) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $text" | Out-File $log -Append -Encoding utf8 }

function Invoke-Backup {
  $c = if (Test-Path $config) { Import-Clixml $config }
  if (-not $c.FolderId) { throw "Cadangan ke Google Drive belum diatur. Lihat README, bagian Cadangan harian otomatis." }
  if (-not (Get-Command rclone -ErrorAction Ignore)) { throw "rclone tidak ditemukan." }
  $dir = if ($env:BACKUP_DIR) { $env:BACKUP_DIR } else { Join-Path $root "backups" }

  [Console]::OutputEncoding = [Text.Encoding]::UTF8
  $env:BACKUP_PASSWORD = (New-Object PSCredential "x", $c.Sandi).GetNetworkCredential().Password
  & node (Join-Path $root "scripts\backup.mjs") 2>&1 | ForEach-Object { Write-Log "$_" }
  $code = $LASTEXITCODE
  $env:BACKUP_PASSWORD = $null
  if ($code -ne 0) { throw "backup.mjs gagal (kode $code)." }

  # "copy" tidak pernah menghapus di tujuan, dan --immutable menolak menimpa file lama: file lokal yang
  # dirusak/disandera tidak merusak salinan di Drive. File .sql (tanpa enkripsi) tidak ikut.
  & rclone copy $dir "${remote}:" --immutable --include "ayoasn-*.enc" --include "gambar/**" --log-level ERROR 2>&1 |
    ForEach-Object { Write-Log "$_" }
  if ($LASTEXITCODE -ne 0) { throw "Cadangan dibuat di komputer ini, tetapi gagal diunggah ke Google Drive." }
  Write-Log "Terunggah ke Google Drive"

  # Dirapikan hanya setelah semuanya berhasil.
  Get-ChildItem $dir -Filter "ayoasn-*.enc" | Sort-Object Name -Descending | Select-Object -Skip $simpan | Remove-Item
}

if ($Jalankan) {
  try {
    Write-Log "Mulai"
    Invoke-Backup
    Write-Log "BERHASIL"
    exit 0
  } catch {
    Write-Log "GAGAL: $($_.Exception.Message)"
    # Cadangan yang diam-diam gagal sama saja tidak ada: tampilkan peringatan (tertutup sendiri setelah 10 menit).
    (New-Object -ComObject WScript.Shell).Popup("$($_.Exception.Message)`n`nCatatan: $log", 600, "Cadangan AyoASN gagal", 48) | Out-Null
    exit 1
  }
}

$ErrorActionPreference = "Stop"
if (-not (Get-Command rclone -ErrorAction Ignore)) {
  throw "rclone belum ada. Jalankan: winget install Rclone.Rclone, lalu buka terminal baru."
}
if ($FolderDrive -notmatch '(?:folders/|^)([\w-]{20,})') { throw "Isi -FolderDrive dengan tautan folder Google Drive." }
$folderId = $Matches[1]

$sandi = Read-Host "Kata sandi cadangan (minimal 12 karakter)" -AsSecureString
$ulang = Read-Host "Ulangi kata sandi" -AsSecureString
$a = (New-Object PSCredential "x", $sandi).GetNetworkCredential().Password
if ($a.Length -lt 12) { throw "Kata sandi kurang dari 12 karakter." }
if ($a -cne (New-Object PSCredential "x", $ulang).GetNetworkCredential().Password) { throw "Kata sandi tidak sama." }

Write-Host "Browser akan terbuka: masuk dengan akun Google pemilik folder, lalu izinkan."
& rclone config create $remote drive scope=drive root_folder_id=$folderId | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Gagal menyambung ke Google Drive." }
$uji = Join-Path $dataDir "uji-unggah.txt"
Set-Content $uji "uji"
& rclone copy $uji "${remote}:"
if ($LASTEXITCODE -ne 0) { throw "Akun Google itu tidak bisa menulis ke folder tersebut." }
& rclone deletefile "${remote}:uji-unggah.txt"
Remove-Item $uji

# SecureString di Clixml dienkripsi DPAPI: hanya akun Windows ini di komputer ini yang bisa membukanya.
[pscustomobject]@{ Sandi = $sandi; FolderId = $folderId } | Export-Clixml $config

$action = New-ScheduledTaskAction -Execute "powershell.exe" -WorkingDirectory $root `
  -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Jalankan"
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -RunOnlyIfNetworkAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 1)
Register-ScheduledTask -TaskName $task -Action $action -Settings $settings -Force `
  -Trigger (New-ScheduledTaskTrigger -Daily -At $Jam) -Description "Cadangan terenkripsi ayoasn.com ke Google Drive" | Out-Null
Start-ScheduledTask -TaskName $task

Write-Host "Jadwal '$task' aktif setiap hari pukul $Jam. Cadangan pertama sedang berjalan; hasilnya: $log"
Write-Host "PENTING: simpan kata sandi di password manager. Tanpa itu cadangan tidak bisa dibuka."

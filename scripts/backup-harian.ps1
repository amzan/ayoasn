# Cadangan harian otomatis ke Google Drive lewat Task Scheduler Windows. (ASCII saja: dibaca Windows PowerShell 5.1)
#   powershell -ExecutionPolicy Bypass -File scripts\backup-harian.ps1 [-Jam 21:00] [-Folder "G:\My Drive\backup_ayoasn"]
#     Sekali saja: atur kata sandi, pasang jadwal, jalankan cadangan pertama.
#   ... -Jalankan   dipanggil oleh jadwal
# Butuh aplikasi Google Drive yang sudah login: winget install Google.GoogleDrive
param([string]$Folder, [string]$Jam = "21:00", [switch]$Jalankan)

$root = Split-Path $PSScriptRoot
$task = "AyoASN Backup Harian"
$dataDir = Join-Path $env:LOCALAPPDATA "AyoASN"
$config = Join-Path $dataDir "backup.xml"
$log = Join-Path $dataDir "backup.log"
$simpan = 30 # jumlah cadangan database yang dipertahankan di komputer ini; di Drive tidak ada yang dihapus
New-Item -ItemType Directory -Force $dataDir | Out-Null

function Write-Log($text) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $text" | Out-File $log -Append -Encoding utf8 }

function Invoke-Backup {
  $c = if (Test-Path $config) { Import-Clixml $config }
  if (-not $c.Folder) { throw "Cadangan ke Google Drive belum diatur. Lihat README, bagian Cadangan harian otomatis." }
  if (-not (Test-Path $c.Folder)) { throw "Folder Google Drive tidak ditemukan: $($c.Folder). Pastikan aplikasi Google Drive berjalan dan login." }
  $dir = if ($env:BACKUP_DIR) { $env:BACKUP_DIR } else { Join-Path $root "backups" }

  [Console]::OutputEncoding = [Text.Encoding]::UTF8
  $env:BACKUP_PASSWORD = (New-Object PSCredential "x", $c.Sandi).GetNetworkCredential().Password
  & node (Join-Path $root "scripts\backup.mjs") 2>&1 | ForEach-Object { Write-Log "$_" }
  $code = $LASTEXITCODE
  $env:BACKUP_PASSWORD = $null
  if ($code -ne 0) { throw "backup.mjs gagal (kode $code)." }

  # /XC /XN /XO: hanya file yang belum ada di tujuan yang disalin. Tidak ada yang ditimpa atau dihapus, jadi file
  # lokal yang dirusak/disandera tidak merusak salinan di Drive. File .sql (tanpa enkripsi) tidak ikut.
  robocopy $dir $c.Folder /E /XC /XN /XO /XF *.sql /R:2 /W:5 /NP /NFL /NDL /NJH /NJS | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "Cadangan dibuat di komputer ini, tetapi gagal disalin ke Google Drive." }
  $baru = Get-ChildItem $dir -Filter "ayoasn-*.enc" | Sort-Object Name | Select-Object -Last 1
  $salinan = Join-Path $c.Folder $baru.Name
  if ((Get-FileHash $baru.FullName).Hash -ne (Get-FileHash $salinan).Hash) { throw "Salinan di folder Google Drive tidak sama dengan aslinya." }
  Write-Log "Tersalin ke $salinan (diunggah oleh aplikasi Google Drive)"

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
if (-not $Folder) {
  $Folder = Get-PSDrive -PSProvider FileSystem | ForEach-Object { "$($_.Root)My Drive\backup_ayoasn", "$($_.Root)Drive Saya\backup_ayoasn" } |
    Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $Folder -or -not (Test-Path $Folder)) {
  throw "Folder backup_ayoasn di Google Drive tidak ditemukan. Login dulu di aplikasi Google Drive, atau isi -Folder."
}
Write-Host "Tujuan: $Folder"

$sandi = Read-Host "Kata sandi cadangan (minimal 12 karakter)" -AsSecureString
$ulang = Read-Host "Ulangi kata sandi" -AsSecureString
$a = (New-Object PSCredential "x", $sandi).GetNetworkCredential().Password
if ($a.Length -lt 12) { throw "Kata sandi kurang dari 12 karakter." }
if ($a -cne (New-Object PSCredential "x", $ulang).GetNetworkCredential().Password) { throw "Kata sandi tidak sama." }

# SecureString di Clixml dienkripsi DPAPI: hanya akun Windows ini di komputer ini yang bisa membukanya.
[pscustomobject]@{ Sandi = $sandi; Folder = $Folder } | Export-Clixml $config

$action = New-ScheduledTaskAction -Execute "powershell.exe" -WorkingDirectory $root `
  -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Jalankan"
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -RunOnlyIfNetworkAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 1)
Register-ScheduledTask -TaskName $task -Action $action -Settings $settings -Force `
  -Trigger (New-ScheduledTaskTrigger -Daily -At $Jam) -Description "Cadangan terenkripsi ayoasn.com ke Google Drive" | Out-Null
Start-ScheduledTask -TaskName $task

Write-Host "Jadwal '$task' aktif setiap hari pukul $Jam. Cadangan pertama sedang berjalan; hasilnya: $log"
Write-Host "PENTING: simpan kata sandi di password manager. Tanpa itu cadangan tidak bisa dibuka."

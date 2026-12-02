@echo off
rem Dipanggil dari shortcut: jalan dari folder proyek, jendela tetap terbuka sampai Enter.
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js tidak ditemukan. Pasang Node.js 22.9 atau lebih baru dari https://nodejs.org
  pause
  exit /b 1
)
node --env-file-if-exists=.env presensi.mjs
set "status=%errorlevel%"
echo.
pause
exit /b %status%

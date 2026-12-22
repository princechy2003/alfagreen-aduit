@echo off
setlocal
cd /d "%~dp0"

if "%FTP_HOST%"=="" set "FTP_HOST=ftp.jagannathconstructionnepal.com"
if "%FTP_USER%"=="" set "FTP_USER=deploy@alfa.jagannathconstructionnepal.com"
if "%FTP_PORT%"=="" set "FTP_PORT=21"

if "%FTP_PASSWORD%"=="" (
  echo FTP_PASSWORD is not set.
  echo Set it for this window only: set FTP_PASSWORD=your-ftp-password
  echo Then run deploy.cmd again.
  exit /b 1
)

if not exist "scripts\node_modules\basic-ftp" (
  call npm ci --prefix scripts
  if errorlevel 1 exit /b 1
)

node scripts\deploy.mjs
exit /b %errorlevel%

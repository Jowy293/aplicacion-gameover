@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ===================================================
echo   GAME OVER FC - Sincronizar Liga Comarcal ahora
echo ===================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] No se encuentra Node.js instalado.
  echo Descargalo gratis en: https://nodejs.org/
  pause
  exit /b 1
)

if not exist "node_modules\firebase-admin" (
  echo Instalando firebase-admin por primera vez...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo [ERROR] Fallo instalando dependencias.
    pause
    exit /b 1
  )
)

if not exist "service-account.json" (
  echo [ERROR] Falta el archivo: %~dp0service-account.json
  echo Consulta el manual GUIA_SYNC_LOCAL.md para descargarlo desde Firebase.
  pause
  exit /b 1
)

node sync_liga_local.mjs
echo.
pause

@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo =========================================================
echo   GAME OVER FC - Instalador de sincronizacion automatica
echo =========================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] No se encuentra Node.js instalado en este PC.
  echo 1. Descarga Node.js LTS desde: https://nodejs.org/
  echo 2. Instalalo y vuelve a abrir este archivo.
  pause
  exit /b 1
)

if not exist "node_modules\firebase-admin" (
  echo [1/3] Instalando dependencias de Firebase...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo [ERROR] No se pudo instalar firebase-admin.
    pause
    exit /b 1
  )
) else (
  echo [1/3] Dependencias ya instaladas.
)

if not exist "service-account.json" (
  echo.
  echo [AVISO] Falta el archivo de credenciales de Firebase:
  echo   %~dp0service-account.json
  echo.
  echo Colocalo en esa carpeta siguiendo GUIA_SYNC_LOCAL.md y vuelve a ejecutar este archivo.
  pause
  exit /b 1
)

echo [2/3] Creando tarea automatica en Windows (comprueba cada 1 min peticiones manuales y sincroniza cada 30 min)...
schtasks /Create /TN "GameOverFC_SyncLiga" /SC MINUTE /MO 1 /TR "wscript.exe \"%~dp0sync_oculto.vbs\"" /F
if errorlevel 1 (
  echo [ERROR] No se pudo crear la tarea programada.
  pause
  exit /b 1
)

echo.
echo [3/3] Ejecutando primera sincronizacion de prueba...
node sync_liga_local.mjs

echo.
echo =========================================================
echo   LISTO! Tu PC sincronizara la liga cada 30 minutos.
echo   Puedes revisar el historial en: scripts\sync.log
echo =========================================================
pause

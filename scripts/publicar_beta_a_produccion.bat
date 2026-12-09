@echo off
chcp 65001 >nul
cd /d "%~dp0.."

echo =========================================================
echo   GAME OVER FC - PUBLICAR entorno BETA a PRODUCCION
echo =========================================================
echo.
if not exist "docs\beta\index.html" (
  echo [ERROR] No existe la carpeta docs\beta\. Ejecuta primero sincronizar_a_beta.bat
  pause
  exit /b 1
)

echo Esto copiara todos los cambios probados en docs\beta\ a la app oficial (docs\).
set /p ok="Seguro que quieres publicar Beta a produccion? (S/N): "
if /I not "%ok%"=="S" (
  echo Cancelado.
  pause
  exit /b 0
)

robocopy "docs\beta" "docs" /E /NFL /NDL /NJH /NJS >nul

powershell -NoProfile -Command "$sw = 'docs\sw.js'; if (Test-Path $sw) { (Get-Content $sw -Raw) -replace 'const CACHE = \"gofc-beta-v', 'const CACHE = \"gofc-v' | Set-Content $sw -NoNewline }; $m = 'docs\manifest.json'; if (Test-Path $m) { (Get-Content $m -Raw) -replace '\"Game Over FC \(BETA\)\"', '\"Game Over FC\"' | Set-Content $m -NoNewline }"

echo.
echo [LISTO] Cambios copiados a produccion (docs\).
echo Haz Commit & Push en GitHub Desktop para publicarlos a todos los jugadores.
echo.
pause

@echo off
chcp 65001 >nul
cd /d "%~dp0.."

echo =========================================================
echo   GAME OVER FC - Copiar app oficial a entorno BETA
echo =========================================================
echo.
echo Copiando docs\ -> docs\beta\ (sin tocar produccion)...
robocopy "docs" "docs\beta" /MIR /XD "docs\beta" /NFL /NDL /NJH /NJS >nul

powershell -NoProfile -Command "$sw = 'docs\beta\sw.js'; if (Test-Path $sw) { (Get-Content $sw -Raw) -replace 'const CACHE = \"gofc-v', 'const CACHE = \"gofc-beta-v' | Set-Content $sw -NoNewline }; $m = 'docs\beta\manifest.json'; if (Test-Path $m) { (Get-Content $m -Raw) -replace '\"Game Over FC\"', '\"Game Over FC (BETA)\"' | Set-Content $m -NoNewline }"

echo.
echo [LISTO] Entorno Beta actualizado en docs\beta\
echo Cuando hagas cambios en docs\beta\ y subas a GitHub, solo los admins
echo podran probarlos en: https://jowy293.github.io/aplicacion-gameover/beta/
echo.
pause

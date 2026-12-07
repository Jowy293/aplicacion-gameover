@echo off
chcp 65001 >nul
echo Eliminando tarea programada GameOverFC_SyncLiga...
schtasks /Delete /TN "GameOverFC_SyncLiga" /F
echo.
echo Tarea eliminada.
pause

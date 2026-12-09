@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0code\simulator\scripts\Run-CoastalAllDays.ps1"
if errorlevel 1 (
    echo Campagna interrotta. I risultati verificati possono essere ripresi con lo stesso comando.
    pause
    exit /b 1
)
pause

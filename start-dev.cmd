@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title DnD Map Engine - Dev Server

where npm >nul 2>nul
if errorlevel 1 (
  echo [ОШИБКА] npm не найден. Установите Node.js и перезапустите файл.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo Устанавливаю зависимости...
  call npm install
  if errorlevel 1 (
    echo [ОШИБКА] Не удалось установить зависимости.
    pause
    exit /b 1
  )
)

powershell -NoProfile -Command "if (Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }"
if not errorlevel 1 (
  echo Dev-сервер уже запущен: http://localhost:5173/
  start "" "http://localhost:5173/"
  exit /b 0
)

echo Запускаю dev-сервер: http://localhost:5173/
echo Для остановки нажмите Ctrl+C в этом окне.
echo.
call npm run dev -- --port 5173 --strictPort --open
if errorlevel 1 (
  echo.
  echo [ОШИБКА] Dev-сервер завершился с ошибкой.
  pause
)
endlocal

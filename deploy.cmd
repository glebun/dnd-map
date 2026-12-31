@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"
title DnD Map Engine - Deploy to Cloudflare Pages

where git >nul 2>nul
if errorlevel 1 (
  echo [ОШИБКА] git не найден. Установите Git и перезапустите файл.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo [ОШИБКА] npm не найден. Установите Node.js и перезапустите файл.
  pause
  exit /b 1
)

git rev-parse --is-inside-work-tree >nul 2>nul
if errorlevel 1 (
  echo [ОШИБКА] Папка проекта не является Git-репозиторием.
  pause
  exit /b 1
)

for /f "delims=" %%b in ('git branch --show-current') do set "BRANCH=%%b"
if /i not "%BRANCH%"=="main" (
  echo [ОШИБКА] Текущая ветка: "%BRANCH%". Деплой выполняется только из ветки main.
  pause
  exit /b 1
)

echo [1/3] Проверка данных...
call npm run validate
if errorlevel 1 (
  echo.
  echo [ОШИБКА] Валидация не прошла. Деплой отменён.
  pause
  exit /b 1
)

echo.
echo [2/3] Сборка проекта...
call npm run build
if errorlevel 1 (
  echo.
  echo [ОШИБКА] Сборка не прошла. Деплой отменён.
  pause
  exit /b 1
)

echo.
echo [3/3] Изменения в Git:
git status --short
set "HAS_CHANGES="
for /f "delims=" %%l in ('git status --porcelain') do set "HAS_CHANGES=1"
if not defined HAS_CHANGES goto :push

set "CONFIRM="
set /p "CONFIRM=Опубликовать эти изменения на Cloudflare Pages? (y/N): "
if /i not "%CONFIRM%"=="y" (
  echo Публикация отменена.
  pause
  exit /b 0
)

set "COMMIT_MSG="
set /p "COMMIT_MSG=Сообщение коммита (Enter — автоматически): "
if not defined COMMIT_MSG set "COMMIT_MSG=Deploy %DATE% %TIME%"

git add -A
if errorlevel 1 (
  echo [ОШИБКА] Не удалось подготовить изменения к коммиту.
  pause
  exit /b 1
)

git commit -m "%COMMIT_MSG%"
if errorlevel 1 (
  echo [ОШИБКА] Не удалось создать коммит.
  pause
  exit /b 1
)
goto :push

:push
echo.
echo Отправляю изменения в origin/main...
git push origin main
if errorlevel 1 (
  echo.
  echo [ОШИБКА] Не удалось выполнить git push.
  echo Проверьте авторизацию GitHub и подключение к интернету.
  pause
  exit /b 1
)

echo.
echo Готово! Коммит отправлен в origin/main.
echo Cloudflare Pages автоматически соберёт и опубликует сайт:
echo https://dnd-map-65k.pages.dev/
echo Если сборка ещё идёт, обновите страницу через минуту.
start "" "https://dnd-map-65k.pages.dev/"
echo.
pause
endlocal

@echo off
setlocal
title Shop POS
cd /d "%~dp0"

if not exist "server\node_modules" goto setup
if not exist "client\node_modules" goto setup
goto start

:setup
echo First time setup - this only happens once, and can take a few minutes...
echo.
call npm run setup
if errorlevel 1 (
  echo.
  echo Setup did not finish - something went wrong. Leave this window open
  echo and get help before trying again.
  pause
  exit /b 1
)
echo.
echo Setup complete.
echo.

:start
echo Starting Shop POS...
echo A browser window will open automatically in a few seconds.
echo.
echo Do NOT close this window while the shop is using the till - closing
echo it shuts the whole app down. You can minimize it instead.
echo.
call npm run dev

echo.
echo Shop POS has stopped.
pause

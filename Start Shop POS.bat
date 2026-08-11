@echo off
setlocal
title Shop POS
cd /d "%~dp0"

if not exist "node_modules" goto setup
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
rem Applies any database updates that came with a new version. Does nothing
rem at all when the database is already up to date, so it is safe to run on
rem every start. Never resets or erases anything.
echo Checking the database is up to date...
call npm run migrate
if errorlevel 1 (
  echo.
  echo The database could not be updated, so the shop app was NOT started.
  echo Nothing has been changed or lost.
  echo.
  echo Check that PostgreSQL is running, then try again. If it keeps
  echo failing, leave this window open and get help - do not retry blindly.
  pause
  exit /b 1
)
echo.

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

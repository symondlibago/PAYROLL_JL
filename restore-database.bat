@echo off
setlocal enabledelayedexpansion
title Restore the payroll database

REM ===========================================================================
REM  Puts the payroll database back from one of the files in backups\.
REM
REM  ---------------------------------------------------------------------
REM  IT CANNOT TOUCH THE OTHER DATABASES
REM  ---------------------------------------------------------------------
REM  start-payroll.bat writes its dumps with mysqldump --databases payroll,
REM  which names the database inside the file itself. Every statement in there
REM  is scoped to that one database, so feeding it back in physically cannot
REM  write to eduenroll_db, dole, benoya or anything else. This script also
REM  shows you which database the chosen file names, before it does anything.
REM
REM  A safety copy of the CURRENT payroll database is taken first, so even
REM  restoring the wrong file is undoable.
REM ===========================================================================

cd /d "%~dp0"

set "XAMPP=C:\xampp"
set "MYSQL_BIN=%XAMPP%\mysql\bin"
set "BACKUP_DIR=%~dp0backups"

echo.
echo  ===========================================================
echo   RESTORE THE PAYROLL DATABASE
echo  ===========================================================
echo.

if not exist "%MYSQL_BIN%\mysql.exe" (
    echo  [X] XAMPP was not found at %XAMPP%.
    echo.
    pause
    exit /b 1
)

tasklist /fi "imagename eq mysqld.exe" 2>nul | find /i "mysqld.exe" >nul
if errorlevel 1 (
    echo  [X] MySQL is not running. Start it first - run start-payroll.bat,
    echo      or press Start next to MySQL in the XAMPP Control Panel.
    echo.
    pause
    exit /b 1
)

REM --- Credentials ----------------------------------------------------------
set "DB_USER=root"
set "DB_PASS="
for /f "tokens=2 delims==" %%v in ('findstr /b /c:"DB_USERNAME=" "backend\.env" 2^>nul') do set "DB_USER=%%v"
for /f "tokens=2 delims==" %%v in ('findstr /b /c:"DB_PASSWORD=" "backend\.env" 2^>nul') do set "DB_PASS=%%v"
set "PWARG="
if defined DB_PASS set "PWARG=-p%DB_PASS%"

REM --- Pick a backup --------------------------------------------------------
if not exist "%BACKUP_DIR%\*.sql" (
    echo  [X] There are no backups in backups\ yet.
    echo      One is written every time you run start-payroll.bat.
    echo.
    pause
    exit /b 1
)

echo   Backups available, newest first:
echo.
set "N=0"
for /f "delims=" %%f in ('dir /b /o-d "%BACKUP_DIR%\*.sql" 2^>nul') do (
    set /a N+=1
    set "FILE[!N!]=%%f"
    for %%s in ("%BACKUP_DIR%\%%f") do set /a "KB=%%~zs/1024"
    echo      !N!^)  %%f   ^(!KB! KB^)
)
echo.

set "PICK="
set /p PICK=  Which number? (or press Enter to cancel):
if not defined PICK goto :cancelled

set "CHOSEN=!FILE[%PICK%]!"
if not defined CHOSEN (
    echo.
    echo  [X] "%PICK%" is not one of the numbers above.
    echo.
    pause
    exit /b 1
)

set "CHOSEN_PATH=%BACKUP_DIR%\!CHOSEN!"

REM --- Show which database the file will write to ---------------------------
REM  Read out of the file rather than assumed, so you can see for yourself
REM  that nothing else is in range before you confirm.
set "TARGET="
for /f "tokens=2 delims=`" %%d in ('findstr /b /c:"CREATE DATABASE" "!CHOSEN_PATH!" 2^>nul') do set "TARGET=%%d"
if not defined TARGET (
    for /f "tokens=2 delims=`" %%d in ('findstr /b /c:"USE " "!CHOSEN_PATH!" 2^>nul') do set "TARGET=%%d"
)
if not defined TARGET (
    echo.
    echo  [X] Could not work out which database !CHOSEN! is for.
    echo      It may not be a mysqldump file. Stopping, to be safe.
    echo.
    pause
    exit /b 1
)

echo.
echo  ===========================================================
echo   File:      !CHOSEN!
echo   Writes to: !TARGET!      ^<-- and nothing else
echo.
echo   The current contents of "!TARGET!" will be replaced by the
echo   contents of that file. Everything saved since it was taken
echo   will be gone.
echo.
echo   A safety copy of "!TARGET!" as it is right now will be made
echo   first, so this is undoable.
echo  ===========================================================
echo.
set "GO="
set /p GO=  Type RESTORE to go ahead, or press Enter to cancel:
if /i not "!GO!"=="RESTORE" goto :cancelled
echo.

REM --- Safety copy of the current state -------------------------------------
for /f %%t in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd_HHmmss"') do set "STAMP=%%t"
set "SAFETY=%BACKUP_DIR%\!TARGET!-before-restore-!STAMP!.sql"

echo  [..] Taking a safety copy of the current !TARGET!...
"%MYSQL_BIN%\mysqldump.exe" -h 127.0.0.1 -P 3306 -u !DB_USER! !PWARG! --single-transaction --routines --events --databases !TARGET! > "!SAFETY!" 2>nul
if errorlevel 1 (
    del "!SAFETY!" >nul 2>&1
    echo.
    echo  [X] The safety copy failed, so the restore has been stopped.
    echo      Nothing was changed.
    echo.
    pause
    exit /b 1
)
echo  [ok] Saved as !TARGET!-before-restore-!STAMP!.sql

REM --- Restore --------------------------------------------------------------
echo  [..] Restoring !CHOSEN!...
"%MYSQL_BIN%\mysql.exe" -h 127.0.0.1 -P 3306 -u !DB_USER! !PWARG! < "!CHOSEN_PATH!"
if errorlevel 1 (
    echo.
    echo  [X] The restore reported an error.
    echo      To go back to how it was a minute ago, run this script again
    echo      and pick !TARGET!-before-restore-!STAMP!.sql
    echo.
    pause
    exit /b 1
)

echo.
echo  ===========================================================
echo   Done. "!TARGET!" has been restored from !CHOSEN!
echo.
echo   The other databases on this server were not touched.
echo   Changed your mind? Run this again and pick
echo   !TARGET!-before-restore-!STAMP!.sql
echo  ===========================================================
echo.
pause
exit /b 0

:cancelled
echo.
echo   Cancelled. Nothing was changed.
echo.
pause
exit /b 0

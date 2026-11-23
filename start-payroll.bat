@echo off
setlocal enabledelayedexpansion
title Payroll System

REM ===========================================================================
REM  PAYROLL SYSTEM  --  starts the database, Apache, the API and the web app,
REM  all from this one window.
REM
REM  ---------------------------------------------------------------------
REM  SAFE FOR THE OTHER PROJECTS ON THIS PC
REM  ---------------------------------------------------------------------
REM  This XAMPP MySQL is shared. eduenroll_db, dole, benoya, vc_tabulation,
REM  matria_marine_db and the rest live on the same server as `payroll`, so
REM  this script only ever STARTS things and never stops them:
REM
REM    - MySQL already running   ->  left completely alone.
REM    - MySQL not running       ->  started with XAMPP's own bin\my.ini,
REM                                  which brings every database up together,
REM                                  exactly as the Control Panel does.
REM    - Closing this window     ->  cannot take MySQL or Apache down, so it
REM                                  can never interrupt another project.
REM
REM  The only database touched is the payroll one, and only to read a copy of
REM  it into backups\.
REM
REM  Ctrl+C stops the payroll system. MySQL and Apache keep running.
REM ===========================================================================

cd /d "%~dp0"

REM --- Settings -------------------------------------------------------------
REM  Apache is only here for phpMyAdmin. The payroll system does not use it:
REM  `php artisan serve` is its web server. Set this to 0 on a slow PC and
REM  save roughly 80 MB of memory.
set "START_APACHE=1"

REM  A dump of the payroll database into backups\ each time you start. It is
REM  about 1 MB and takes a second. This is the thing that turns "the data
REM  folder is corrupt" from an afternoon into a minute.
set "BACKUP_ON_START=1"
set "KEEP_BACKUPS=10"

set "XAMPP=C:\xampp"
set "MYSQL_BIN=%XAMPP%\mysql\bin"
set "APACHE_BIN=%XAMPP%\apache\bin"
set "BACKUP_DIR=%~dp0backups"

echo.
echo  ===========================================================
echo   PAYROLL SYSTEM
echo  ===========================================================
echo.

REM --- Check the things that have to be installed ---------------------------
if not exist "%MYSQL_BIN%\mysqld.exe" (
    echo  [X] XAMPP was not found at %XAMPP%.
    echo      If it is somewhere else, open this file in Notepad and change
    echo      the XAMPP line near the top.
    echo.
    pause
    exit /b 1
)

where php >nul 2>&1
if errorlevel 1 (
    echo  [X] PHP was not found.
    echo      Add C:\xampp\php to the Windows PATH, then reopen this window.
    echo.
    pause
    exit /b 1
)

where pnpm >nul 2>&1
if errorlevel 1 (
    echo  [X] pnpm was not found.
    echo      Install Node.js, then run:  npm install -g pnpm
    echo.
    pause
    exit /b 1
)

if not exist "backend\.env" (
    echo  [X] backend\.env is missing.
    echo      Copy backend\.env.example to backend\.env, set the database
    echo      details, then run:  cd backend ^&^& php artisan key:generate
    echo.
    pause
    exit /b 1
)

if not exist "frontend\node_modules" (
    echo  [!] Frontend packages are not installed. Installing now, one moment...
    echo.
    pushd frontend
    call pnpm install
    popd
    echo.
)

REM --- Database -------------------------------------------------------------
tasklist /fi "imagename eq mysqld.exe" 2>nul | find /i "mysqld.exe" >nul
if not errorlevel 1 (
    echo  [ok] MySQL is already running - left alone.
    goto :mysql_ready
)

REM  Prefer the Windows service if install-services.bat has been run: Windows
REM  then shuts it down properly when the PC restarts, instead of killing it.
sc query mysql >nul 2>&1
if not errorlevel 1 (
    echo  [..] Starting the MySQL service...
    net start mysql >nul 2>&1
    goto :mysql_wait
)

echo  [..] Starting MySQL...
REM  Hidden and detached, in its own process, so that Ctrl+C in this window -
REM  or closing it - cannot kill the database out from under another project.
powershell -NoProfile -Command "Start-Process -FilePath '%MYSQL_BIN%\mysqld.exe' -ArgumentList '--defaults-file=%MYSQL_BIN%\my.ini' -WindowStyle Hidden"

:mysql_wait
echo       waiting for it to accept connections...
call :wait_port 3306 45
if errorlevel 1 goto :mysql_failed
echo  [ok] MySQL is up.

:mysql_ready

REM --- Apache ---------------------------------------------------------------
REM  Not needed by the payroll system. Started because phpMyAdmin is useful to
REM  have, and never treated as fatal if it will not come up.
if not "%START_APACHE%"=="1" goto :apache_done

tasklist /fi "imagename eq httpd.exe" 2>nul | find /i "httpd.exe" >nul
if not errorlevel 1 (
    echo  [ok] Apache is already running - left alone.
    goto :apache_done
)

sc query Apache2.4 >nul 2>&1
if not errorlevel 1 (
    echo  [..] Starting the Apache service...
    net start Apache2.4 >nul 2>&1
    goto :apache_done
)

echo  [..] Starting Apache...
powershell -NoProfile -Command "Start-Process -FilePath '%APACHE_BIN%\httpd.exe' -WindowStyle Hidden"
call :wait_port 80 15
if errorlevel 1 (
    echo  [!] Apache did not start - something else may be using port 80.
    echo      The payroll system does not need it, so carrying on.
    echo      ^(phpMyAdmin will not be available this session.^)
)

:apache_done

REM --- Backup of the payroll database ---------------------------------------
if not "%BACKUP_ON_START%"=="1" goto :backup_done

REM  Read the connection details from .env rather than assuming root with no
REM  password, so this keeps working if the database credentials change.
set "DB_NAME=payroll"
set "DB_USER=root"
set "DB_PASS="
for /f "tokens=2 delims==" %%v in ('findstr /b /c:"DB_DATABASE=" "backend\.env" 2^>nul') do set "DB_NAME=%%v"
for /f "tokens=2 delims==" %%v in ('findstr /b /c:"DB_USERNAME=" "backend\.env" 2^>nul') do set "DB_USER=%%v"
for /f "tokens=2 delims==" %%v in ('findstr /b /c:"DB_PASSWORD=" "backend\.env" 2^>nul') do set "DB_PASS=%%v"
set "PWARG="
if defined DB_PASS set "PWARG=-p%DB_PASS%"

if not exist "%BACKUP_DIR%" mkdir "%BACKUP_DIR%" >nul 2>&1

for /f %%t in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd_HHmm"') do set "STAMP=%%t"
set "DUMP=%BACKUP_DIR%\!DB_NAME!-!STAMP!.sql"

REM  --databases names the one database inside the file itself, so a restore
REM  from it can only ever write to that database and cannot reach the others.
REM  --single-transaction takes a consistent copy without locking anybody out.
"%MYSQL_BIN%\mysqldump.exe" -h 127.0.0.1 -P 3306 -u !DB_USER! !PWARG! --single-transaction --routines --events --databases !DB_NAME! > "!DUMP!" 2>"%TEMP%\payroll_dump_err.txt"

if errorlevel 1 (
    echo  [!] Could not back up the !DB_NAME! database:
    type "%TEMP%\payroll_dump_err.txt"
    del "!DUMP!" >nul 2>&1
    echo      Carrying on - this does not stop the system.
) else (
    for %%f in ("!DUMP!") do set "DUMPKB=%%~zf"
    set /a DUMPKB=!DUMPKB!/1024
    echo  [ok] Backed up !DB_NAME! ^(!DUMPKB! KB^) to backups\
    powershell -NoProfile -Command "Get-ChildItem '%BACKUP_DIR%\*.sql' | Sort-Object LastWriteTime -Descending | Select-Object -Skip %KEEP_BACKUPS% | Remove-Item -Force" >nul 2>&1
)
del "%TEMP%\payroll_dump_err.txt" >nul 2>&1

:backup_done

REM --- Work out this computer's address on the network -----------------------
REM  Done in PowerShell rather than by parsing ipconfig: a PC with Wi-Fi,
REM  Ethernet and a couple of virtual adapters reports several addresses, and
REM  only the one with the lowest interface metric is reachable by others.
set "IP="
powershell -NoProfile -Command "(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -ne '127.0.0.1' -and $_.PrefixOrigin -ne 'WellKnown' -and $_.InterfaceAlias -notmatch 'Loopback|vEthernet|VirtualBox|VMware|Hyper-V' } | Sort-Object InterfaceMetric | Select-Object -First 1).IPAddress" > "%TEMP%\payroll_ip.txt" 2>nul
set /p IP=<"%TEMP%\payroll_ip.txt"
del "%TEMP%\payroll_ip.txt" >nul 2>&1

echo.
echo  ===========================================================
echo   Once it says VITE ready below, open:
echo.
echo     On this computer:   http://localhost:5173
if defined IP (
    echo     From other PCs:     http://!IP!:5173
    echo.
    echo   Share that second address with the office. Run this script
    echo   again to check it if the router gives this PC a new address.
) else (
    echo     From other PCs:     address not detected - run ipconfig
)
echo.
echo   Keep this window open. Ctrl+C stops the payroll system;
echo   MySQL and Apache stay up for your other projects.
echo  ===========================================================
echo.

REM --- Run the API and the web app in this window ----------------------------
REM  `concurrently` runs the two side by side with [api] and [web] labels and,
REM  because of its -k flag, shuts both down together on Ctrl+C. Launching
REM  them as two separate background processes instead would leave the PHP
REM  server orphaned and still holding port 8000 after this window closed.
cd frontend
call pnpm run start

echo.
echo  The payroll system has stopped. MySQL and Apache are still running.
pause
exit /b 0

REM ===========================================================================
REM  Failure path and helpers
REM ===========================================================================

:mysql_failed
echo.
echo  [X] MySQL did not come up within 45 seconds.
echo.
echo      The last few lines of C:\xampp\mysql\data\mysql_error.log:
echo      -------------------------------------------------------
powershell -NoProfile -Command "if (Test-Path 'C:\xampp\mysql\data\mysql_error.log') { Get-Content 'C:\xampp\mysql\data\mysql_error.log' -Tail 12 | ForEach-Object { '      ' + $_ } }"
echo      -------------------------------------------------------
echo.
echo      If it mentions corruption or recovery, restore-database.bat will
echo      put the payroll database back from the newest file in backups\.
echo.
pause
exit /b 1

:wait_port
REM  %1 = port, %2 = how many seconds to wait. Returns 0 as soon as it answers.
REM  One PowerShell process runs the whole loop; starting a new one per attempt
REM  is noticeably slow on a low-spec PC.
powershell -NoProfile -Command "$end=(Get-Date).AddSeconds(%2); while((Get-Date) -lt $end){ try{ $c=New-Object Net.Sockets.TcpClient; $c.Connect('127.0.0.1',%1); $c.Close(); exit 0 } catch { Start-Sleep -Milliseconds 400 } }; exit 1"
exit /b %errorlevel%

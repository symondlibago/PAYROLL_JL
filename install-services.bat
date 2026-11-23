@echo off
setlocal enabledelayedexpansion
title Install MySQL and Apache as Windows services

REM ===========================================================================
REM  RUN ONCE, AS ADMINISTRATOR.
REM  Right-click this file and choose "Run as administrator".
REM
REM  Registers the XAMPP MySQL and Apache already on this PC as Windows
REM  services. This is the fix for the MySQL data folder getting corrupted.
REM
REM  ---------------------------------------------------------------------
REM  WHY IT MATTERS
REM  ---------------------------------------------------------------------
REM  Started from the XAMPP Control Panel, mysqld.exe is an ordinary program,
REM  and Windows KILLS ordinary programs at shutdown rather than asking them
REM  to close. InnoDB then has to replay its redo log the next morning --
REM  that is the "InnoDB: Starting crash recovery" filling mysql_error.log --
REM  and the day a replay does not come out clean is the day the data folder
REM  has to be rebuilt by hand. A service is asked to stop, and is given the
REM  time to flush its pages first.
REM
REM  ---------------------------------------------------------------------
REM  WHAT THIS DOES NOT DO  (it cannot reach the other projects on this PC)
REM  ---------------------------------------------------------------------
REM    - No database is read, written or moved. payroll, eduenroll_db, dole,
REM      benoya, vc_tabulation and the rest are left exactly as they are and
REM      keep answering on 127.0.0.1:3306 with the same credentials.
REM    - my.ini, the port, the passwords and the data folder are unchanged.
REM    - It does NOT create C:\Windows\my.ini. XAMPP's own
REM      mysql_installservice.bat does, and that file is global -- it would
REM      apply to every MySQL on this machine. This script passes
REM      --defaults-file instead and leaves C:\Windows alone.
REM    - It changes only HOW mysqld.exe and httpd.exe get launched.
REM
REM  Afterwards the XAMPP Control Panel still works. MySQL and Apache simply
REM  show with the service box ticked, and they start with Windows -- which
REM  means fewer clicks in the morning for the other systems too.
REM
REM  Reversible at any time with uninstall-services.bat.
REM ===========================================================================

cd /d "%~dp0"

set "XAMPP=C:\xampp"
set "MYSQL_BIN=%XAMPP%\mysql\bin"
set "APACHE_DIR=%XAMPP%\apache"

echo.
echo  ===========================================================
echo   INSTALL MYSQL AND APACHE AS WINDOWS SERVICES
echo  ===========================================================
echo.

REM --- Must be elevated: registering a service is a machine-wide change -----
net session >nul 2>&1
if errorlevel 1 (
    echo  [X] This needs administrator rights.
    echo.
    echo      Close this window, right-click install-services.bat and
    echo      choose "Run as administrator".
    echo.
    pause
    exit /b 1
)

if not exist "%MYSQL_BIN%\mysqld.exe" (
    echo  [X] XAMPP was not found at %XAMPP%.
    echo.
    pause
    exit /b 1
)

echo   This will:
echo.
echo     1. Cleanly shut down the MySQL that is running now
echo     2. Register it as the Windows service "mysql", set to start
echo        automatically with Windows
echo     3. Start it again
echo     4. Do the same for Apache as "Apache2.4"
echo.
echo   No database is touched. my.ini, the port, the passwords and the
echo   data folder are all left alone.
echo.
echo   MySQL will be unavailable for about ten seconds in step 1-3.
echo   Anything connected right now - the enrollment system, a phpMyAdmin
echo   tab - will drop and reconnect. Do this when nobody is mid-save.
echo.
set "GO="
set /p GO=  Type YES to continue, or press Enter to cancel:
if /i not "!GO!"=="YES" (
    echo.
    echo   Cancelled. Nothing was changed.
    echo.
    pause
    exit /b 0
)
echo.

REM --- Read the credentials from .env so a clean shutdown is possible -------
set "DB_USER=root"
set "DB_PASS="
for /f "tokens=2 delims==" %%v in ('findstr /b /c:"DB_USERNAME=" "backend\.env" 2^>nul') do set "DB_USER=%%v"
for /f "tokens=2 delims==" %%v in ('findstr /b /c:"DB_PASSWORD=" "backend\.env" 2^>nul') do set "DB_PASS=%%v"
set "PWARG="
if defined DB_PASS set "PWARG=-p%DB_PASS%"

REM ===========================================================================
REM  MySQL
REM ===========================================================================
echo  --- MySQL ---------------------------------------------------

sc query mysql >nul 2>&1
if not errorlevel 1 (
    echo  [ok] A "mysql" service already exists - nothing to install.
    goto :mysql_configure
)

tasklist /fi "imagename eq mysqld.exe" 2>nul | find /i "mysqld.exe" >nul
if errorlevel 1 goto :mysql_install

echo  [..] Shutting the running MySQL down cleanly...
REM  mysqladmin shutdown is the polite request this whole script exists to
REM  make possible: InnoDB flushes its buffer pool and writes a clean
REM  checkpoint. Killing the process here would cause the very corruption
REM  we are trying to prevent.
"%MYSQL_BIN%\mysqladmin.exe" -h 127.0.0.1 -P 3306 -u !DB_USER! !PWARG! shutdown
if errorlevel 1 (
    echo.
    echo  [X] Could not shut MySQL down cleanly.
    echo      Stop MySQL from the XAMPP Control Panel first, then run this
    echo      again. Nothing has been changed.
    echo.
    pause
    exit /b 1
)

call :wait_port_closed 3306 30
if errorlevel 1 (
    echo  [X] MySQL is still holding port 3306. Nothing has been changed.
    echo.
    pause
    exit /b 1
)
echo  [ok] Stopped cleanly.

:mysql_install
echo  [..] Registering the service...
REM  --defaults-file points at the my.ini XAMPP already uses, so the service
REM  reads the identical configuration the Control Panel was giving it.
"%MYSQL_BIN%\mysqld.exe" --install mysql --defaults-file="%MYSQL_BIN%\my.ini"
if errorlevel 1 (
    echo  [X] Registering the service failed. Nothing has been changed.
    echo.
    pause
    exit /b 1
)

:mysql_configure
sc config mysql start= auto >nul
echo  [..] Starting the service...
net start mysql >nul 2>&1
call :wait_port 3306 45
if errorlevel 1 (
    echo  [X] The service did not come up on port 3306.
    echo      Last lines of mysql_error.log:
    powershell -NoProfile -Command "if (Test-Path 'C:\xampp\mysql\data\mysql_error.log') { Get-Content 'C:\xampp\mysql\data\mysql_error.log' -Tail 12 | ForEach-Object { '      ' + $_ } }"
    echo.
    echo      To undo: uninstall-services.bat
    echo.
    pause
    exit /b 1
)
echo  [ok] MySQL is running as a service and will start with Windows.
echo.

REM ===========================================================================
REM  Apache
REM ===========================================================================
echo  --- Apache --------------------------------------------------

sc query Apache2.4 >nul 2>&1
if not errorlevel 1 (
    echo  [ok] An "Apache2.4" service already exists - nothing to install.
    goto :apache_configure
)

tasklist /fi "imagename eq httpd.exe" 2>nul | find /i "httpd.exe" >nul
if errorlevel 1 goto :apache_install

echo  [..] Stopping the running Apache...
REM  Apache keeps no state on disk that a restart can damage, so stopping it
REM  outright is safe -- unlike MySQL above, which had to be asked nicely.
taskkill /im httpd.exe /f >nul 2>&1
call :wait_port_closed 80 15 >nul

:apache_install
echo  [..] Registering the service...
REM  Run from the apache folder, the way XAMPP's own installer does, so httpd
REM  resolves its ServerRoot and conf\httpd.conf exactly as it always has.
pushd "%APACHE_DIR%"
bin\httpd.exe -k install -n "Apache2.4" >nul 2>&1
popd

:apache_configure
sc config Apache2.4 start= auto >nul 2>&1
echo  [..] Starting the service...
net start Apache2.4 >nul 2>&1
call :wait_port 80 20
if errorlevel 1 (
    echo  [!] Apache did not come up on port 80 - something else may be
    echo      using it. The payroll system does not need Apache, so this
    echo      is not a problem; only phpMyAdmin is affected.
) else (
    echo  [ok] Apache is running as a service and will start with Windows.
)

echo.
echo  ===========================================================
echo   DONE
echo.
echo   From now on MySQL and Apache start with the PC, and Windows
echo   shuts them down properly - so no more crash recovery and no
echo   more rebuilding the data folder by hand.
echo.
echo   You can still use the XAMPP Control Panel; MySQL and Apache
echo   will simply show with the service box ticked.
echo.
echo   To undo all of this: uninstall-services.bat
echo  ===========================================================
echo.
pause
exit /b 0

REM ===========================================================================
REM  Helpers
REM ===========================================================================

:wait_port
REM  %1 = port, %2 = seconds. Returns 0 as soon as the port answers.
powershell -NoProfile -Command "$end=(Get-Date).AddSeconds(%2); while((Get-Date) -lt $end){ try{ $c=New-Object Net.Sockets.TcpClient; $c.Connect('127.0.0.1',%1); $c.Close(); exit 0 } catch { Start-Sleep -Milliseconds 400 } }; exit 1"
exit /b %errorlevel%

:wait_port_closed
REM  %1 = port, %2 = seconds. Returns 0 once nothing is listening any more.
powershell -NoProfile -Command "$end=(Get-Date).AddSeconds(%2); while((Get-Date) -lt $end){ try{ $c=New-Object Net.Sockets.TcpClient; $c.Connect('127.0.0.1',%1); $c.Close(); Start-Sleep -Milliseconds 400 } catch { exit 0 } }; exit 1"
exit /b %errorlevel%

@echo off
setlocal enabledelayedexpansion
title Remove the MySQL and Apache Windows services

REM ===========================================================================
REM  RUN AS ADMINISTRATOR.
REM  Right-click this file and choose "Run as administrator".
REM
REM  Undoes install-services.bat completely: MySQL and Apache go back to being
REM  ordinary programs that the XAMPP Control Panel starts and stops.
REM
REM  No database is touched. Removing a service unregisters it from Windows;
REM  it does not uninstall MySQL, delete anything in the data folder, or alter
REM  my.ini. Every database is exactly where it was.
REM
REM  Worth knowing before you do: without the service, Windows goes back to
REM  killing mysqld.exe at shutdown instead of asking it to close, which is
REM  what causes "InnoDB: Starting crash recovery" and, eventually, a data
REM  folder that has to be rebuilt by hand.
REM ===========================================================================

cd /d "%~dp0"

set "XAMPP=C:\xampp"
set "MYSQL_BIN=%XAMPP%\mysql\bin"
set "APACHE_DIR=%XAMPP%\apache"

echo.
echo  ===========================================================
echo   REMOVE THE MYSQL AND APACHE SERVICES
echo  ===========================================================
echo.

net session >nul 2>&1
if errorlevel 1 (
    echo  [X] This needs administrator rights.
    echo.
    echo      Close this window, right-click uninstall-services.bat and
    echo      choose "Run as administrator".
    echo.
    pause
    exit /b 1
)

echo   MySQL and Apache will stop, be unregistered as services, and then
echo   be started again as ordinary programs so nothing is left down.
echo.
echo   No database is deleted or modified.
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

REM --- MySQL ----------------------------------------------------------------
sc query mysql >nul 2>&1
if errorlevel 1 (
    echo  [ok] There is no "mysql" service - nothing to remove.
    goto :apache
)

echo  [..] Stopping the MySQL service...
REM  net stop asks the service to close, so InnoDB still gets to flush
REM  cleanly on the way out. This is the last clean shutdown it gets.
net stop mysql >nul 2>&1
call :wait_port_closed 3306 30 >nul

echo  [..] Unregistering it...
"%MYSQL_BIN%\mysqld.exe" --remove mysql
if errorlevel 1 (
    sc delete mysql >nul 2>&1
)
echo  [ok] Removed.

echo  [..] Starting MySQL again as an ordinary program...
powershell -NoProfile -Command "Start-Process -FilePath '%MYSQL_BIN%\mysqld.exe' -ArgumentList '--defaults-file=%MYSQL_BIN%\my.ini' -WindowStyle Hidden"
call :wait_port 3306 45
if errorlevel 1 (
    echo  [!] It did not come back up. Open the XAMPP Control Panel and
    echo      press Start next to MySQL.
) else (
    echo  [ok] MySQL is running again. All databases are back.
)
echo.

:apache
REM --- Apache ---------------------------------------------------------------
sc query Apache2.4 >nul 2>&1
if errorlevel 1 (
    echo  [ok] There is no "Apache2.4" service - nothing to remove.
    goto :done
)

echo  [..] Stopping and unregistering Apache...
net stop Apache2.4 >nul 2>&1
pushd "%APACHE_DIR%"
bin\httpd.exe -k uninstall -n "Apache2.4" >nul 2>&1
popd
sc query Apache2.4 >nul 2>&1
if not errorlevel 1 sc delete Apache2.4 >nul 2>&1
echo  [ok] Removed.

echo  [..] Starting Apache again as an ordinary program...
powershell -NoProfile -Command "Start-Process -FilePath '%APACHE_DIR%\bin\httpd.exe' -WindowStyle Hidden"
call :wait_port 80 20 >nul
echo  [ok] Done.

:done
echo.
echo  ===========================================================
echo   Back to how it was. Start MySQL and Apache from the XAMPP
echo   Control Panel as before - start-payroll.bat will also start
echo   them for you if they are not already running.
echo  ===========================================================
echo.
pause
exit /b 0

REM ===========================================================================
REM  Helpers
REM ===========================================================================

:wait_port
powershell -NoProfile -Command "$end=(Get-Date).AddSeconds(%2); while((Get-Date) -lt $end){ try{ $c=New-Object Net.Sockets.TcpClient; $c.Connect('127.0.0.1',%1); $c.Close(); exit 0 } catch { Start-Sleep -Milliseconds 400 } }; exit 1"
exit /b %errorlevel%

:wait_port_closed
powershell -NoProfile -Command "$end=(Get-Date).AddSeconds(%2); while((Get-Date) -lt $end){ try{ $c=New-Object Net.Sockets.TcpClient; $c.Connect('127.0.0.1',%1); $c.Close(); Start-Sleep -Milliseconds 400 } catch { exit 0 } }; exit 1"
exit /b %errorlevel%

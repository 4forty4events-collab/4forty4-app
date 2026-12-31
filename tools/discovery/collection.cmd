@echo off
rem Purday collection:  collection.cmd status, pause, resume, disable, enable, install or remove.  Double-click for a menu.
setlocal
cd /d "%~dp0"
set "PS=powershell -NoProfile -ExecutionPolicy Bypass -File startup.ps1"
set "DO=%~1"
if not "%DO%"=="" goto %DO%
set "MENU=1"
echo.
echo   1  Status       2  Pause       3  Resume       4  Disable completely       5  Enable again
echo.
choice /c 12345 /n /m "Choose 1 to 5: "
if errorlevel 5 goto enable
if errorlevel 4 goto disable
if errorlevel 3 goto resume
if errorlevel 2 goto pause
:status
%PS% show
if exist data\STOP echo Paused.
type data\national\status.md
goto end
:pause
echo paused> data\STOP
echo Paused. It finishes the area it is on, then stops. It stays paused after a restart.
goto end
:resume
if exist data\STOP del data\STOP
%PS% run
goto end
:disable
echo disabled> data\STOP
%PS% disable
goto end
:enable
if exist data\STOP del data\STOP
%PS% enable
%PS% run
goto end
:install
if exist data\STOP del data\STOP
%PS% install
%PS% run
goto end
:remove
echo removed> data\STOP
%PS% remove
:end
if defined MENU pause

@echo off
rem Keeps the national collection running on its own. Close this window, or create data\STOP, to stop it.
cd /d "%~dp0"
title Purday collection
if exist data\STOP del data\STOP
node --no-warnings supervise.mjs
pause

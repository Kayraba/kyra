@echo off
rem Double-click to try the Kyra DEMO: a sample farm in a separate database.
rem Your real Kyra is not touched. Close this window to stop the demo.
title Kyra DEMO
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js is not installed.
  echo   Install the LTS version from https://nodejs.org and then double-click this file again.
  echo.
  pause
  exit /b 1
)
node scripts\launch.mjs demo
if errorlevel 1 (
  echo.
  pause
  exit /b 1
)

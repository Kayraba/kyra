@echo off
rem Double-click to start Kyra (your real farm). Close this window to stop Kyra.
title Kyra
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
node scripts\launch.mjs app
if errorlevel 1 (
  echo.
  pause
  exit /b 1
)

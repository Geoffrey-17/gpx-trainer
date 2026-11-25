@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title GPX Trainer - cyclisme indoor

set "NODE="
if exist "runtime\node.exe" set "NODE=runtime\node.exe"
if not defined NODE (
  where node >nul 2>nul
  if not errorlevel 1 set "NODE=node"
)

if not defined NODE (
  echo.
  echo   Premiere utilisation : telechargement du moteur Node.js, une seule fois...
  echo.
  if not exist "runtime" mkdir runtime
  curl -L --fail -o "runtime\node.zip" "https://nodejs.org/dist/v22.12.0/node-v22.12.0-win-x64.zip"
  if errorlevel 1 goto :fail
  tar -xf "runtime\node.zip" -C runtime
  if exist "runtime\node-v22.12.0-win-x64\node.exe" move /y "runtime\node-v22.12.0-win-x64\node.exe" "runtime\node.exe" >nul
  del /q "runtime\node.zip" >nul 2>nul
  if exist "runtime\node.exe" set "NODE=runtime\node.exe"
)
if not defined NODE goto :fail

echo.
echo   GPX Trainer demarre. L'application s'ouvre dans votre navigateur.
echo   Gardez cette fenetre ouverte pendant la seance.
echo.
"%NODE%" server.js
echo.
echo   Application arretee.
pause
exit /b 0

:fail
echo.
echo   Impossible de preparer Node.js automatiquement.
echo   Installez-le depuis https://nodejs.org/fr  (version LTS), puis relancez ce fichier.
echo.
pause
exit /b 1

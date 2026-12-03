@echo off
title Roleta Buffet
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js nao encontrado. Instale a versao LTS em https://nodejs.org e rode de novo.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Instalando dependencias, so na primeira vez...
  call npm install
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

echo Abrindo http://localhost:3737 ...
start "" /b cmd /c "timeout /t 5 /nobreak >nul & start http://localhost:3737"
call npm start
pause

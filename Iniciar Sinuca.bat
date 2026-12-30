@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Instale o Node.js em https://nodejs.org e tente de novo. & pause & exit /b)
if not exist node_modules\ws call npm install
powershell -NoProfile -WindowStyle Hidden -Command "Start-Process node -ArgumentList 'server.js','--hidden' -WindowStyle Hidden"

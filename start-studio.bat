@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ==========================================
echo   PDF Motion Studio 시작 중...
echo   브라우저에서 http://localhost:3030 으로 접속하세요.
echo ==========================================
start "" http://localhost:3030
npm.cmd run dev

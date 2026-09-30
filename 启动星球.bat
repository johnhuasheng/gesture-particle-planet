@echo off
title Particle Planet
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0launcher\server.ps1"
if errorlevel 1 pause

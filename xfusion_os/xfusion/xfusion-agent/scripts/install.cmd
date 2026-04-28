@echo off
REM ============================================================================
REM XFusion OS Agent Installer for Windows (CMD wrapper)
REM ============================================================================
REM This batch file launches the PowerShell installer for users running CMD.
REM
REM Usage:
REM   curl -fsSL https://raw.githubusercontent.com/NousResearch/hermes-agent/main/scripts/install.cmd -o install.cmd && install.cmd && del install.cmd
REM
REM Or if you're already in PowerShell, use the direct command instead:
REM   irm https://raw.githubusercontent.com/NousResearch/hermes-agent/main/scripts/install.ps1 | iex
REM ============================================================================

echo.
set "INSTALL_PS1_URL=https://raw.githubusercontent.com/NousResearch/hermes-agent/main/scripts/install.ps1"
if defined XFUSION_INSTALL_PS1_URL set "INSTALL_PS1_URL=%XFUSION_INSTALL_PS1_URL%"

echo  XFusion OS Agent Installer
echo  Launching PowerShell installer...
echo.

powershell -ExecutionPolicy ByPass -NoProfile -Command "irm %INSTALL_PS1_URL% | iex"

if %ERRORLEVEL% NEQ 0 (
    echo.
    echo  Installation failed. Please try running PowerShell directly:
    echo    powershell -ExecutionPolicy ByPass -c "irm %INSTALL_PS1_URL% | iex"
    echo.
    pause
    exit /b 1
)

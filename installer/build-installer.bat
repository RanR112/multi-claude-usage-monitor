
@echo off
setlocal
cd /d "%~dp0"

echo ==========================================
echo   Claude Usage Monitor - Build Installer
echo ==========================================
echo.

echo [1/2] Building Rust Bridge...
cargo build --release --manifest-path "..\bridge\Cargo.toml"

if errorlevel 1 (
    echo.
    echo ERROR: Failed to build Rust Bridge.
    pause
    exit /b 1
)

echo.
echo [2/2] Compiling Installer...

set "ISCC="

if exist "%ProgramFiles(x86)%\Inno Setup 7\ISCC.exe" (
    set "ISCC=%ProgramFiles(x86)%\Inno Setup 7\ISCC.exe"
)

if not defined ISCC if exist "%ProgramFiles%\Inno Setup 7\ISCC.exe" (
    set "ISCC=%ProgramFiles%\Inno Setup 7\ISCC.exe"
)

if not defined ISCC if exist "%LOCALAPPDATA%\Programs\Inno Setup 7\ISCC.exe" (
    set "ISCC=%LOCALAPPDATA%\Programs\Inno Setup 7\ISCC.exe"
)

if not defined ISCC if exist "%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe" (
    set "ISCC=%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
)

if not defined ISCC if exist "%ProgramFiles%\Inno Setup 6\ISCC.exe" (
    set "ISCC=%ProgramFiles%\Inno Setup 6\ISCC.exe"
)

if not defined ISCC if exist "%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe" (
    set "ISCC=%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe"
)

if not defined ISCC (
    echo.
    echo ERROR: Inno Setup 6 or 7 was not found.
    echo Install it from https://jrsoftware.org/isdl.php
    pause
    exit /b 1
)

"%ISCC%" setup.iss

if errorlevel 1 (
    echo.
    echo ERROR: Failed to compile installer.
    pause
    exit /b 1
)

echo.
echo ==========================================
echo   BUILD SUCCESSFUL
echo ==========================================
echo.
echo Output: installer\output\ClaudeUsageBridge-Setup.exe
echo.

pause

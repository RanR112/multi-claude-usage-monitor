@echo off
setlocal
cd /d "%~dp0"

echo [1/2] Build bridge (release)...
cargo build --release --manifest-path "..\bridge\Cargo.toml"
if errorlevel 1 (
    echo Build bridge gagal.
    pause
    exit /b 1
)

echo [2/2] Compile installer dengan Inno Setup...
set "ISCC=%ProgramFiles(x86)%\Inno Setup 7\ISCC.exe"
if not exist "%ISCC%" set "ISCC=%ProgramFiles%\Inno Setup 7\ISCC.exe"
if not exist "%ISCC%" set "ISCC=%LOCALAPPDATA%\Programs\Inno Setup 7\ISCC.exe"
if not exist "%ISCC%" (
    echo Inno Setup 7 tidak ditemukan. Install dari https://jrsoftware.org/isdl.php
    pause
    exit /b 1
)

"%ISCC%" setup.iss
if errorlevel 1 (
    echo Compile installer gagal.
    pause
    exit /b 1
)

echo.
echo Selesai: installer\output\ClaudeUsageBridge-Setup.exe
pause
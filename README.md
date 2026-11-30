
# Claude Usage Monitor

A Windows usage monitor for Claude accounts, featuring a taskbar indicator powered by Windhawk.

## Installation

### 1. Download the Extension

Download or clone this repository:

```bash
git clone https://github.com/RanR112/multi-claude-usage-monitor.git
```

Alternatively, download the repository as a ZIP file and extract it.

### 2. Install the Chrome Extension

1. Open Chrome and navigate to `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select the `extension` folder from this repository.
5. Copy the Extension ID displayed below the extension name.

### 3. Install Claude Usage Bridge

1. Open the [Releases](https://github.com/RanR112/multi-claude-usage-monitor/releases) page.
2. Download the latest `ClaudeUsageBridge-Setup.exe`.
3. Run the installer.
4. Follow the installation instructions.
5. Enter the Extension ID copied in the previous step.

**Important:** You do not need to install Rust, Cargo, Visual Studio, or any development tools. The bridge executable is already compiled and included in the installer.

### 4. Configure the Extension

1. Open the Claude Usage Monitor extension settings.
2. Set your Profile ID (e.g. `account-1`).
3. Open [Claude](https://claude.ai) while signed in.
4. Open the extension popup and click Refresh.

### 5. Install the Windhawk Mod

1. Open Windhawk.
2. Create a new mod.
3. Copy the contents of `windhawk-mod/claude-usage-monitor.wh.cpp`.
4. Paste the code into the Windhawk editor.
5. Click **Compile Mod**.

The Claude usage indicator should now appear on your Windows taskbar.

---

## Building from Source

This section is intended for developers who want to build the bridge and installer themselves.

### Requirements

- Rust toolchain
- Inno Setup 6 or 7
- Windows

### Build

Run:

```bat
installer\build-installer.bat
```

The compiled installer will be generated at:

```text
installer/output/ClaudeUsageBridge-Setup.exe
```

### Automated Builds

GitHub Actions automatically builds the Windows installer when changes are pushed to the `main` branch.

The generated installer can be downloaded from the workflow's Artifacts section.

To publish a GitHub Release, push a version tag:

```bash
git tag v1.0.0
git push origin v1.0.0
```

GitHub Actions will build the installer and attach it to the corresponding Release.

---

## License

See the repository for license information.

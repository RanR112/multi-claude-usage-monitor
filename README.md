
# Claude Usage Monitor

A Windows usage monitor for Claude accounts, featuring a taskbar indicator powered by Windhawk.

### Usage Bar on Claude Chat

Displays Claude's session and weekly usage directly within the Claude chat interface, allowing you to monitor your limits without opening the extension.

![Usage Bar on Claude Chat](https://i.imgur.com/OLFfS1f.png)

### Usage Popup Extension

View usage statistics for all configured Claude accounts through the Chrome extension popup, with support for both dark and light themes.

Darkmode
![Usage Popup Extension - Darkmode](https://i.imgur.com/P3ZloL4.png)

Lightmode
![Usage Popup Extension - Lightmode](https://i.imgur.com/VPFUw7t.png)

### Taskbar Indicator

Shows the session and weekly usage of up to 3 accounts on the Windows taskbar.

![Taskbar Indicator](https://i.imgur.com/DoPyqnq.png)

### Usage Popup

Provides detailed usage information for your configured accounts,
including session usage, weekly usage, and reset times.

![Usage Popup](https://i.imgur.com/4Y3zGtd.png)

## Installation

### 1. Download the Release Files

1. Open the [Releases](https://github.com/RanR112/multi-claude-usage-monitor/releases) page.
2. From the latest release, download:
   - `ClaudeUsageBridge-Setup.exe`
   - `ClaudeUsageMonitor-Extension.zip`
   - `ClaudeUsageMonitor-Windhawk-Mod.zip`
3. Extract `ClaudeUsageMonitor-Extension.zip` to a folder on your computer.

### 2. Install the Chrome Extension

1. Open Chrome and navigate to `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select the extracted extension folder (the folder that contains `manifest.json`).
5. Copy the Extension ID displayed below the extension name.

### 3. Install Claude Usage Bridge

1. Run the `ClaudeUsageBridge-Setup.exe` downloaded in step 1.
2. Follow the installation instructions.
3. Enter the Extension ID copied in the previous step.

**Important:** You do not need to install Rust, Cargo, Visual Studio, or any development tools. The bridge executable is already compiled and included in the installer.

### 4. Configure the Extension

1. Open the Claude Usage Monitor extension settings.
2. Set your Profile ID (e.g. `account-1`).
3. Open [Claude](https://claude.ai) while signed in.
4. Open the extension popup and click Refresh.

### 5. Install the Windhawk Mod

1. Open Windhawk.
2. Open the **Explore** tab in Windhawk and search for **Claude Usage Monitor** in the mod list.
3. If the mod appears, click **Install**.
4. If the mod does not appear in the list, create a new mod:
   1. Click **Create New Mod**.
   2. Extract `ClaudeUsageMonitor-Windhawk-Mod.zip`, then open `claude-usage-monitor.wh.cpp` (or use the `windhawk-mod` folder if you cloned the repository).
   3. Copy the entire code into the Windhawk editor.
   4. Click **Compile Mod**.

The Claude usage indicator should now appear on your Windows taskbar.

The indicator is positioned at the **Dock left margin** offset (in DIPs, default `100`) from the left edge of the taskbar, so it is not attached to the Start button. On a taskbar with the default centered alignment it sits in the empty area left of the icons; on a left-aligned taskbar you may need to increase the margin so it does not cover the Start, Search or app buttons. You can change it in the mod settings in Windhawk.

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

GitHub Actions automatically builds the Windows installer, the extension package, and the Windhawk mod package when changes are pushed to the `main` branch.

The generated packages can be downloaded from the workflow's Artifacts section.

To publish a GitHub Release, push a version tag:

```bash
git tag v1.0.0
git push origin v1.0.0
```

GitHub Actions will build the packages and attach them to the corresponding Release.

---

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.

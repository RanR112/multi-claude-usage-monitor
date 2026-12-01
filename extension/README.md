# Claude Usage Monitor (extension)

A clean MV3 rebuild of the browser extension in `vendor/claude-monitor-browser-extension/`.
It keeps the old extension's usage metrics (sparklines, pace marker, forecasts,
messages-left estimate, notifications, history export) with a Swiss-editorial
dashboard: a numeric session hero, a dark weekly band, a compact model ledger,
and an Auto/Light/Dark theme switch. It adds one local integration: a profile ID
for the Rust native-messaging bridge that feeds the Windows widget.

No dependencies, no framework, no build step. Load it unpacked.

## Files

| Path | Responsibility |
| --- | --- |
| `manifest.json` | MV3 manifest: worker, popup, options, icons, permissions. |
| `background.js` | Service worker: polling, refresh flow, message routing, badge/history/bridge orchestration. |
| `lib/constants.js` | Shared constants (intervals, thresholds, endpoint paths, native host name). |
| `lib/store.js` | Promise wrappers over `chrome.storage.local`. |
| `lib/strings.js` | English copy for the popup, settings, welcome page and alerts. |
| `lib/format.js` | Date, duration and currency formatting (`en-US`). |
| `lib/plan.js` | Plan label and per-model sub-cap derivation from the org payload. |
| `lib/usage.js` | API payload → stored shape, normalization, sanitization, stream settlement. |
| `lib/api.js` | `fetch` with cookies, org resolution, org switching. |
| `lib/extras.js` | Credits, prepaid balance and daily routine budget reads (30 min cache). |
| `lib/stream.js` | Validates limit windows relayed from claude.ai replies; message estimate. |
| `lib/history.js` | Local history sampling (10 min floor, 30-day retention). |
| `lib/forecast.js` | "At this pace: limit at ~…" from history samples. |
| `lib/badge.js` | Toolbar badge and tooltip. |
| `lib/notify.js` | Threshold alerts and reset alarms. |
| `lib/pagescripts.js` | Registers/unregisters the optional claude.ai content scripts. |
| `lib/native.js` | Sends one snapshot to the native bridge, with `chromeEmail`. |
| `theme.css` | Shared light/dark design tokens, reset, focus states and button primitives. |
| `theme.js` | Auto/Light/Dark theme resolution, persistence and cross-page sync. |
| `popup.html` / `popup.css` / `popup.js` | The popup: session hero, weekly band, model ledger, sparklines, pace. |
| `options.html` / `options.css` / `options.js` | Notifications, thresholds, on-page bar, bridge profile, history/export. |
| `welcome.html` / `welcome.js` | First-install page: bridge profile ID, default `account-1`. |
| `page/stream.js` | MAIN-world reader for limits attached to claude.ai replies. |
| `page/bar.js` | Optional on-page usage strip / floating pill. |
| `icons/` | 16/32/48/128 px icons. |
| `native-host/` | Template native-messaging host manifest. |
| `tests/bridge-contract.mjs` | Real contract test against the Rust bridge. |

## Load unpacked

1. Open `chrome://extensions`, enable **Developer mode**.
2. **Load unpacked** → select this `extension/` folder.
3. On first install, a **Welcome** tab opens. Set the bridge **Profile ID**
   (default `account-1`) and save.
4. Note the extension ID (needed for the native bridge).
5. Open the extension's **Settings** to grant notifications and, optionally,
   the on-page bar.

If the extension was already loaded before, reloading it counts as an update
and does not reopen Welcome. Open `chrome-extension://<id>/welcome.html`
manually, or remove and load it unpacked again.

## Permissions and why

| Permission | Why |
| --- | --- |
| `storage` | Store the last snapshot, settings, history and alert state locally. |
| `alarms` | Poll on an interval and schedule reset notifications. |
| `nativeMessaging` | Talk to the local Rust bridge; nothing leaves the PC. |
| `identity`, `identity.email` | Read the signed-in Chrome profile email for the bridge snapshot. |
| `optional: notifications` | Threshold and reset alerts, requested only when enabled. |
| `optional: scripting` + `optional_host: https://claude.ai/*` | The optional on-page bar and reply-limit reader, requested only when enabled. |
| `host: https://claude.ai/api/...` | Read the user's own Claude usage with their existing cookies. |
| `host: https://claude.ai/v1/code/routines/run-budget` | Read the daily routine budget shown on the usage page. |

There is no analytics, telemetry or third-party network call. The only network
destinations are `claude.ai` and the local native host.

## Native bridge (Windows widget)

The extension sends:

```json
{
  "type": "snapshot",
  "profile_id": "account-1",
  "snapshot": { "...": "stored usage snapshot", "chromeEmail": "you@example.com" }
}
```

The bridge validates the frame, writes
`%LOCALAPPDATA%\Claude Usage Monitor\usage.db` and
`%LOCALAPPDATA%\Claude Usage Monitor\{profile_id}.json`, and replies with
`{ "ok": true, "message": "Snapshot saved", "profile_id": "account-1" }`.

### Register the host

1. Build the bridge (already built in this repo):
   `cargo build --release --manifest-path bridge/Cargo.toml`
2. Copy `native-host/com.claude_usage_bridge.json` somewhere permanent and
   make sure `allowed_origins` contains the ID from `chrome://extensions`
   (`chrome-extension://<id>/`).
3. Register it for the current user (PowerShell):

```powershell
$manifest = "C:\path\to\com.claude_usage_bridge.json"
$key = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\com.claude_usage_bridge"
New-Item -Path $key -Force | Out-Null
Set-ItemProperty -Path $key -Name "(Default)" -Value $manifest
```

The `path` in the JSON must point at
`bridge\target\release\claude-usage-bridge.exe` (absolute path, double
backslashes in JSON).

### Profile ID

The widget reads `account-1.json`, `account-2.json` and `account-3.json`. Set
the extension's **Profile ID** in Settings to one of those (default
`account-1`). The value must match `^[A-Za-z0-9_-]{1,64}$`, the same rule the
bridge enforces.

## Metrics

The popup keeps the old figures and thresholds:

- Session (5-hour) and weekly (7-day) percentages, reset countdowns.
- Per-model weekly caps: Fable 5, Opus, Sonnet, Claude Design.
- Extra usage credits: used / limit, percent, balance, reset.
- Daily routine runs: `used / limit`.
- Pace marker: where the bar would be at an even pace to the reset.
- Forecast: "At this pace: limit at ~HH:MM" from the last hour (session) or
  day (weekly) of history.
- Messages left: estimated from the last replies (at least 5, rising at least
  3 points).
- Sparklines: session (5 h window), weekly (7 d window), spend (this month).
- Badge: session %, or the fullest weekly cap when it is at/over the warning
  threshold (`W…`), gray when stale/signed out.
- Alerts: warning and critical thresholds, once per reset window, plus a reset
  alert after crossing the warning threshold.

Colour thresholds are `<50` green, `<80` yellow, `>=80` red. The Windows
widget has its own `60/85` thresholds; that mismatch is intentional and lives
outside this extension.

## Manual test

1. Sign in to `https://claude.ai` in Chrome.
2. Open the popup: plan badge, session hero, weekly band, reset countdowns.
3. Wait for a refresh (or click refresh): the footer timestamp updates.
4. Open Settings: thresholds save, test notification appears (after granting).
5. Enable the on-page bar: open `https://claude.ai`, the strip appears above
   the composer. Send a message on the Free plan; the popup fills in after the
   reply.
6. On first install, the welcome tab opens with Profile ID `account-1`; save it
   or change it to `account-2`/`account-3`. The popup's only display control is
   the Auto/Light/Dark theme switch; the editorial layout, trend line and pace
   marker stay on. The theme follows the OS in Auto and is shared by the popup,
   settings page and welcome page.
7. History: wait for a second sample, export JSON/CSV, clear history.
8. Bridge: set Profile ID to `account-1`, trigger a refresh, then check
   `%LOCALAPPDATA%\Claude Usage Monitor\account-1.json`.

### Contract test

```powershell
node extension/tests/bridge-contract.mjs
```

It redirects `LOCALAPPDATA` into `extension/tests/tmp/`, sends real frames to
`bridge/target/release/claude-usage-bridge.exe`, and checks the stored JSON,
`chromeEmail`, `lastUpdated`, profile separation, and invalid frames.

## Known limitations

- Visual rendering of the popup and settings page was checked headlessly at
  400 px and at 320/390/620/900 px in both light and dark themes. The live
  extension still needs a manual pass in Chrome for real account data,
  permissions and native-bridge behavior.
- The Free-plan path depends on claude.ai's reply format; if Anthropic changes
  it, the page-world reader needs updating.
- The bridge profile ID only changes where the file is written; the widget
  still displays its own account names.
- No `_locales` and no Firefox manifest: this build is English-only and
  Chromium-only.

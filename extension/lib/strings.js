// English copy, taken verbatim from the old extension's
// _locales/en/messages.json. The new build is English-only, so this module
// replaces chrome.i18n; placeholders use the same $P1$... form.
//
// page/bar.js is a classic content script and cannot import this module, so it
// carries the small subset it needs. Keep the two in sync.

export const STRINGS = {
    // Header / menu
    intervalTitle: "Auto-refresh interval",
    displayOptions: "Display options",
    metrics: "Metrics",
    selectAll: "Select all",
    deselectAll: "Deselect all",
    menuDesign: "Design",
    menuTheme: "Theme",
    layoutClassic: "Classic",
    layoutClassicDesc: "Original design",
    layoutMixed: "Mixed",
    layoutMixedDesc: "Rings + list",
    layoutGrid: "Grid",
    layoutGridDesc: "Cards with rings",
    layoutList: "List",
    layoutListDesc: "Compact rows",
    trendLine: "Trend line",
    trendWaiting: "Not enough history yet",
    trendWaitingFor: "$P1$: not enough history yet",
    paceMarker: "Pace marker",
    themeAria: "$P1$ theme",
    settingsHistory: "Settings and history",
    refreshTitle: "Refresh usage data",
    orgSelectTitle: "Claude organization shown",

    // Dashboard sections and metrics
    auto: "Auto",
    currentSession: "Current Session",
    weeklyAll: "Weekly · all models",
    weeklyIncludes: "Includes Fable 5, Opus, Sonnet & Haiku",
    subcapNote: "Per-model caps reset with the weekly window",
    dailyRoutineRuns: "Daily routine runs",
    extraCredits: "Extra credits",
    routineRuns: "Routine runs",
    sessionWindow: "5-hour window",
    remaining: "Remaining",
    resets: "Resets",
    model: "Model",
    modelLimits: "Model limits",
    utilization: "Utilization",
    used: "Used",
    daily: "Daily",
    statusNormal: "Normal",
    statusElevated: "Elevated",
    statusCritical: "Critical",
    statusAtLimit: "At limit",
    statusUnknown: "No reading",
    fableWeekly: "Fable 5 weekly",
    opusWeekly: "Opus weekly",
    sonnetWeekly: "Sonnet weekly",
    sparkSession: "Session",
    sparkWeekly: "Weekly",
    sparkSpent: "Spent this month",
    sparkRange: "$P1$: $P2$ to $P3$",
    notYetUsed: "Not yet used",
    weeklyLimitLbl: "Weekly limit",
    resetTimeUnknown: "Reset time unknown",
    resetDayUnknown: "Reset day unknown",
    balance: "Balance $P1$",
    resetsMonthly: "Resets monthly",
    resetsDaily: "Resets daily",
    spendLimitMonthly: "Monthly spend limit reached",
    spendLimitOrg: "Spend limit reached (org level)",
    spendLimit: "Spend limit reached",

    // Time
    resettingSoon: "Resetting soon",
    resetsIn: "Resets in $P1$",
    durDH: "$P1$d $P2$h",
    durHM: "$P1$h $P2$m",
    durH: "$P1$h",
    durM: "$P1$m",
    justUpdated: "Just updated",
    updatedAgo: "Updated $P1$ ago",
    updatedAt: "Updated $P1$",
    neverUpdated: "Never updated",
    noDataCaptured: "No data captured yet",
    lastUpdateNow: "Last update just now",
    lastUpdateAgo: "Last update $P1$ ago",
    lastUpdateAt: "Last update $P1$",
    intervalOpt: "$P1$m",

    // Banners and empty states
    signedOutStale: "Signed out: data is stale",
    lastUpdateUnknown: "Last update unknown",
    signIn: "Sign in →",
    couldntRefresh: "Couldn't refresh: data is stale",
    retry: "Retry",
    freeTitle: "See your Free plan limits",
    freeTextOff:
        "Claude's usage page is closed on the Free plan, but every reply still carries your limits. Turn on the bar on claude.ai and they show up here after your next message.",
    freeTextOn:
        "The bar on claude.ai is on. Send a message there and your limits show up here.",
    turnOn: "Turn on",
    openClaude: "Open claude.ai",
    emptySignedOutTitle: "Sign in to claude.ai",
    emptySignedOutText:
        "Claude Monitor reads your limits through your claude.ai login. Sign in, then open this popup again.",
    emptyOrgTitle: "No Claude organization found for this account",
    emptyOrgText:
        "Sign in to claude.ai with the account you chat with, then retry.",
    emptyFailTitle: "Couldn't read your usage yet",
    emptyLoading: "Reading your usage from claude.ai…",
    somethingWrong: "Something wrong?",
    openUsagePage: "Open usage page",
    opensClaudeTab: "Opens claude.ai in a new tab",

    // Refresh errors
    errAuth: "Refresh failed: sign in to claude.ai",
    errOrg: "Refresh failed: no organization found",
    errFree: "Free plan: updates after each message",
    errRejected: "Refresh failed: unexpected reply from claude.ai",
    errUnreachable: "Refresh failed: claude.ai unreachable",

    // Forecast / messages / pace
    forecastLine: "At this pace: limit at ~$P1$ (resets $P2$)",
    forecastAt: "At this pace: limit at ~$P1$",
    msgsLeft: "≈ $P1$ msgs left",
    msgsLeftTitle:
        "Estimated from your last $P1$ messages; varies with model and length",
    paceEven: "Even pace to the reset: $P1$% by now",
    paceAhead: "Ahead of an even pace ($P1$% by now)",
    paceWithin: "Within an even pace ($P1$% by now)",

    // On-page bar
    barBrandTitle:
        "Claude Monitor (browser extension, not by Anthropic): click for details",
    barTitle: "$P1$: $P2$% used",
    barTitleReset: "$P1$: $P2$% used, resets in $P3$",
    barStale: "stale",
    barFreeWaiting: "Your Free plan limits appear after your next message",
    barNotLoaded: "Usage not loaded yet",
    barAria: "Claude usage",
    tipResetsAt: "$P1$: $P2$% used, resets $P3$",
    tipSignIn: "Sign in to claude.ai to refresh",
    tipFreeBarOff: "Turn on the bar to see your Free plan limits",
    barForecastShort: "limit ~$P1$",
    barPillHide: "Hide until the page reloads",

    // Notifications
    nbSession: "Claude session",
    nbWeekly: "Claude weekly limit",
    nbFable: "Fable 5 weekly cap",
    nbOpus: "Opus weekly cap",
    nbSonnet: "Sonnet weekly cap",
    nbDesign: "Claude Design weekly cap",
    notifTitle: "$P1$ at $P2$%",
    almostResets: "Almost at the limit, resets in $P1$",
    almostLimit: "Almost at the limit",
    approaching: "Approaching the limit",
    notifResetTitle: "Claude session reset",
    notifResetBody: "Your Claude session is back to 0%.",
    notifResetWeeklyTitle: "$P1$ reset",
    notifResetWeeklyBody: "It's back to 0%.",

    // Options page
    optTitle: "Claude Monitor: Settings",
    settingsEyebrow: "Claude Monitor / Settings",
    settingsTitle: "Settings",
    settingsIntro: "Alerts, integrations, and local history.",
    localOnly: "Local only",
    optNotifications: "Notifications",
    optAlertMe: "Alert me when usage crosses a threshold",
    optNotifHint:
        "Alerts appear as Chrome notifications. The first alert asks for permission.",
    optTestLabel: "Test delivery",
    optTestHint:
        "Send a sample alert to confirm Chrome notifications are working.",
    optThresholds: "Usage thresholds",
    optWarn: "Warning threshold",
    optWarnHint: "The usage level that triggers a warning alert.",
    optCrit: "Critical threshold",
    optCritHint: "The usage level that triggers a critical alert.",
    optNotifHintReset:
        "Applies to the session, weekly and per-model caps. Each alert fires once per reset window, and once more when one of them resets after crossing the warning threshold.",
    optSendTest: "Send test notification",
    optOnClaude: "On claude.ai",
    optIntegration: "Claude.ai integration",
    optIntegrationDesc: "Optional usage bar on claude.ai.",
    optShowBar: "Show a usage bar above the chat box",
    optBarHint:
        "Off by default. Turning it on adds the scripting permission (Chrome already grants claude.ai through the usage endpoints). The bar extracts only the usage figures Claude attaches to each reply; it never stores or sends your messages. On the Free plan this is the only place your limits appear.",
    optHistory: "History",
    optUsageHistory: "Usage history",
    optHistoryDesc: "Local samples, retention, and export.",
    optKeepFor: "Keep history for",
    optDays: "$P1$ days",
    optSnapshots: "Stored snapshots",
    optHistoryHint:
        "Usage, paid spend and prepaid balance are recorded locally on every successful refresh, roughly once every 10 minutes. The history is stored only in this browser. In the export, a missing value stays empty: it means the data was unavailable, not zero.",
    optData: "Data export & management",
    optDataDesc: "Export or clear the samples stored in this browser.",
    optExport: "Export history",
    optExportHint: "Download every stored sample as JSON or CSV.",
    optClear: "Clear stored history",
    optClearHint:
        "Removes all samples from this browser. This cannot be undone.",
    optDataHint:
        "A missing value in an export means the reading was unavailable, not zero.",
    optExportJson: "Export JSON",
    optExportCsv: "Export CSV",
    optClearHistory: "Clear history",
    stPermDenied: "Permission denied",
    stSaved: "Saved",
    stHistoryCleared: "History cleared",
    stNoHistory: "No history yet",
    stExported: "Exported",
    testSuffix: "(test)",

    // New in this build: the native bridge profile.
    optBridge: "Windows widget bridge",
    optBridgeDesc: "Write this profile's snapshot to the local bridge.",
    optBridgeProfile: "Profile ID",
    optBridgeHint:
        "The extension writes this profile's snapshot to the local Rust bridge. The Windows widget reads account-1.json, account-2.json and account-3.json, so use account-1, account-2 or account-3. Nothing is sent anywhere except the bridge running on this PC.",
    optBridgeInvalid: "Use 1-64 letters, digits, '-' or '_'",

    // Welcome page (first install)
    welcomeTitle: "Welcome to Claude Monitor",
    welcomeIntro:
        "Choose the profile this browser writes to. The Windows widget reads account-1, account-2 and account-3.",
    welcomeProfile: "Profile ID",
    welcomeProfileHint:
        "Use account-1, account-2 or account-3. Letters, digits, '-' and '_' only. You can change this later in Settings.",
    welcomeSave: "Save and finish",
    welcomeSaved: "Saved. You can close this tab.",
    welcomeInvalid: "Use 1-64 letters, digits, '-' or '_'",
};

const PLACEHOLDER = /\$P(\d+)\$/g;

export function t(key, ...subs) {
    const text = STRINGS[key] ?? key;
    return text.replace(PLACEHOLDER, (_m, n) => {
        const value = subs[Number(n) - 1];
        return value === undefined ? `$${n}` : String(value);
    });
}

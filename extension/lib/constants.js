// Values shared by the service worker and the extension pages.
// Nothing here is a secret; the extension never stores credentials.

export const API_BASE = "https://claude.ai/api";
export const ALARM_NAME = "claude-usage-poll";

export const POLL_MIN = 5;
export const POLL_FLOOR = 2;
export const POLL_MAX = 60;

export const ORG_ID_TTL_MS = 24 * 60 * 60 * 1000;
export const AUTH_BACKOFF_MAX = 6;
export const FETCH_FAIL_STALE = 2;
export const PLAN_SCHEMA = 3;

export const ROUTINE_BUDGET_URL =
    "https://claude.ai/v1/code/routines/run-budget";
export const ROUTINE_BETA = "ccr-triggers-2026-01-30";
export const ANTHROPIC_VERSION = "2023-06-01";

export const EXTRAS_TTL_MS = 30 * 60 * 1000;
export const EXTRAS_FORCED_GAP_MS = 60 * 1000;
export const AUTO_REFRESH_GAP_MS = 60 * 1000;

export const NATIVE_HOST_NAME = "com.randy.claude_usage_bridge";
export const DEFAULT_PROFILE_ID = "account-1";

export const CLAUDE_PAGES = "https://claude.ai/*";
export const PAGE_BAR_REQUEST_TTL_MS = 2 * 60 * 1000;

export const STREAM_REFRESH_GAP_MS = 20 * 1000;
export const STREAM_MAX_RESET_AHEAD_MS = 8 * 24 * 60 * 60 * 1000;
export const STREAM_VERDICT_MAX_AGE_MS = 60 * 60 * 1000;

export const MSG_LOG_MAX = 20;
export const MSG_EST_MIN_COUNT = 5;
export const MSG_EST_MIN_DELTA = 0.03;

export const SAME_WINDOW_MS = 60 * 1000;

export const HISTORY_KEY = "usageHistory";
export const HISTORY_MIN_GAP_MS = 10 * 60 * 1000;
export const HISTORY_MAX_SAMPLES = 5000;
export const HISTORY_DEFAULT_DAYS = 30;
export const HISTORY_MAX_DAYS = 30;
export const HISTORY_BUCKETS = [
    "session",
    "weekly",
    "fable",
    "opus",
    "sonnet",
    "design",
];

export const FORECAST_MIN_RISE = 3;
export const FORECAST_MAX_AGE_MS = 30 * 60 * 1000;
export const FORECAST_SPANS = {
    session: { span: 60 * 60 * 1000, minSpan: 30 * 60 * 1000 },
    weekly: { span: 24 * 60 * 60 * 1000, minSpan: 6 * 60 * 60 * 1000 },
};

export const NOTIF_DEFAULTS = { enabled: true, warnAt: 80, critAt: 95 };

export const NOTIF_BUCKETS = [
    ["session", "nbSession"],
    ["weekly", "nbWeekly"],
    ["fable", "nbFable"],
    ["opus", "nbOpus"],
    ["sonnet", "nbSonnet"],
    ["design", "nbDesign"],
];

export const RESET_ALARM = "reset-session";
export const WEEKLY_RESET_ALARM = "reset-weekly:";
export const RESET_ALARM_DELAY_MS = 60 * 1000;
export const RESET_ALARM_LATE_MS = 10 * 60 * 1000;

export const PACE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const PACE_FROM = 25;

// Extension-side display thresholds (the Windows widget has its own 60/85).
export const COLOR_GREEN_BELOW = 50;
export const COLOR_YELLOW_BELOW = 80;

export const BADGE_COLORS = {
    green: "#22c55e",
    yellow: "#f59e0b",
    red: "#ef4444",
    gray: "#555555",
};

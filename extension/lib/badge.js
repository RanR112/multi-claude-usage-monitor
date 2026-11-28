import {
    BADGE_COLORS,
    COLOR_GREEN_BELOW,
    COLOR_YELLOW_BELOW,
    PACE_FROM,
    PACE_WEEK_MS,
} from "./constants.js";
import { get } from "./store.js";
import { t } from "./strings.js";
import {
    formatClock,
    formatResetAt,
    formatTimeUntil,
} from "./format.js";
import { badgePct, fullestWeekly } from "./usage.js";
import { shownForecast } from "./forecast.js";
import { getNotifSettings } from "./notify.js";
import { pageBarGranted } from "./pagescripts.js";

const BADGE_NAME = chrome.runtime.getManifest().action.default_title;

// The badge shows the session, unless a weekly cap has reached the user's
// warning threshold and is fuller than the session. With no session figure at
// all (verified Ultra accounts have no 5-hour limit) the fullest weekly window
// stands in, W prefix included.
export async function updateBadge(data) {
    const pct = badgePct(data, "session");
    const weekly = fullestWeekly(data);
    const { warnAt } = await getNotifSettings();
    const { forecast } = await get("forecast");
    const pace = shownForecast(
        forecast,
        pct === null ? "weekly" : "session",
        data,
    );
    const weeklyLeads = Boolean(
        weekly && weekly.pct >= warnAt && weekly.pct > (pct ?? -1),
    );

    chrome.action.setTitle({
        title: badgeTitle(
            data,
            pct,
            weekly,
            pace,
            weeklyLeads,
            weeklyPaceLine(weekly),
        ),
    });

    if (weeklyLeads) {
        chrome.action.setBadgeText({ text: `W${Math.round(weekly.pct)}` });
        chrome.action.setBadgeBackgroundColor({ color: BADGE_COLORS.red });
        return;
    }

    const shown = pct ?? weekly?.pct ?? null;
    if (shown === null) {
        chrome.action.setBadgeText({ text: "?" });
        chrome.action.setBadgeBackgroundColor({ color: BADGE_COLORS.gray });
        return;
    }

    chrome.action.setBadgeText({
        text: pct === null ? `W${Math.round(shown)}` : `${Math.round(shown)}%`,
    });

    let color;
    if (shown < COLOR_GREEN_BELOW) color = BADGE_COLORS.green;
    else if (shown < COLOR_YELLOW_BELOW) color = BADGE_COLORS.yellow;
    else color = BADGE_COLORS.red;
    chrome.action.setBadgeBackgroundColor({ color });
}

// Where the weekly window stands against an even pace, as the popup's hover
// says it: from a quarter of the week on, ahead or within, point by point.
export function weeklyPaceLine(weekly) {
    const reset = Number(weekly?.resetTime);
    const now = Date.now();
    if (
        !weekly ||
        !(weekly.pct < 100) ||
        !Number.isFinite(reset) ||
        reset <= now
    )
        return null;
    const even = (1 - (reset - now) / PACE_WEEK_MS) * 100;
    if (!(even >= PACE_FROM)) return null;
    const by = Math.round(even);
    return t(weekly.pct > by ? "paceAhead" : "paceWithin", by);
}

// One line per window, then the name. The weekly line comes first when the
// badge shows it: a spent weekly limit read second, under a session at 92%,
// looked like room left.
function badgeTitle(
    data,
    sessionPct,
    weekly,
    pace,
    weeklyLeads = false,
    weeklyPace = null,
) {
    const sessionLines = [];
    const weeklyLines = [];
    const paceLine = pace
        ? t("forecastLine", formatClock(pace.eta), formatClock(pace.reset))
        : null;
    if (sessionPct !== null) {
        const pct = Math.round(sessionPct);
        const resetsIn = formatTimeUntil(data.session.resetTime);
        sessionLines.push(
            resetsIn
                ? t("barTitleReset", t("nbSession"), pct, resetsIn)
                : t("barTitle", t("nbSession"), pct),
        );
        if (paceLine) sessionLines.push(paceLine);
    }
    if (weekly) {
        const pct = Math.round(weekly.pct);
        const resetsAt = formatResetAt(weekly.resetTime);
        weeklyLines.push(
            resetsAt
                ? t("tipResetsAt", t(weekly.label), pct, resetsAt)
                : t("barTitle", t(weekly.label), pct),
        );
        if (paceLine && sessionPct === null) weeklyLines.push(paceLine);
        else if (weeklyPace) weeklyLines.push(weeklyPace);
    }
    const lines = weeklyLeads
        ? [...weeklyLines, ...sessionLines]
        : [...sessionLines, ...weeklyLines];
    lines.push(BADGE_NAME);
    return lines.join("\n");
}

// Gray out the badge while auth is failing, so a stale percentage isn't
// mistaken for live data. The text (last known %) stays readable.
export function markBadgeStale() {
    chrome.action.setBadgeBackgroundColor({ color: BADGE_COLORS.gray });
}

export function markBadgeSignedOut() {
    markBadgeStale();
    chrome.action.setTitle({ title: `${t("tipSignIn")}\n${BADGE_NAME}` });
}

// Free plan with nothing read yet: /usage is all null there, and the bar's
// reply reader is the only source.
export async function markBadgeFreeNoData() {
    const { pageBar } = await get("pageBar");
    const barOn = Boolean(pageBar?.enabled) && (await pageBarGranted());
    chrome.action.setBadgeText({ text: "?" });
    chrome.action.setBadgeBackgroundColor({ color: BADGE_COLORS.gray });
    chrome.action.setTitle({
        title: `${t(barOn ? "barFreeWaiting" : "tipFreeBarOff")}\n${BADGE_NAME}`,
    });
}

// The bar toggled while that hint is up: swap the hint without waiting a poll.
export async function refreshFreeHint() {
    try {
        const { claudeUsage, claudePlan, authBackoff } = await get([
            "claudeUsage",
            "claudePlan",
            "authBackoff",
        ]);
        if (
            !claudeUsage &&
            claudePlan?.label === "Free" &&
            !(authBackoff?.fails > 0)
        )
            await markBadgeFreeNoData();
    } catch {
        /* cosmetic */
    }
}

// Exposed for the worker's startup restore.
export { BADGE_NAME };

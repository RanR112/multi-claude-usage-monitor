import {
    NOTIF_BUCKETS,
    NOTIF_DEFAULTS,
    RESET_ALARM,
    RESET_ALARM_DELAY_MS,
    RESET_ALARM_LATE_MS,
    SAME_WINDOW_MS,
    WEEKLY_RESET_ALARM,
} from "./constants.js";
import { get, set } from "./store.js";
import { t } from "./strings.js";
import { formatTimeUntil } from "./format.js";
import { badgePct } from "./usage.js";

// The worker registers its refresh entry point here. notify.js cannot import
// background.js (background imports notify.js), and reset alarms need a read.
let refreshHandler = null;
export function setRefreshHandler(fn) {
    refreshHandler = fn;
}

export function clampThreshold(value, fallback) {
    const num = Math.round(Number(value));
    if (!Number.isFinite(num)) return fallback;
    return Math.min(100, Math.max(1, num));
}

// Settings are written by options.html; re-read on every poll so changes apply
// on the next refresh without messaging.
export async function getNotifSettings() {
    const { notifSettings } = await get("notifSettings");
    const merged = { ...NOTIF_DEFAULTS, ...(notifSettings || {}) };
    const warnAt = clampThreshold(merged.warnAt, NOTIF_DEFAULTS.warnAt);
    const critAt = Math.max(
        warnAt,
        clampThreshold(merged.critAt, NOTIF_DEFAULTS.critAt),
    );
    return { enabled: Boolean(merged.enabled), warnAt, critAt };
}

// Notify on the first crossing of each threshold per reset window. The window
// is identified by its resets_at timestamp; resets_at jitters by up to a
// second, so a reset within SAME_WINDOW_MS is the same window and the stored id
// is kept so drift can't add up across polls.
export async function checkThresholdNotifications(data) {
    const settings = await getNotifSettings();
    if (!settings.enabled) return;
    // `notifications` is optional; if it isn't granted the namespace is absent.
    if (!chrome.notifications) return;

    const { notifState } = await get("notifState");
    const state =
        notifState && typeof notifState === "object" ? notifState : {};
    let dirty = false;

    for (const [key, label] of NOTIF_BUCKETS) {
        const pct = data?.[key]?.percentage;
        if (pct === null || pct === undefined) continue;
        const windowId = data[key].resetTime ?? "no-reset";
        let flags = state[key];
        const same =
            flags &&
            (flags.windowId === windowId ||
                (Number.isFinite(flags.windowId) &&
                    Number.isFinite(windowId) &&
                    Math.abs(flags.windowId - windowId) <= SAME_WINDOW_MS));
        if (!same) {
            flags = { windowId, warned: false, critical: false };
            state[key] = flags;
            dirty = true;
        }
        if (pct >= settings.critAt && !flags.critical) {
            flags.critical = true;
            flags.warned = true; // no late warning after a critical alert
            dirty = true;
            showThresholdNotification(
                key,
                label,
                pct,
                data[key].resetTime,
                true,
            );
        } else if (pct >= settings.warnAt && !flags.warned) {
            flags.warned = true;
            dirty = true;
            showThresholdNotification(
                key,
                label,
                pct,
                data[key].resetTime,
                false,
            );
        }
    }

    if (dirty) await set({ notifState: state });
    await scheduleResetAlarm(data?.session, settings.warnAt);
    await scheduleWeeklyResetAlarms(data, settings.warnAt);
}

// A session, weekly limit or per-model cap that crossed the warning threshold
// gets one more notification a minute after it resets.
async function scheduleResetAlarm(session, warnAt) {
    const pct = session?.percentage;
    const reset = Number(session?.resetTime);
    if (!(pct >= warnAt) || !(reset > Date.now())) return;
    const when = reset + RESET_ALARM_DELAY_MS;
    const existing = await chrome.alarms.get(RESET_ALARM);
    if (existing && Math.abs(existing.scheduledTime - when) <= SAME_WINDOW_MS)
        return;
    chrome.alarms.create(RESET_ALARM, { when });
}

async function scheduleWeeklyResetAlarms(data, warnAt) {
    const now = Date.now();
    const wanted = [];
    for (const [key] of NOTIF_BUCKETS) {
        if (key === "session") continue;
        const pct = data?.[key]?.percentage;
        const reset = Number(data?.[key]?.resetTime);
        if (!(pct >= warnAt) || !(reset > now)) continue;
        const when = reset + RESET_ALARM_DELAY_MS;
        if (wanted.some((w) => Math.abs(w.when - when) <= SAME_WINDOW_MS))
            continue;
        wanted.push({ name: WEEKLY_RESET_ALARM + key, when });
    }
    if (!wanted.length) return;
    const existing = (await chrome.alarms.getAll()).filter((a) =>
        a.name.startsWith(WEEKLY_RESET_ALARM),
    );
    for (const { name, when } of wanted) {
        // Same reset under another name: one alert per reset, named by the
        // weekly limit when it crossed too.
        for (const a of existing) {
            if (
                a.name !== name &&
                Math.abs(a.scheduledTime - when) <= SAME_WINDOW_MS
            )
                chrome.alarms.clear(a.name);
        }
        const same = existing.find((a) => a.name === name);
        if (same && Math.abs(same.scheduledTime - when) <= SAME_WINDOW_MS)
            continue;
        chrome.alarms.create(name, { when });
    }
}

export async function clearResetAlarms() {
    for (const a of await chrome.alarms.getAll()) {
        if (a.name === RESET_ALARM || a.name.startsWith(WEEKLY_RESET_ALARM))
            chrome.alarms.clear(a.name);
    }
}

export async function notifySessionReset(alarm) {
    const settings = await getNotifSettings();
    const late =
        Date.now() - (alarm?.scheduledTime ?? Date.now()) >=
        RESET_ALARM_LATE_MS;
    if (settings.enabled && chrome.notifications && !late) {
        chrome.notifications.create("usage-reset-session", {
            type: "basic",
            iconUrl: "icons/icon128.png",
            title: t("notifResetTitle"),
            message: t("notifResetBody"),
        });
    }
    refreshHandler?.();
}

// The weekly alert is read again first: it says the limit is back, so a window
// still running past the threshold gets no alert.
export async function notifyWeeklyReset(alarm) {
    const key = alarm.name.slice(WEEKLY_RESET_ALARM.length);
    const label = NOTIF_BUCKETS.find(([k]) => k === key)?.[1];
    const late =
        Date.now() - (alarm?.scheduledTime ?? Date.now()) >=
        RESET_ALARM_LATE_MS;
    await refreshHandler?.();
    const settings = await getNotifSettings();
    if (!label || late || !settings.enabled || !chrome.notifications) return;
    const { claudeUsage } = await get("claudeUsage");
    if (
        badgePct(claudeUsage, key) >= settings.warnAt &&
        Number(claudeUsage?.[key]?.resetTime) > Date.now()
    )
        return;
    chrome.notifications.create("usage-reset-weekly", {
        type: "basic",
        iconUrl: "icons/icon128.png",
        title: t("notifResetWeeklyTitle", t(label)),
        message: t("notifResetWeeklyBody"),
    });
}

function showThresholdNotification(key, label, pct, resetTime, critical) {
    const resetsIn = formatTimeUntil(resetTime);
    const message = critical
        ? resetsIn
            ? t("almostResets", resetsIn)
            : t("almostLimit")
        : resetsIn
          ? t("resetsIn", resetsIn)
          : t("approaching");
    chrome.notifications.create(`usage-${key}-${critical ? "crit" : "warn"}`, {
        type: "basic",
        iconUrl: "icons/icon128.png",
        title: t("notifTitle", t(label), Math.round(pct)),
        message,
    });
}

// A click on any usage alert opens the official usage page, or a new chat on
// the Free plan, where that page shows nothing. After a reset the chat is where
// people want to go, whatever the plan.
async function onNotificationClicked(id) {
    if (!id.startsWith("usage-")) return;
    chrome.notifications.clear(id);
    const { claudePlan } = await get("claudePlan");
    const chat =
        id.startsWith("usage-reset-") || claudePlan?.label === "Free";
    const url = chat
        ? "https://claude.ai/new"
        : "https://claude.ai/settings/usage";
    chrome.tabs.create({ url, active: true });
}

// The namespace only exists once `notifications` is granted. A grant while the
// worker is running adds it to this worker too; this listener is attached again
// on the permission event.
export function listenNotificationClicks() {
    const clicked = chrome.notifications?.onClicked;
    if (clicked && !clicked.hasListener(onNotificationClicked))
        clicked.addListener(onNotificationClicked);
}

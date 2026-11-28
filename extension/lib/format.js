import { t } from "./strings.js";

// Dates and numbers are English (en-US) because this build is English-only.
export const LOCALE = "en-US";

export function formatDuration(totalSec) {
    const d = Math.floor(totalSec / 86400);
    const h = Math.floor((totalSec % 86400) / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    if (d > 0) return t("durDH", d, h);
    if (h > 0) return t("durHM", h, m);
    return t("durM", m);
}

export function formatResetDate(epochMs) {
    if (!epochMs) return "";
    const d = new Date(epochMs);
    const weekday = d.toLocaleDateString(LOCALE, { weekday: "short" });
    const month = d.toLocaleDateString(LOCALE, { month: "long" });
    const time = d.toLocaleTimeString(LOCALE, {
        hour: "numeric",
        minute: "2-digit",
    });
    return `${weekday} ${d.getDate()} ${month} ${time}`;
}

export function formatResetTime(epochMs) {
    if (!epochMs) return "";
    return new Date(epochMs).toLocaleTimeString(LOCALE, {
        hour: "numeric",
        minute: "2-digit",
    });
}

// Hour and minute when it falls today; the short weekday in front otherwise.
export function formatClock(epochMs) {
    const d = new Date(epochMs);
    const time = d.toLocaleTimeString(LOCALE, {
        hour: "numeric",
        minute: "2-digit",
    });
    return d.toDateString() === new Date().toDateString()
        ? time
        : `${d.toLocaleDateString(LOCALE, { weekday: "short" })} ${time}`;
}

export function formatTimeUntil(epochMs) {
    if (!epochMs) return null;
    const diff = epochMs - Date.now();
    if (diff <= 0) return t("resettingSoon");
    return t("resetsIn", formatDuration(Math.floor(diff / 1000)));
}

// "Thu 09:00", in the same clock format as the rest of the UI.
export function formatResetAt(epochMs) {
    if (!epochMs || epochMs <= Date.now()) return null;
    const d = new Date(epochMs);
    return `${d.toLocaleDateString(LOCALE, { weekday: "short" })} ${d.toLocaleTimeString(
        LOCALE,
        { hour: "numeric", minute: "2-digit" },
    )}`;
}

// Credits reset on the 1st of each calendar month; the API exposes no reset
// timestamp for them.
export function firstOfNextMonth() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
}

export function formatShortDate(epochMs) {
    const d = new Date(epochMs);
    return `${d.getDate()} ${d.toLocaleDateString(LOCALE, { month: "short" })}`;
}

export function formatCredits(amount, currency) {
    const cur = typeof currency === "string" && currency ? currency : "USD";
    try {
        return new Intl.NumberFormat(LOCALE, {
            style: "currency",
            currency: cur,
            currencyDisplay: "narrowSymbol",
        }).format(amount);
    } catch {
        return `${cur} ${amount.toFixed(2)}`;
    }
}

// { ago } for under a day, { at } beyond it, null for under a minute.
export function readingAge(epochMs) {
    const d = new Date(epochMs);
    const diffMin = Math.round((Date.now() - d) / 60000);
    if (diffMin < 1) return null;
    if (diffMin < 60) return { ago: t("durM", diffMin) };
    const diffH = Math.floor(diffMin / 60);
    if (diffH < 24) return { ago: t("durH", diffH) };
    return {
        at: `${d.toLocaleDateString(LOCALE)} ${d.toLocaleTimeString(LOCALE, {
            hour: "2-digit",
            minute: "2-digit",
        })}`,
    };
}

export function formatTimestamp(epochMs) {
    if (!epochMs) return t("neverUpdated");
    const age = readingAge(epochMs);
    if (!age) return t("justUpdated");
    return age.ago ? t("updatedAgo", age.ago) : t("updatedAt", age.at);
}

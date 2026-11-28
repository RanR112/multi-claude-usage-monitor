import {
    MSG_EST_MIN_COUNT,
    MSG_EST_MIN_DELTA,
    MSG_LOG_MAX,
    SAME_WINDOW_MS,
    STREAM_MAX_RESET_AHEAD_MS,
    STREAM_VERDICT_MAX_AGE_MS,
} from "./constants.js";
import { get, remove, set } from "./store.js";
import { badgePct, normalizePct, weeklySpent } from "./usage.js";

// Validates one window from the page world (which is not trusted with anything
// beyond these numbers). The raw 0-1 utilization rides along only for the
// message estimate; the stored snapshot drops it.
export function parseStreamWindow(incoming) {
    const pct = Number(incoming?.percentage);
    const reset = Number(incoming?.resetTime);
    if (!Number.isFinite(pct) || pct < 0 || !Number.isFinite(reset))
        return null;
    if (
        reset <= Date.now() ||
        reset > Date.now() + STREAM_MAX_RESET_AHEAD_MS
    )
        return null;
    const next = {
        percentage: Math.min(pct, 100),
        resetTime: reset,
        label: null,
    };
    const util = incoming.utilization;
    if (
        typeof util === "number" &&
        Number.isFinite(util) &&
        util >= 0 &&
        util <= 1.5
    )
        next.utilization = util;
    return next;
}

// The reply and the accounting round independently, so a reading can dip by a
// point before it settles. Keep the previous figure in the same window.
export function streamWindow(incoming, previous) {
    const next = parseStreamWindow(incoming);
    if (!next) return null;
    const sameWindow =
        previous &&
        Math.abs((previous.resetTime || 0) - next.resetTime) < 60 * 1000;
    return sameWindow && Number(previous.percentage) > next.percentage
        ? previous
        : next;
}

// Whether the last reply found each window used up. /usage gives whole
// numbers, and its 100 can be a window that still takes messages; a reply's
// figure is 100 only when claude.ai says the window ran out.
export async function rememberStreamVerdict(limits) {
    const verdict = {};
    for (const key of ["session", "weekly"]) {
        const win = parseStreamWindow(limits?.[key]);
        if (win)
            verdict[key] = {
                resetTime: win.resetTime,
                spent: win.percentage >= 100,
                at: Date.now(),
            };
    }
    const { streamVerdict } = await get("streamVerdict");
    if (!verdict.session && !verdict.weekly) return streamVerdict ?? null;
    const merged = { ...streamVerdict, ...verdict };
    await set({ streamVerdict: merged });
    return merged;
}

// The percentage a /usage bucket should show given the last reply's verdict on
// the same window, or null when the verdict doesn't apply.
export function verdictPct(bucket, verdict) {
    const pct = normalizePct(bucket?.percentage);
    if (pct === null || !verdict) return null;
    if (
        !(
            Math.abs(Number(bucket.resetTime) - verdict.resetTime) <=
            SAME_WINDOW_MS
        )
    )
        return null;
    if (verdict.spent) return pct < 100 ? 100 : null;
    if (pct >= 100 && Date.now() - verdict.at <= STREAM_VERDICT_MAX_AGE_MS)
        return 99;
    return null;
}

export async function applyStreamVerdict(data) {
    const { streamVerdict } = await get("streamVerdict");
    for (const key of ["session", "weekly"]) {
        const pct = verdictPct(data?.[key], streamVerdict?.[key]);
        if (pct !== null) data[key].percentage = pct;
    }
}

export function verdictDisagrees(usage, verdict) {
    return ["session", "weekly"].some(
        (key) => verdictPct(usage?.[key], verdict?.[key]) !== null,
    );
}

// Session utilization after each of the last replies in the current window.
// No message content is involved: a time, a fraction and a frame hash.
export async function logStreamMessage(session, eventKey, reply) {
    if (reply === false || !session) return;
    const u = Number.isFinite(session.utilization)
        ? session.utilization
        : session.percentage / 100;
    const { msgLog } = await get("msgLog");
    let log =
        msgLog && Array.isArray(msgLog.entries) && Number.isFinite(msgLog.reset)
            ? msgLog
            : null;
    if (!log || Math.abs(session.resetTime - log.reset) > SAME_WINDOW_MS) {
        log = { reset: session.resetTime, entries: [] };
    }
    // The same event seen from a second tab, or by a reopened stream.
    if (eventKey && log.entries.some((e) => e.k === eventKey)) return;
    log.entries.push({ t: Date.now(), u, k: eventKey });
    await set({
        msgLog: { reset: log.reset, entries: log.entries.slice(-MSG_LOG_MAX) },
    });
}

// Average cost per reply across the log, counting replies that didn't move the
// figure (dropping them inflates the cost and undercounts what's left).
export async function updateMsgEstimate(data) {
    const { msgLog, claudeUsage } = await get(["msgLog", "claudeUsage"]);
    const usage = data || claudeUsage;
    const entries = Array.isArray(msgLog?.entries) ? msgLog.entries : [];
    const count = entries.length;
    const reset = Number(usage?.session?.resetTime);
    let estimate = null;
    if (
        count >= MSG_EST_MIN_COUNT &&
        reset > Date.now() &&
        Math.abs(reset - msgLog.reset) <= SAME_WINDOW_MS &&
        !weeklySpent(usage)
    ) {
        const last = Number(entries[count - 1].u);
        const delta = last - Number(entries[0].u);
        if (delta >= MSG_EST_MIN_DELTA - 1e-9) {
            const rate = delta / (count - 1);
            const remaining =
                1 - Math.max(last, (badgePct(usage, "session") ?? 0) / 100);
            const n = Math.floor(remaining / rate);
            if (n >= 1)
                estimate = {
                    n,
                    basedOn: count,
                    reset: msgLog.reset,
                    at: Date.now(),
                };
        }
    }
    if (estimate) await set({ msgLeft: estimate });
    else await remove("msgLeft");
}

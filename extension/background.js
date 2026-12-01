import {
    ALARM_NAME,
    API_BASE,
    AUTH_BACKOFF_MAX,
    AUTO_REFRESH_GAP_MS,
    FETCH_FAIL_STALE,
    POLL_FLOOR,
    POLL_MAX,
    POLL_MIN,
    RESET_ALARM,
    STREAM_REFRESH_GAP_MS,
    WEEKLY_RESET_ALARM,
} from "./lib/constants.js";
import { get, remove, set } from "./lib/store.js";
import {
    mergeCreditSources,
    sanitizeUsageData,
    shouldPersist,
    mapApiUsageToStoredShape,
} from "./lib/usage.js";
import {
    fetchClaudeJson,
    getClaudeOrgId,
    isUuid,
    pinnedOrgRefused,
} from "./lib/api.js";
import { readExtras } from "./lib/extras.js";
import {
    applyStreamVerdict,
    logStreamMessage,
    parseStreamWindow,
    rememberStreamVerdict,
    streamWindow,
    updateMsgEstimate,
    verdictDisagrees,
} from "./lib/stream.js";
import { appendHistorySample, pruneStoredHistory } from "./lib/history.js";
import { updateForecast } from "./lib/forecast.js";
import {
    markBadgeFreeNoData,
    markBadgeSignedOut,
    markBadgeStale,
    refreshFreeHint,
    updateBadge,
} from "./lib/badge.js";
import {
    checkThresholdNotifications,
    listenNotificationClicks,
    notifySessionReset,
    notifyWeeklyReset,
    setRefreshHandler,
} from "./lib/notify.js";
import { sendSnapshotToNativeHost } from "./lib/native.js";
import {
    consumePageBarRequest,
    pageBarGranted,
    syncPageScripts,
} from "./lib/pagescripts.js";

// ── Lifecycle ──────────────────────────────────────────────────────────────

chrome.runtime.onInstalled.addListener((details) => {
    setupAlarm();
    refreshUsage();
    syncPageScripts();

    // First unpacked load: one small setup page, mainly the bridge profile ID.
    // Updates keep the saved choice and do not reopen it.
    if (details.reason === "install") {
        chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") });
    }
});

chrome.runtime.onStartup.addListener(() => {
    setupAlarm();
    refreshUsage();
    syncPageScripts();
});

chrome.permissions.onAdded.addListener(async () => {
    listenNotificationClicks();
    await consumePageBarRequest();
    syncPageScripts();
});

// Access revoked from the browser's own settings: turn the toggle off too, so
// the options page and the popup don't claim a bar that can't run.
chrome.permissions.onRemoved.addListener(async () => {
    if (!(await pageBarGranted())) await set({ pageBar: { enabled: false } });
    syncPageScripts();
});

chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.pageBar) {
        syncPageScripts();
        refreshFreeHint();
    }
    if (changes.pageBar || changes.pingIntegration) {
        syncPageScripts();
    }
});

// Every worker start reconciles too, so a registration that went missing heals
// by the next poll instead of waiting for a browser restart.
syncPageScripts();

// ── Alarm / interval ───────────────────────────────────────────────────────

function clampInterval(value) {
    const minutes = Math.round(Number(value));
    if (!Number.isFinite(minutes) || minutes <= 0) return POLL_MIN;
    return Math.min(POLL_MAX, Math.max(POLL_FLOOR, minutes));
}

async function setupAlarm() {
    const { refreshInterval } = await get("refreshInterval");
    const interval =
        refreshInterval == null ? POLL_MIN : clampInterval(refreshInterval);
    if (refreshInterval != null && refreshInterval !== interval) {
        await set({ refreshInterval: interval });
    }
    const existing = await chrome.alarms.get(ALARM_NAME);
    if (!existing || existing.periodInMinutes !== interval) {
        chrome.alarms.create(ALARM_NAME, { periodInMinutes: interval });
    }
}

chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === ALARM_NAME) {
        refreshUsage();
    } else if (alarm.name === RESET_ALARM) {
        notifySessionReset(alarm);
    } else if (alarm.name.startsWith(WEEKLY_RESET_ALARM)) {
        notifyWeeklyReset(alarm);
    }
});

// ── Messages ───────────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === "REFRESH") {
        requestRefresh(msg.source === "auto" ? "auto" : "manual")
            .then((result) => sendResponse({ ok: true, ...result }))
            .catch((error) =>
                sendResponse({
                    ok: false,
                    reason: String(error?.message || error),
                }),
            );
        return true;
    }
    if (msg.type === "STREAM_LIMITS") {
        queueStreamLimits(msg.limits, {
            orgId: msg.orgId,
            eventKey: msg.eventKey,
            reply: msg.reply,
        })
            .then(() => sendResponse({ ok: true }))
            .catch(() => sendResponse({ ok: false }));
        return true;
    }
    if (msg.type === "SET_ORG") {
        setPinnedOrg(msg.orgId)
            .then(sendResponse)
            .catch((error) =>
                sendResponse({
                    ok: false,
                    reason: String(error?.message || error),
                }),
            );
        return true;
    }
    if (msg.type === "OPEN_DETAILS") {
        openDetails().then((opened) => sendResponse({ ok: true, opened }));
        return true;
    }
    if (msg.type === "PRUNE_HISTORY") {
        pruneStoredHistory()
            .then((count) => sendResponse({ ok: true, count }))
            .catch((error) =>
                sendResponse({
                    ok: false,
                    reason: String(error?.message || error),
                }),
            );
        return true;
    }
    if (msg.type === "SET_INTERVAL") {
        const minutes = clampInterval(msg.minutes);
        set({ refreshInterval: minutes }).then(() => {
            chrome.alarms.clear(ALARM_NAME, () => {
                chrome.alarms.create(ALARM_NAME, { periodInMinutes: minutes });
                sendResponse({ ok: true, minutes });
            });
        });
        return true;
    }
    if (msg.type === "PING_GET_ORG") {
        getClaudeOrgId()
            .then(({ orgId }) => {
                sendResponse({
                    ok: Boolean(orgId),
                    orgId,
                });
            })
            .catch((error) => {
                sendResponse({
                    ok: false,
                    reason: String(error?.message || error),
                });
            });

        return true;
    }

    if (msg.type === "SYNC_PAGE_SCRIPTS") {
        syncPageScripts()
            .then(() => sendResponse({ ok: true }))
            .catch(() => sendResponse({ ok: false }));

        return true;
    }
    return undefined;
});

// 'auto' (popup opened, bar loaded) is skipped within a minute of the last
// forced refresh, so opening the popup repeatedly doesn't hammer claude.ai.
async function requestRefresh(source) {
    const now = Date.now();
    if (source === "auto") {
        const { forcedRefreshAt } = await get("forcedRefreshAt");
        const since = now - Number(forcedRefreshAt);
        if (since >= 0 && since < AUTO_REFRESH_GAP_MS)
            return { refreshed: false, reason: "throttled" };
    }
    await set({ forcedRefreshAt: now });
    return refreshUsage({ force: true });
}

// The bar's brand mark. Opening the popup from a page message has no user
// gesture behind it, which the browser may refuse; Settings is the fallback.
async function openDetails() {
    if (chrome.action?.openPopup) {
        try {
            await chrome.action.openPopup();
            return "popup";
        } catch {
            /* no focused window, or not allowed here */
        }
        const popups = await (
            chrome.runtime.getContexts?.({ contextTypes: ["POPUP"] }) ??
            Promise.resolve([])
        ).catch(() => []);
        if (popups?.length) return "closed";
    }
    chrome.runtime.openOptionsPage();
    return "options";
}

// ── Core refresh ───────────────────────────────────────────────────────────

// Overlapping calls share the run in progress. A forced call behind an
// unforced run waits for it and then runs, so it never gets an answer that
// went through the auth backoff.
let refreshRun = null;
let forcedAfterRun = null;

export function refreshUsage({ force = false } = {}) {
    if (refreshRun) {
        if (!force || refreshRun.force) return refreshRun.promise;
        if (!forcedAfterRun) {
            forcedAfterRun = refreshRun.promise
                .catch(() => {})
                .then(() => {
                    forcedAfterRun = null;
                    return refreshUsage({ force: true });
                });
        }
        return forcedAfterRun;
    }
    const promise = refreshUsageNow({ force }).finally(() => {
        if (refreshRun?.promise === promise) refreshRun = null;
    });
    refreshRun = { promise, force };
    return promise;
}

setRefreshHandler(() => refreshUsage());

async function refreshUsageNow({ force }) {
    if (!force && (await shouldSkipForAuthBackoff())) {
        return { refreshed: false, reason: "auth-backoff" };
    }
    const result = await refreshUsageOnce({ force });
    // What the last read that reached claude.ai came back with: the popup's
    // empty states key off it.
    await set({
        lastRefresh: {
            reason: result.refreshed ? "ok" : result.reason,
            at: Date.now(),
            forced: Boolean(force),
        },
    });
    return result;
}

async function refreshUsageOnce({ force }) {
    const apiResult = await refreshUsageFromApi({ force });
    if (apiResult.refreshed) {
        await clearAuthBackoff();
        await remove("fetchFailures");
        return { ...apiResult, source: "api" };
    }
    if (apiResult.reason === "auth-failed") {
        // Forced reads only start the backoff; growing it on each would leave
        // the poll skipping for an hour after signing back in.
        const { authBackoff } = await get("authBackoff");
        if (!force || !authBackoff) await bumpAuthBackoff();
        markBadgeSignedOut();
    } else if (
        apiResult.reason === "api-data-rejected" &&
        (await isFreePlan())
    ) {
        // Expected, not a failure: /usage answers with every field null on the
        // Free plan. Whatever a reply reported stays as is.
        await clearAuthBackoff();
        const { claudeUsage } = await get("claudeUsage");
        if (claudeUsage)
            await updateBadge(claudeUsage); // moves an expired window to 0%
        else await markBadgeFreeNoData();
        return { refreshed: false, reason: "free-plan" };
    } else {
        await bumpFetchFailures();
    }
    return { refreshed: false, reason: apiResult.reason || "api-fetch-failed" };
}

async function isFreePlan() {
    const { claudePlan } = await get("claudePlan");
    return claudePlan?.label === "Free";
}

// One miss can be a blip, so data only counts as stale after FETCH_FAIL_STALE
// in a row; the popup reads the same record to show its banner.
async function bumpFetchFailures() {
    const { fetchFailures } = await get("fetchFailures");
    const count = (fetchFailures?.count ?? 0) + 1;
    await set({
        fetchFailures: {
            count,
            since: fetchFailures?.since ?? Date.now(),
        },
    });
    if (count >= FETCH_FAIL_STALE) markBadgeStale();
}

async function shouldSkipForAuthBackoff() {
    const { authBackoff } = await get("authBackoff");
    if (!authBackoff) return false;
    const skipsRemaining = authBackoff.skipsRemaining ?? 0;
    if (skipsRemaining > 0) {
        await set({
            authBackoff: {
                ...authBackoff,
                skipsRemaining: skipsRemaining - 1,
            },
        });
        return true;
    }
    return false;
}

async function bumpAuthBackoff() {
    const { authBackoff } = await get("authBackoff");
    const fails = Math.min((authBackoff?.fails ?? 0) + 1, AUTH_BACKOFF_MAX);
    const skipsRemaining = Math.pow(2, fails) - 1; // 1, 3, 7, 15, 31, 63
    await set({ authBackoff: { fails, skipsRemaining } });
}

async function clearAuthBackoff() {
    await remove("authBackoff");
}

async function refreshUsageFromApi({ force = false } = {}) {
    try {
        const { orgId } = await getClaudeOrgId();
        if (!orgId) return { refreshed: false, reason: "org-not-found" };

        let activeOrgId = orgId;
        let usage;
        try {
            usage = await fetchClaudeJson(
                `${API_BASE}/organizations/${orgId}/usage`,
            );
        } catch (error) {
            if (String(error?.message || "").startsWith("http-404")) {
                // Expire the cache but keep the old id, so getClaudeOrgId can
                // tell an account switch from a stale cache.
                await remove("claudeOrgIdAt");
                const retried = await getClaudeOrgId();
                if (!retried.orgId) throw error;
                activeOrgId = retried.orgId;
                usage = await fetchClaudeJson(
                    `${API_BASE}/organizations/${retried.orgId}/usage`,
                );
            } else {
                throw error;
            }
        }

        const { claudePlan } = await get("claudePlan");
        const data = mapApiUsageToStoredShape(usage, claudePlan);
        // The secondary reads only matter when /usage had figures.
        if (data.meta.ready) {
            const extras = await readExtras(activeOrgId, force);
            data.routine = extras.routine;
            data.extra = mergeCreditSources(data.extra, extras.overage);
            data.prepaidBalance = extras.prepaid;
            await applyStreamVerdict(data);
        }
        const stored = await persistAndBadge(data);
        return {
            refreshed: stored,
            reason: stored ? undefined : "api-data-rejected",
        };
    } catch (error) {
        const msg = String(error?.message || error);
        let reason = msg.startsWith("auth-")
            ? "auth-failed"
            : "api-fetch-failed";
        if (reason === "auth-failed" && (await pinnedOrgRefused()))
            reason = "api-fetch-failed";
        return { refreshed: false, reason, error: msg };
    }
}

async function setPinnedOrg(orgId) {
    const id = typeof orgId === "string" ? orgId : "";
    const { claudeOrgs } = await get("claudeOrgs");
    if (
        !isUuid(id) ||
        !Array.isArray(claudeOrgs) ||
        !claudeOrgs.some((o) => o?.id === id)
    ) {
        return { ok: false, reason: "invalid-org" };
    }
    await set({ claudeOrgPinned: id, forcedRefreshAt: Date.now() });
    // A refresh already running read the old org; let it land, then expire the
    // cached id it may have written, so the next run resolves the pin.
    await Promise.allSettled([refreshRun?.promise, forcedAfterRun]);
    await remove("claudeOrgIdAt");
    const result = await refreshUsage({ force: true });
    return { ok: true, ...result };
}

// ── Stream limits from the page ────────────────────────────────────────────

// Events are handled one at a time: two tabs can report the same reply, and the
// message log dedupes on a read-modify-write.
let streamQueue = Promise.resolve();
function queueStreamLimits(limits, meta) {
    const run = streamQueue.then(() => applyStreamLimits(limits, meta));
    streamQueue = run.catch(() => {});
    return run;
}

// meta = { orgId, eventKey, reply } from the page: the org in the reply's URL
// (classic route only), a hash of the frame that carried the limits, and
// whether a reply came with it.
async function applyStreamLimits(limits, meta = {}) {
    const { claudePlan, claudeUsage, claudeOrgId, pageBar } = await get([
        "claudePlan",
        "claudeUsage",
        "claudeOrgId",
        "pageBar",
    ]);
    // Tabs opened before the bar was turned off keep its scripts until they
    // reload; what they relay goes no further.
    if (!(pageBar?.enabled && (await pageBarGranted()))) return;

    // A reply in another organization's chat says nothing about the one shown.
    const orgId = isUuid(meta?.orgId) ? meta.orgId.toLowerCase() : null;
    if (orgId && claudeOrgId && orgId !== String(claudeOrgId).toLowerCase())
        return;

    const eventKey =
        typeof meta?.eventKey === "string" &&
        /^[0-9a-f]{8}$/.test(meta.eventKey)
            ? meta.eventKey
            : null;
    const reply = meta?.reply !== false;
    await logStreamMessage(parseStreamWindow(limits?.session), eventKey, reply);
    const verdict = await rememberStreamVerdict(limits);

    // The refresh is also how a plan not known yet turns out to be Free, so a
    // Free account's first reply isn't dropped on the paid path.
    let usage = claudeUsage;
    let free = claudePlan?.label === "Free";
    if (
        !free &&
        (!claudeUsage?.lastUpdated ||
            Date.now() - claudeUsage.lastUpdated > STREAM_REFRESH_GAP_MS ||
            verdictDisagrees(claudeUsage, verdict))
    ) {
        free = (await refreshUsage())?.reason === "free-plan";
        if (free) ({ claudeUsage: usage } = await get("claudeUsage"));
    }
    if (free) {
        const prev = usage?.source === "stream" ? usage : null;
        const session = streamWindow(limits?.session, prev?.session ?? null);
        const weekly = streamWindow(limits?.weekly, prev?.weekly ?? null);
        if (!session && !weekly) return;
        const empty = { percentage: null, resetTime: null, label: null };
        // A window left out of this event (a 0.0 utilization is not serialized)
        // keeps its last reading while that window is still running.
        const keep = (b) => (Number(b?.resetTime) > Date.now() ? b : empty);
        const stored = await persistAndBadge({
            session: session || keep(prev?.session),
            weekly: weekly || keep(prev?.weekly),
            fable: empty,
            opus: empty,
            sonnet: empty,
            design: empty,
            extra: null,
            prepaidBalance: null,
            routine: null,
            meta: { ready: true },
            source: "stream",
        });
        if (stored) await remove("fetchFailures");
    }
}

// ── Persist, forecast, bridge, badge, alerts, history ──────────────────────

async function persistAndBadge(data) {
    const next = sanitizeUsageData(data);
    if (!next) return false;
    if (!shouldPersist(next)) return false;

    next.lastUpdated = Date.now();
    await set({ claudeUsage: next });

    // Forecast and messages-left are computed before the snapshot leaves, so
    // the bridge (and the widget) receives the same derived values the popup
    // and the badge use.
    try {
        await updateForecast(next);
    } catch {
        /* data is already persisted */
    }
    try {
        await updateMsgEstimate(next);
    } catch {
        /* data is already persisted */
    }

    // Send snapshot to the Windows SQLite bridge. Best-effort: native
    // messaging failure must not break refresh.
    try {
        await sendSnapshotToNativeHost(next);
    } catch (error) {
        console.warn("[Claude Monitor] Snapshot bridge failed:", error);
    }

    await updateBadge(next);

    // Alerts and history ride on the fresh data but must never break refresh.
    try {
        await checkThresholdNotifications(next);
    } catch {
        /* data is already persisted */
    }
    try {
        await appendHistorySample(next);
    } catch {
        /* data is already persisted */
    }
    return true;
}

// ── Restore badge on worker start from cached data ─────────────────────────

(async () => {
    try {
        const { claudeUsage, authBackoff, fetchFailures } = await get([
            "claudeUsage",
            "authBackoff",
            "fetchFailures",
        ]);
        if (claudeUsage) await updateBadge(claudeUsage);
        if (authBackoff && authBackoff.fails > 0) markBadgeSignedOut();
        if ((fetchFailures?.count ?? 0) >= FETCH_FAIL_STALE) markBadgeStale();
    } catch {
        /* a cold start with no stored state */
    }
})();

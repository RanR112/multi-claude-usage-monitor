import {
    HISTORY_BUCKETS,
    HISTORY_DEFAULT_DAYS,
    HISTORY_KEY,
    HISTORY_MAX_DAYS,
    HISTORY_MAX_SAMPLES,
    HISTORY_MIN_GAP_MS,
} from "./constants.js";
import { get, set } from "./store.js";

async function getHistorySettings() {
    const { historySettings } = await get("historySettings");
    const days = Math.round(Number(historySettings?.retentionDays));
    return {
        retentionDays: Number.isFinite(days)
            ? Math.min(HISTORY_MAX_DAYS, Math.max(1, days))
            : HISTORY_DEFAULT_DAYS,
    };
}

// One sample per successful capture. A failed refresh writes nothing: a gap
// means "we could not read", never "usage was zero". Sampling is throttled,
// except when a reset window rolls over: that point marks the cycle boundary.
export async function appendHistorySample(data) {
    const settings = await getHistorySettings();
    const stored = await get([HISTORY_KEY, "historyCutAt"]);
    const history = Array.isArray(stored[HISTORY_KEY])
        ? stored[HISTORY_KEY]
        : [];
    const sample = await buildHistorySample(data);
    // A sample from before an org or account switch doesn't hold back the first
    // reading of the new one.
    let last = history[history.length - 1] || null;
    if (last && last.t < (Number(stored.historyCutAt) || 0)) last = null;
    if (
        last &&
        sample.t - last.t < HISTORY_MIN_GAP_MS &&
        !resetWindowChanged(last, sample)
    )
        return;
    history.push(sample);
    await set({
        [HISTORY_KEY]: pruneHistory(history, settings.retentionDays),
    });
}

// Money stays in major units, exactly as the snapshot normalized it from the
// API's cents. The export declares currency and units so it can't be misread.
export async function buildHistorySample(data) {
    const { claudePlan, extrasCache } = await get([
        "claudePlan",
        "extrasCache",
    ]);
    const t = Date.now();
    const buckets = {};
    for (const key of HISTORY_BUCKETS) {
        buckets[key] = {
            pct: data?.[key]?.percentage ?? null,
            reset: data?.[key]?.resetTime ?? null,
        };
    }
    const readAt = (entry) => (Number.isFinite(entry?.at) ? entry.at : t);
    return {
        t,
        v: chrome.runtime.getManifest().version,
        plan: claudePlan?.label ?? null,
        stale: false, // only live reads are appended; failures show as gaps
        buckets,
        spend: data?.extra
            ? {
                  used: data.extra.usedCredits,
                  limit: data.extra.monthlyLimit,
                  currency: data.extra.currency,
                  source: data.extra.source ?? null,
                  at:
                      data.extra.source === "overage_spend_limit"
                          ? readAt(extrasCache?.overage)
                          : t,
              }
            : null,
        prepaid: data?.prepaidBalance
            ? {
                  amount: data.prepaidBalance.amount,
                  currency: data.prepaidBalance.currency,
                  at: readAt(extrasCache?.prepaid),
              }
            : null,
    };
}

// A rollover is the previous window having ended, not the reset timestamp
// changing. resets_at jitters by up to a second in both directions, so an
// inequality test would defeat the 10-minute floor on every poll.
export function resetWindowChanged(prev, next) {
    return HISTORY_BUCKETS.some((key) => {
        // ?? NaN, not Number(): Number(null) is 0, i.e. a window that ended in
        // 1970, which would make every appearing bucket a rollover.
        const before = Number(prev?.buckets?.[key]?.reset ?? NaN);
        const after = Number(next.buckets[key].reset ?? NaN);
        if (!Number.isFinite(before) || !Number.isFinite(after)) return false;
        return after > before && before <= next.t;
    });
}

export function pruneHistory(history, retentionDays) {
    const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    const kept = history.filter(
        (s) => s && Number.isFinite(s.t) && s.t >= cutoff,
    );
    return kept.length > HISTORY_MAX_SAMPLES
        ? kept.slice(kept.length - HISTORY_MAX_SAMPLES)
        : kept;
}

export async function pruneStoredHistory() {
    const settings = await getHistorySettings();
    const stored = await get(HISTORY_KEY);
    const history = Array.isArray(stored[HISTORY_KEY])
        ? stored[HISTORY_KEY]
        : [];
    const kept = pruneHistory(history, settings.retentionDays);
    await set({ [HISTORY_KEY]: kept });
    return kept.length;
}

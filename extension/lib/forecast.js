import {
    FORECAST_MAX_AGE_MS,
    FORECAST_MIN_RISE,
    FORECAST_SPANS,
    HISTORY_KEY,
    SAME_WINDOW_MS,
} from "./constants.js";
import { get, set } from "./store.js";
import { badgePct, weeklySpent } from "./usage.js";

// "At this pace: limit at ~16:40". The rise over the last hour (session) or
// day (weekly) of stored samples, projected to 100%, shown only when it lands
// before the reset.
export async function updateForecast(data) {
    const stored = await get([HISTORY_KEY, "historyCutAt"]);
    const history = Array.isArray(stored[HISTORY_KEY])
        ? stored[HISTORY_KEY]
        : [];
    const now = Date.now();
    const forecast = { at: now };
    for (const [key, { span, minSpan }] of Object.entries(FORECAST_SPANS)) {
        forecast[key] = windowForecast(
            key,
            data,
            history,
            now,
            span,
            minSpan,
            stored.historyCutAt,
        );
    }
    await set({ forecast });
    return forecast;
}

function windowForecast(key, data, history, now, span, minSpan, cutAt) {
    const cur = badgePct(data, key);
    const reset = Number(data?.[key]?.resetTime);
    if (cur === null || cur >= 100 || !reset || reset <= now) return null;
    if (key === "session" && weeklySpent(data)) return null;
    const from = Math.max(now - span, Number(cutAt) || 0);
    let first = null;
    for (const sample of history) {
        const bucket = sample?.buckets?.[key];
        if (!sample || !(sample.t >= from) || !Number.isFinite(bucket?.pct))
            continue;
        if (!(Math.abs(Number(bucket.reset ?? NaN) - reset) <= SAME_WINDOW_MS))
            continue; // another window
        if (!first || sample.t < first.t) first = sample;
    }
    if (!first || now - first.t < minSpan) return null;
    const rise = cur - first.buckets[key].pct;
    if (rise < FORECAST_MIN_RISE) return null;
    const eta = now + ((100 - cur) * (now - first.t)) / rise;
    if (eta >= reset) return null;
    return { eta: Math.round(eta), reset };
}

// What every reader checks before showing a stored forecast: still ahead, still
// before the reset, the same window as the current reading, and recent.
export function shownForecast(forecast, key, data) {
    const f = forecast?.[key];
    const now = Date.now();
    if (!f || !(forecast.at > now - FORECAST_MAX_AGE_MS)) return null;
    if (!(f.eta > now) || !(f.eta < f.reset)) return null;
    if (
        !(
            Math.abs(f.reset - Number(data?.[key]?.resetTime)) <=
            SAME_WINDOW_MS
        )
    )
        return null;
    return f;
}

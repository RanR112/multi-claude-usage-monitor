import { NOTIF_BUCKETS } from "./constants.js";

// Treat null/undefined/empty as "no data": Number(null) is 0, which would
// otherwise store a fake 0% for a bucket the plan does not have.
export function normalizePct(value) {
    if (value === null || value === undefined || value === "") return null;
    const num = Number(value);
    if (!Number.isFinite(num) || num < 0) return null;
    // Overage can push utilization past 100; clamp instead of dropping it.
    return Math.min(num, 100);
}

export function parseApiTime(value) {
    if (!value) return null;
    const epoch = Date.parse(value);
    return Number.isFinite(epoch) ? epoch : null;
}

// One API bucket ({ utilization, resets_at }) in the stored shape. A bucket
// with no reset yet carries a fallback label instead, in English.
export function storedBucket(bucket, emptyLabel = "Not yet used") {
    return {
        percentage: normalizePct(bucket?.utilization),
        resetTime: parseApiTime(bucket?.resets_at),
        label: bucket?.resets_at ? null : emptyLabel,
    };
}

// The limits[] array (added to /usage ~2026-07) is what claude.ai's usage page
// renders. weekly_scoped entries carry the model name; there is no flat
// seven_day_fable bucket. Normalized to { utilization, resets_at }.
export function mapLimitsArray(limits) {
    const out = {};
    if (!Array.isArray(limits)) return out;
    for (const limit of limits) {
        if (!limit || typeof limit !== "object") continue;
        const entry = {
            utilization: limit.percent,
            resets_at: limit.resets_at ?? null,
        };
        if (limit.kind === "session") {
            out.session = entry;
        } else if (limit.kind === "weekly_all") {
            out.weekly = entry;
        } else if (limit.kind === "weekly_scoped") {
            const model = String(
                limit.scope?.model?.display_name || "",
            ).toLowerCase();
            if (model.includes("fable")) out.fable = entry;
            else if (model.includes("opus")) out.opus = entry;
            else if (model.includes("sonnet")) out.sonnet = entry;
        }
    }
    return out;
}

// Prefer the limits-array entry (what the official page shows), fall back to
// the legacy flat bucket for accounts still on the old payload.
export function pickBucket(scopedEntry, flatBucket) {
    if (scopedEntry && normalizePct(scopedEntry.utilization) !== null)
        return scopedEntry;
    return flatBucket ?? null;
}

// Verified Ultra accounts have no 5-hour limit: the usage page, which renders
// limits[], has no session row for them.
export function hasNoSessionWindow(usage, plan) {
    const limits = usage?.limits;
    return (
        plan?.label === "Ultra" &&
        Array.isArray(limits) &&
        limits.length > 0 &&
        !limits.some((limit) => limit?.kind === "session")
    );
}

export function mapApiUsageToStoredShape(usage, plan) {
    const scoped = mapLimitsArray(usage?.limits);
    const noSession = hasNoSessionWindow(usage, plan);
    const session = noSession
        ? null
        : pickBucket(scoped.session, usage?.five_hour);
    const weekly = pickBucket(scoped.weekly, usage?.seven_day);
    const opus = pickBucket(scoped.opus, usage?.seven_day_opus);
    const sonnet = pickBucket(scoped.sonnet, usage?.seven_day_sonnet);
    const data = {
        session: storedBucket(session),
        weekly: storedBucket(weekly, "Weekly limit"),
        fable: storedBucket(scoped.fable),
        opus: storedBucket(opus),
        sonnet: storedBucket(sonnet),
        design: storedBucket(usage?.seven_day_omelette),
        extra: mapExtraUsage(usage?.extra_usage),
    };
    data.meta = {
        ready:
            data.session.percentage !== null ||
            data.weekly.percentage !== null,
        noSession,
    };
    return data;
}

// Fallback credits source: usage.extra_usage. Amounts arrive in cents.
export function mapExtraUsage(extra) {
    if (!extra || typeof extra !== "object") return null;
    if (extra.used_credits == null || extra.monthly_limit == null) return null;
    const usedCredits = Number(extra.used_credits) / 100;
    const monthlyLimit = Number(extra.monthly_limit) / 100;
    if (
        !Number.isFinite(usedCredits) ||
        !Number.isFinite(monthlyLimit) ||
        monthlyLimit <= 0
    )
        return null;
    return {
        isEnabled: Boolean(extra.is_enabled),
        usedCredits,
        monthlyLimit,
        currency: typeof extra.currency === "string" ? extra.currency : "USD",
        utilization: (usedCredits / monthlyLimit) * 100,
        resetTime: null,
        outOfCredits: usedCredits >= monthlyLimit,
        disabledReason:
            typeof extra.disabled_reason === "string"
                ? extra.disabled_reason
                : null,
        source: "extra_usage",
    };
}

// Numbers win from extra_usage; the org-scoped overage payload supplies the
// reset timestamp and suspension flags it lacks.
export function mergeCreditSources(extra, overage) {
    if (!extra) return overage || null;
    if (!overage) return extra;
    return {
        ...extra,
        resetTime: overage.resetTime,
        outOfCredits: overage.outOfCredits || extra.outOfCredits,
        disabledReason: extra.disabledReason ?? overage.disabledReason,
    };
}

export function sanitizeBucket(bucket) {
    return {
        percentage: normalizePct(bucket?.percentage),
        resetTime: bucket?.resetTime ?? null,
        label: bucket?.label ?? null,
    };
}

export function sanitizeRoutine(routine) {
    if (!routine || typeof routine !== "object") return null;
    const used = Number(routine.used);
    const limit = Number(routine.limit);
    if (!Number.isFinite(used) || !Number.isFinite(limit) || limit <= 0)
        return null;
    return { used, limit };
}

export function sanitizeExtra(extra) {
    if (!extra || typeof extra !== "object") return null;
    const usedCredits = Number(extra.usedCredits);
    const monthlyLimit = Number(extra.monthlyLimit);
    if (
        !Number.isFinite(usedCredits) ||
        !Number.isFinite(monthlyLimit) ||
        monthlyLimit <= 0
    )
        return null;
    const utilization = Number(extra.utilization);
    // ?? NaN, not Number(): Number(null) is 0, which stored "no reset" as 1970.
    const resetTime = Number(extra.resetTime ?? NaN);
    return {
        isEnabled: Boolean(extra.isEnabled),
        usedCredits,
        monthlyLimit,
        currency: typeof extra.currency === "string" ? extra.currency : "USD",
        utilization: Number.isFinite(utilization)
            ? utilization
            : (usedCredits / monthlyLimit) * 100,
        resetTime: Number.isFinite(resetTime) ? resetTime : null,
        outOfCredits: Boolean(extra.outOfCredits),
        disabledReason:
            typeof extra.disabledReason === "string"
                ? extra.disabledReason
                : null,
        source: typeof extra.source === "string" ? extra.source : null,
    };
}

export function sanitizePrepaid(prepaid) {
    if (!prepaid || typeof prepaid !== "object") return null;
    const amount = Number(prepaid.amount);
    if (!Number.isFinite(amount)) return null;
    return {
        amount,
        currency:
            typeof prepaid.currency === "string" ? prepaid.currency : "USD",
    };
}

export function sanitizeUsageData(data) {
    if (!data || typeof data !== "object") return null;

    const clone = {
        session: sanitizeBucket(data.session),
        weekly: sanitizeBucket(data.weekly),
        fable: sanitizeBucket(data.fable),
        opus: sanitizeBucket(data.opus),
        sonnet: sanitizeBucket(data.sonnet),
        design: sanitizeBucket(data.design),
        extra: sanitizeExtra(data.extra),
        prepaidBalance: sanitizePrepaid(data.prepaidBalance),
        routine: sanitizeRoutine(data.routine),
        meta: {
            ready: Boolean(data.meta?.ready),
            noSession: Boolean(data.meta?.noSession),
        },
        // 'stream' = read from a reply on claude.ai (Free plan); readers treat
        // a passed reset as 0% rather than showing the old figure.
        source: data.source === "stream" ? "stream" : "api",
    };

    if (clone.session.percentage === null && clone.weekly.percentage === null)
        return null;
    return clone;
}

// API data is authoritative: persist whenever it parsed successfully.
export function shouldPersist(next) {
    return Boolean(next?.meta?.ready);
}

// A reply-sourced window that has reset is at 0% until the next message.
export function badgePct(data, key) {
    const bucket = data?.[key];
    if (
        data?.source === "stream" &&
        bucket?.resetTime &&
        bucket.resetTime <= Date.now()
    )
        return 0;
    return bucket?.percentage ?? null;
}

// A spent weekly limit stops every chat until it resets, whatever the session
// says, so the session's forecast and messages-left estimate would promise
// messages that can't be sent.
export function weeklySpent(data) {
    return (badgePct(data, "weekly") ?? 0) >= 100;
}

// The fullest weekly window: all models or a per-model cap.
export function fullestWeekly(data) {
    let best = null;
    for (const [key, label] of NOTIF_BUCKETS) {
        if (key === "session") continue;
        const pct = badgePct(data, key);
        if (pct !== null && (!best || pct > best.pct))
            best = { pct, label, resetTime: data[key].resetTime };
    }
    return best;
}

// Free-plan readings are never refreshed between replies: a window whose reset
// has passed is at 0% until the next message.
export function settleStreamWindows(data) {
    if (data?.source !== "stream") return data;
    const settle = (b) =>
        b?.resetTime && b.resetTime <= Date.now()
            ? { percentage: 0, resetTime: null, label: "Not yet used" }
            : b;
    return {
        ...data,
        session: settle(data.session),
        weekly: settle(data.weekly),
    };
}

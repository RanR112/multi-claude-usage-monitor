import {
    API_BASE,
    ANTHROPIC_VERSION,
    EXTRAS_FORCED_GAP_MS,
    EXTRAS_TTL_MS,
    ROUTINE_BETA,
    ROUTINE_BUDGET_URL,
} from "./constants.js";
import { get, set } from "./store.js";
import { fetchClaudeJson } from "./api.js";
import { parseApiTime } from "./usage.js";

// fetch() rejects with a TypeError when the network fails; fetchClaudeJson
// throws `auth-<status>` / `http-<status>` for answers that aren't ok.
export function isTransientFailure(error) {
    const status = Number(
        (String(error?.message || "").match(/^(?:auth|http)-(\d{3})$/) ||
            [])[1],
    );
    if (status) return status >= 500 || status === 429;
    return error?.name === "TypeError";
}

async function fetchRoutineBudget(orgId) {
    try {
        const response = await fetch(ROUTINE_BUDGET_URL, {
            method: "GET",
            credentials: "include",
            headers: {
                Accept: "application/json, text/plain, */*",
                "anthropic-beta": ROUTINE_BETA,
                "anthropic-version": ANTHROPIC_VERSION,
                "x-organization-uuid": orgId,
            },
        });
        // Fail soft: 404 (no beta/plan), 400, 401 all hide the card.
        if (!response.ok)
            return {
                val: null,
                failed: response.status >= 500 || response.status === 429,
            };
        return { val: mapRoutineBudget(await response.json()), failed: false };
    } catch (error) {
        return { val: null, failed: isTransientFailure(error) };
    }
}

// { used: "0", limit: "15", unified_billing_enabled: true }; no reset field.
export function mapRoutineBudget(data) {
    if (!data || typeof data !== "object") return null;
    const used = Number(data.used);
    const limit = Number(data.limit);
    if (!Number.isFinite(used) || !Number.isFinite(limit) || limit <= 0)
        return null;
    return { used, limit };
}

// Primary credits source: the same endpoint claude.ai /usage uses for the
// "Usage credits" card. Returns spend/limit/reset even while suspended.
async function fetchOverageSpendLimit(orgId) {
    try {
        const data = await fetchClaudeJson(
            `${API_BASE}/organizations/${orgId}/overage_spend_limit`,
        );
        return { val: mapOverageSpendLimit(data), failed: false };
    } catch (error) {
        return { val: null, failed: isTransientFailure(error) };
    }
}

export function mapOverageSpendLimit(data) {
    if (!data || typeof data !== "object") return null;
    if (data.monthly_credit_limit == null || data.used_credits == null)
        return null;
    const monthlyLimit = Number(data.monthly_credit_limit) / 100;
    const usedCredits = Number(data.used_credits) / 100;
    if (
        !Number.isFinite(monthlyLimit) ||
        !Number.isFinite(usedCredits) ||
        monthlyLimit <= 0
    )
        return null;
    return {
        isEnabled: Boolean(data.is_enabled),
        usedCredits,
        monthlyLimit,
        currency: typeof data.currency === "string" ? data.currency : "USD",
        utilization: (usedCredits / monthlyLimit) * 100,
        resetTime: parseApiTime(data.disabled_until),
        outOfCredits: Boolean(data.out_of_credits),
        disabledReason:
            typeof data.disabled_reason === "string"
                ? data.disabled_reason
                : null,
        source: "overage_spend_limit",
    };
}

async function fetchPrepaidCredits(orgId) {
    try {
        const data = await fetchClaudeJson(
            `${API_BASE}/organizations/${orgId}/prepaid/credits`,
        );
        return { val: mapPrepaidCredits(data), failed: false };
    } catch (error) {
        return { val: null, failed: isTransientFailure(error) };
    }
}

export function mapPrepaidCredits(data) {
    if (!data || typeof data !== "object") return null;
    const amount = Number(data.amount);
    if (!Number.isFinite(amount)) return null;
    return {
        amount: amount / 100,
        currency: typeof data.currency === "string" ? data.currency : "USD",
    };
}

// Each entry is { at, val, failed }. `failed` marks a transient miss (network,
// 5xx, 429), retried on the next tick; any other answer, null included, is kept
// for EXTRAS_TTL_MS like a value.
const EXTRA_READS = {
    routine: fetchRoutineBudget,
    overage: fetchOverageSpendLimit,
    prepaid: fetchPrepaidCredits,
};

export async function readExtras(orgId, forced) {
    const { extrasCache } = await get("extrasCache");
    const cache = extrasCache?.orgId === orgId ? extrasCache : {};
    const next = { orgId };
    for (const [key, read] of Object.entries(EXTRA_READS)) {
        const entry = cache[key];
        const age = Date.now() - Number(entry?.at);
        const due =
            !entry ||
            !(age >= 0 && age < EXTRAS_TTL_MS) ||
            entry.failed ||
            (forced && age > EXTRAS_FORCED_GAP_MS);
        next[key] = due ? { at: Date.now(), ...(await read(orgId)) } : entry;
    }
    await set({ extrasCache: next });
    return {
        routine: next.routine.val ?? null,
        overage: next.overage.val ?? null,
        prepaid: next.prepaid.val ?? null,
    };
}

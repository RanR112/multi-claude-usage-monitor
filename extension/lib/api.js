import {
    API_BASE,
    ORG_ID_TTL_MS,
    PLAN_SCHEMA,
} from "./constants.js";
import { get, remove, set } from "./store.js";
import { derivePlan, orgCandidates, orgIdOf, planLabel, selectOrg } from "./plan.js";
import { clearResetAlarms } from "./notify.js";

const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function fetchClaudeJson(url) {
    const response = await fetch(url, {
        method: "GET",
        credentials: "include",
        headers: { Accept: "application/json, text/plain, */*" },
    });

    if (response.status === 401 || response.status === 403)
        throw new Error(`auth-${response.status}`);
    if (!response.ok) throw new Error(`http-${response.status}`);
    return response.json();
}

// Resolve the org whose usage the extension shows, refreshing the cached list
// when it is stale or when the cached plan predates a derivation change.
// Returns { orgId, switched }.
export async function getClaudeOrgId() {
    const {
        claudeOrgId,
        claudeOrgIdAt,
        claudePlan,
        claudeOrgs,
        claudeOrgPinned,
    } = await get([
        "claudeOrgId",
        "claudeOrgIdAt",
        "claudePlan",
        "claudeOrgs",
        "claudeOrgPinned",
    ]);
    const fresh = claudeOrgIdAt && Date.now() - claudeOrgIdAt < ORG_ID_TTL_MS;
    if (
        claudeOrgId &&
        fresh &&
        claudePlan?.v === PLAN_SCHEMA &&
        Array.isArray(claudeOrgs) &&
        (!claudeOrgPinned || claudeOrgPinned === claudeOrgId)
    )
        return { orgId: claudeOrgId, switched: false };

    const organizations = await fetchClaudeJson(`${API_BASE}/organizations`);
    const candidates = orgCandidates(organizations);
    // Names stay on this device: the popup's picker is their only reader.
    await set({
        claudeOrgs: candidates
            .map((o) => ({
                id: orgIdOf(o),
                name: String(o.name || "").slice(0, 60),
                plan: planLabel(
                    o.rate_limit_tier || null,
                    Array.isArray(o.capabilities) ? o.capabilities : [],
                    o.raven_type,
                ),
            }))
            .filter((o) => o.id),
    });

    const pinnedListed =
        claudeOrgPinned && candidates.some((o) => orgIdOf(o) === claudeOrgPinned);
    if (claudeOrgPinned && !pinnedListed) await remove("claudeOrgPinned");
    const org = selectOrg(organizations, pinnedListed ? claudeOrgPinned : null);
    const orgId = orgIdOf(org);
    if (orgId) {
        await set({ claudeOrgId: orgId, claudeOrgIdAt: Date.now() });
    }

    // A different org means another account signed in, or another org picked.
    // The stored reading belongs to the previous one and must not be shown as
    // this one's usage.
    const switched = Boolean(claudeOrgId && orgId && orgId !== claudeOrgId);
    if (switched) {
        await remove([
            "claudeUsage",
            "fetchFailures",
            "notifState",
            "msgLog",
            "msgLeft",
            "forecast",
            "extrasCache",
            "streamVerdict",
        ]);
        await set({ historyCutAt: Date.now() });
        await clearResetAlarms();
        chrome.action.setBadgeText({ text: "" });
        chrome.action.setTitle({
            title: chrome.runtime.getManifest().action.default_title,
        });
    }

    await set({ claudePlan: derivePlan(org) });
    return { orgId, switched };
}

// An org picked in the popup can refuse its usage to a member (401/403) while
// the session itself is fine. If the org list still loads it is not a sign-out.
export async function pinnedOrgRefused() {
    const { claudeOrgPinned } = await get("claudeOrgPinned");
    if (!claudeOrgPinned) return false;
    try {
        await fetchClaudeJson(`${API_BASE}/organizations`);
        return true;
    } catch {
        return false;
    }
}

export function isUuid(value) {
    return typeof value === "string" && UUID_RE.test(value);
}

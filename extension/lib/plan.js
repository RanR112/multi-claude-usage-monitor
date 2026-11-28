import { PLAN_SCHEMA } from "./constants.js";

// Which weekly sub-caps a plan should offer. The API exposes no reliable
// per-model signal, so paid plans offer them and Free offers none; the card
// itself still only appears when the API returns a figure for it.
export function availableSubcaps(tier, caps) {
    const t = String(tier || "").toLowerCase();
    const paid =
        caps.includes("claude_max") ||
        caps.includes("claude_pro") ||
        /max|pro|team|enterprise/.test(t);
    return { fable: paid, opus: paid, sonnet: paid, design: paid };
}

export function planLabel(tier, caps, ravenType) {
    const t = String(tier || "").toLowerCase();
    if (t.includes("max_20x") || t.includes("ultra")) return "Ultra";
    if (t.includes("max")) return "Max";
    if (t.includes("team")) return "Team";
    if (t.includes("enterprise")) return "Enterprise";
    if (t.includes("pro")) return "Pro";
    if (caps.includes("claude_max")) return "Max";
    if (caps.includes("claude_pro")) return "Pro";
    if (ravenType)
        return String(ravenType).toLowerCase().includes("enterprise")
            ? "Enterprise"
            : "Team";
    // Free and Pro share "default_claude_ai"; Pro is told apart by the
    // claude_pro capability above, so what remains is Free.
    if (t.includes("free") || t === "default" || t === "default_claude_ai")
        return "Free";
    return null; // unknown tier: show nothing rather than a wrong label
}

export function derivePlan(org) {
    const tier = org?.rate_limit_tier || null;
    const caps = Array.isArray(org?.capabilities) ? org.capabilities : [];
    return {
        v: PLAN_SCHEMA,
        tier,
        label: planLabel(tier, caps, org?.raven_type),
        subcaps: availableSubcaps(tier, caps),
    };
}

export function orgIdOf(org) {
    return (org && (org.uuid || org.organization_uuid || org.id)) || null;
}

// The orgs that host the chat product; all of them when none says so.
export function orgCandidates(payload) {
    const orgs = (
        Array.isArray(payload)
            ? payload
            : Array.isArray(payload?.organizations)
              ? payload.organizations
              : []
    ).filter((o) => o && typeof o === "object");
    const chat = orgs.filter(
        (o) => Array.isArray(o.capabilities) && o.capabilities.includes("chat"),
    );
    return chat.length ? chat : orgs;
}

// Multi-org accounts: the pinned org while it is still listed; otherwise the
// first chat org.
export function selectOrg(payload, pinned) {
    const candidates = orgCandidates(payload);
    return (
        (pinned && candidates.find((o) => orgIdOf(o) === pinned)) ||
        candidates[0] ||
        null
    );
}

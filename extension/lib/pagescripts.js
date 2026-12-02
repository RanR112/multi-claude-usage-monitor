import { CLAUDE_PAGES, PAGE_BAR_REQUEST_TTL_MS } from "./constants.js";
import { get, remove, set } from "./store.js";

const PAGE_SCRIPTS = [
    // Page world, before claude.ai's own code runs, so its fetch is wrapped in
    // time.
    {
        id: "cum-stream",
        matches: [CLAUDE_PAGES],
        js: ["page/stream.js"],
        runAt: "document_start",
        world: "MAIN",
    },
    {
        id: "cum-bar",
        matches: [CLAUDE_PAGES],
        js: ["page/bar.js"],
        runAt: "document_idle",
    },
    {
        id: "cum-ping",
        matches: [CLAUDE_PAGES],
        js: ["page/ping.js"],
        runAt: "document_start",
    },
];

export async function pageBarGranted() {
    return chrome.permissions.contains({
        origins: [CLAUDE_PAGES],
        permissions: ["scripting"],
    });
}

// Calls are chained: the permission and storage events of one toggle arrive
// together, and two overlapping runs can act on each other's stale reads.
let pageScriptsSync = Promise.resolve();
export function syncPageScripts() {
    pageScriptsSync = pageScriptsSync.then(syncPageScriptsNow);
    return pageScriptsSync;
}

async function syncPageScriptsNow() {
    try {
        const { pageBar, pingIntegration } = await get([
            "pageBar",
            "pingIntegration",
        ]);

        const granted = await pageBarGranted();

        if (!chrome.scripting?.registerContentScripts) return;

        const registered = (
            await chrome.scripting.getRegisteredContentScripts()
        )
            .map((s) => s.id)
            .filter((id) => PAGE_SCRIPTS.some((p) => p.id === id));

        const desired = PAGE_SCRIPTS.filter((script) => {
            if (!granted) return false;

            if (script.id === "cum-ping") {
                return Boolean(pingIntegration?.enabled);
            }

            return Boolean(pageBar?.enabled);
        });

        const desiredIds = desired.map((s) => s.id);

        const stale = registered.filter((id) => !desiredIds.includes(id));

        if (stale.length) {
            await chrome.scripting.unregisterContentScripts({
                ids: stale,
            });
        }

        const missing = desired.filter(
            (script) => !registered.includes(script.id),
        );

        if (missing.length) {
            await chrome.scripting.registerContentScripts(missing);
        }

        // Reconcile the tabs that were already open. Reloading an unpacked
        // extension keeps the dynamic registrations, but the copies already in
        // claude.ai tabs lose their extension context; without this pass those
        // tabs stay silent until the page itself is reloaded.
        const wantBar = desired.some((script) => script.id === "cum-bar");
        const wantPing = desired.some((script) => script.id === "cum-ping");
        if (!wantBar && !wantPing) return;

        const tabs = await chrome.tabs.query({ url: CLAUDE_PAGES });

        for (const tab of tabs) {
            await ensureTabScripts(tab, wantBar, wantPing);
        }
    } catch {
        /* never let the bar setup break the extension */
    }
}

function barAlive(tabId) {
    return new Promise((resolve) => {
        try {
            chrome.tabs.sendMessage(
                tabId,
                { type: "CUM_BAR_PING" },
                (response) => {
                    const error = chrome.runtime.lastError;
                    resolve(!error && response?.ok === true);
                },
            );
        } catch {
            resolve(false);
        }
    });
}

function injectPageScript(tabId, script) {
    if (!script) return Promise.resolve(false);
    return chrome.scripting
        .executeScript({
            target: { tabId },
            files: script.js,
            world: script.world || "ISOLATED",
        })
        .then(() => true)
        .catch(() => false);
}

async function streamAlive(tabId) {
    try {
        const result = await chrome.scripting.executeScript({
            target: { tabId },
            world: "MAIN",
            func: () => Boolean(window.__claudeUsageMonitorStream),
        });
        return Boolean(result?.[0]?.result);
    } catch {
        return false;
    }
}

async function ensureTabScripts(tab, wantBar, wantPing) {
    if (!tab?.id) return;

    if (wantBar) {
        if (!(await barAlive(tab.id))) {
            const script = PAGE_SCRIPTS.find((item) => item.id === "cum-bar");
            await injectPageScript(tab.id, script);
        }
        if (!(await streamAlive(tab.id))) {
            const script = PAGE_SCRIPTS.find(
                (item) => item.id === "cum-stream",
            );
            await injectPageScript(tab.id, script);
        }
    }

    if (wantPing) {
        // ping.js guards itself, so running it again on each sync is a no-op
        // when the tab already has it.
        const script = PAGE_SCRIPTS.find((item) => item.id === "cum-ping");
        await injectPageScript(tab.id, script);
    }
}

// The options page stamps `pageBarRequested` in the same click that asks for
// access. If the page closes while the browser prompt is up, the grant event
// finishes the job when the stamp is recent.
export async function consumePageBarRequest() {
    try {
        const { pageBarRequested } = await get("pageBarRequested");
        if (!pageBarRequested) return;
        const age = Date.now() - Number(pageBarRequested);
        if (age >= 0 && age < PAGE_BAR_REQUEST_TTL_MS) {
            if (!(await pageBarGranted())) return;
            await set({ pageBar: { enabled: true } });
        }
        await remove("pageBarRequested");
    } catch {
        /* the page's own handler covers the usual case */
    }
}

export { PAGE_SCRIPTS };

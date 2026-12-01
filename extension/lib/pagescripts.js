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

        if (!missing.length) return;

        await chrome.scripting.registerContentScripts(missing);

        const tabs = await chrome.tabs.query({ url: CLAUDE_PAGES });

        for (const tab of tabs) {
            for (const script of missing) {
                chrome.scripting
                    .executeScript({
                        target: { tabId: tab.id },
                        files: script.js,
                        world: script.world || "ISOLATED",
                    })
                    .catch(() => {});
            }
        }
    } catch {
        /* never let the bar setup break the extension */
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

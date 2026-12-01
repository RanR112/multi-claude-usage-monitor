
(() => {
    const STATE_KEY = "cumPingStateV1";
    const PROMPT_KEY = "cumPingPromptV1";

    if (window.__cumPingInstalled) return;
    window.__cumPingInstalled = true;

    // Capture the prompt before Claude consumes the q parameter.
    const currentUrl = new URL(location.href);

    if (currentUrl.searchParams.get("cum_ping") === "1") {
        if (!sessionStorage.getItem(STATE_KEY)) {
            sessionStorage.setItem(
                PROMPT_KEY,
                currentUrl.searchParams.get("q") || "hi",
            );
            sessionStorage.setItem(STATE_KEY, "configure");
        }

        currentUrl.searchParams.delete("cum_ping");
        history.replaceState(
            history.state,
            "",
            currentUrl.toString(),
        );
    }

    const state = sessionStorage.getItem(STATE_KEY);
    if (!state) return;

    const prompt = sessionStorage.getItem(PROMPT_KEY) || "hi";

    function waitForEditor(timeout = 25000) {
        return new Promise((resolve) => {
            const find = () =>
                document.querySelector('[data-testid="chat-input"]');

            const existing = find();
            if (existing) {
                resolve(existing);
                return;
            }

            const observer = new MutationObserver(() => {
                const editor = find();

                if (editor) {
                    observer.disconnect();
                    clearTimeout(timer);
                    resolve(editor);
                }
            });

            observer.observe(document.documentElement, {
                childList: true,
                subtree: true,
            });

            const timer = setTimeout(() => {
                observer.disconnect();
                resolve(null);
            }, timeout);
        });
    }

    async function restorePrompt() {
        const editor = await waitForEditor();

        if (!editor) {
            console.warn("[Claude Usage Monitor] Ping editor not found.");
            return;
        }

        editor.focus();

        // Reuse the same editor interaction tested in Claude DevTools.
        document.execCommand("selectAll", false, null);
        document.execCommand("insertText", false, prompt);

        // Never submit the message automatically.
        sessionStorage.removeItem(STATE_KEY);
        sessionStorage.removeItem(PROMPT_KEY);
    }

    async function configureModel() {
        let configured = false;

        try {
            const result = await chrome.runtime.sendMessage({
                type: "PING_GET_ORG",
            });

            if (!result?.ok || !result.orgId) {
                throw new Error("Unable to resolve Claude organization.");
            }

            const response = await fetch(
                `/api/organizations/${encodeURIComponent(result.orgId)}/model_selector_state/chat`,
                {
                    method: "PATCH",
                    credentials: "include",
                    headers: {
                        Accept: "application/json",
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        model: "claude-haiku-5-5",
                        thinking: {
                            type: "effort_and_mode",
                            effort: "low",
                            mode: "auto",
                        },
                    }),
                },
            );

            if (!response.ok) {
                throw new Error(`Claude API returned HTTP ${response.status}`);
            }

            configured = true;
        } catch (error) {
            console.warn(
                "[Claude Usage Monitor] Could not configure Ping model:",
                error,
            );
        }

        sessionStorage.setItem(STATE_KEY, "restore");

        if (configured) {
            // Claude's UI applies the model selector state after a reload.
            location.reload();
            return;
        }

        // Even if configuration fails, preserve the user's prompt.
        await restorePrompt();
    }

    if (state === "configure") {
        void configureModel();
    } else if (state === "restore") {
        void restorePrompt();
    }
})();

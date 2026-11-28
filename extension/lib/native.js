import { DEFAULT_PROFILE_ID, NATIVE_HOST_NAME } from "./constants.js";
import { get, set } from "./store.js";

const PROFILE_RE = /^[A-Za-z0-9_-]{1,64}$/;

// Sends one snapshot to the Rust native-messaging host. The host validates the
// frame and writes %LOCALAPPDATA%\Claude Usage Monitor\{profile_id}.json, which
// the Windhawk mod reads. Best-effort: a missing host never breaks a refresh.
export async function sendSnapshotToNativeHost(snapshot) {
    try {
        let { claudeBridgeProfileId } = await get("claudeBridgeProfileId");

        // A fresh install has no profile chosen yet. account-1 is the widget's
        // first slot; the options page lets the user move this browser to
        // account-2 or account-3.
        if (claudeBridgeProfileId == null) {
            claudeBridgeProfileId = DEFAULT_PROFILE_ID;
            await set({ claudeBridgeProfileId });
        }

        if (
            typeof claudeBridgeProfileId !== "string" ||
            !PROFILE_RE.test(claudeBridgeProfileId)
        ) {
            return false;
        }

        // The bridge stores this for the widget; the permission is declared in
        // the manifest. Without a signed-in Chrome profile the field is null.
        let chromeEmail = null;
        try {
            const info = await chrome.identity.getProfileUserInfo({
                accountStatus: "ANY",
            });
            chromeEmail = info.email || null;
        } catch {
            /* send without email */
        }

        return await new Promise((resolve) => {
            chrome.runtime.sendNativeMessage(
                NATIVE_HOST_NAME,
                {
                    type: "snapshot",
                    profile_id: claudeBridgeProfileId,
                    snapshot: { ...snapshot, chromeEmail },
                },
                (response) => {
                    const error = chrome.runtime.lastError;

                    if (error) {
                        console.warn(
                            "[Claude Monitor] Native Messaging error:",
                            error.message,
                        );
                        resolve(false);
                        return;
                    }

                    if (!response?.ok) {
                        console.warn(
                            "[Claude Monitor] Snapshot was not saved:",
                            response,
                        );
                        resolve(false);
                        return;
                    }

                    console.info(
                        "[Claude Monitor] Snapshot saved:",
                        response.profile_id,
                    );
                    resolve(true);
                },
            );
        });
    } catch (error) {
        console.warn("[Claude Monitor] Failed to send snapshot:", error);
        return false;
    }
}

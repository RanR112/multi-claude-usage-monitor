// Promise wrappers around chrome.storage.local. Every module reads fresh state
// from storage instead of keeping a cache: the worker is stopped and restarted
// by Chrome at will, and the popup/bar write settings while it sleeps.

export function get(keys) {
    return chrome.storage.local.get(keys);
}

export function set(items) {
    return chrome.storage.local.set(items);
}

export function remove(keys) {
    return chrome.storage.local.remove(keys);
}

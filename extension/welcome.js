// First-install welcome page. Its only job is the bridge profile ID: the
// Windows widget reads account-1.json, account-2.json and account-3.json, and
// the bridge validates the same 1-64 character rule used here.

import { t as msg } from "./lib/strings.js";
import { DEFAULT_PROFILE_ID } from "./lib/constants.js";

const PROFILE_RE = /^[A-Za-z0-9_-]{1,64}$/;

document.querySelectorAll("[data-i18n]").forEach((el) => {
  el.textContent = msg(el.dataset.i18n);
});

const form = document.getElementById("profileForm");
const input = document.getElementById("profileId");
const statusEl = document.getElementById("status");

function setStatus(text, kind) {
  statusEl.textContent = text;
  statusEl.className = kind || "";
}

function showValidity(valid) {
  input.classList.toggle("invalid", !valid);
}

chrome.storage.local.get("claudeBridgeProfileId", ({ claudeBridgeProfileId }) => {
  input.value =
    typeof claudeBridgeProfileId === "string" &&
    PROFILE_RE.test(claudeBridgeProfileId)
      ? claudeBridgeProfileId
      : DEFAULT_PROFILE_ID;
  input.focus();
  input.select();
});

input.addEventListener("input", () => {
  const valid = PROFILE_RE.test(input.value.trim());
  showValidity(valid);
  setStatus(valid ? "" : msg("welcomeInvalid"), valid ? "" : "error");
});

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const value = input.value.trim();
  if (!PROFILE_RE.test(value)) {
    showValidity(false);
    setStatus(msg("welcomeInvalid"), "error");
    input.focus();
    return;
  }

  chrome.storage.local.set({ claudeBridgeProfileId: value }, () => {
    input.value = value;
    showValidity(true);
    setStatus(msg("welcomeSaved"), "ok");
  });
});

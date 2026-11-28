// ─── Claude Usage Monitor: Popup Script ──────────────────────────────────────
// Renders the stored snapshot; the service worker owns every network read.
// This page is an ES module, so it shares lib/strings.js and lib/format.js
// with the worker instead of duplicating them.

import { t as msg } from "./lib/strings.js";
import {
  formatCredits,
  formatDuration,
  formatResetDate,
  formatResetTime,
  formatClock,
  formatTimeUntil,
  formatShortDate,
  firstOfNextMonth,
  readingAge,
  formatTimestamp,
} from "./lib/format.js";
import { settleStreamWindows } from "./lib/usage.js";

const USAGE_URL = "https://claude.ai/settings/usage";
const SIGN_IN_URL = "https://claude.ai/login";
// Free plans have no usage page; the chat is where their limits show up.
const CHAT_URL = "https://claude.ai/new";
const HELP_URL = "https://claude-monitor.com/getting-started#troubleshooting";

// Must match FETCH_FAIL_STALE in lib/constants.js.
const FETCH_FAIL_STALE = 2;

// The background stores these two fallback labels in English; translate them
// at display time so readings saved by older versions still render.
function labelText(label) {
  if (label === "Not yet used") return msg("notYetUsed");
  if (label === "Weekly limit") return msg("weeklyLimitLbl");
  return label;
}

const SUBCARDS = ["fable", "sonnet", "opus", "design"];
// Per-sub-cap visibility. Tri-state: true = always show, false = always hide,
// undefined = auto (show only when the API returns data for it this week).
let cardPrefs = {};
let lastData = null;

// Optional cards selectable from the View menu (weekly sub-caps + daily routine).
const OPTIONAL_CARDS = [...SUBCARDS, "routine", "extra"];

// ── DOM refs ──────────────────────────────────────────────────────────────

const $ = (id) => document.getElementById(id);
const mainEl = $("main");
const noDataEl = $("noData");
const refreshBtn = $("refreshBtn");
const lastUpdated = $("lastUpdated");
const appVersionEl = $("appVersion");
const planBadgeEl = $("planBadge");
const orgSelect = $("orgSelect");
const openUsagePage = $("openUsagePage");
const openUsageLabel = $("openUsageLabel");
const intervalSelect = $("intervalSelect");
const settingsBtn = $("settingsBtn");
const subcapNote = $("subcapNote");

// No-data variants
const freePlanNotice = $("freePlanNotice");
const noDataGeneric = $("noDataGeneric");
const freePlanText = $("freePlanText");
const freePlanActionBtn = $("freePlanActionBtn");
const emptyTitle = $("emptyTitle");
const emptyText = $("emptyText");
const emptyBtn = $("emptyBtn");

const PAGE_BAR_PERMS = {
  origins: ["https://claude.ai/*"],
  permissions: ["scripting"],
};
let pageBarOn = false;

// Session
const sessionCard = $("sessionCard");
const sessionPct = $("sessionPct");
const sessionBar = $("sessionBar");
const sessionReset = $("sessionReset");
const sessionLabel = $("sessionLabel");
const sessionForecast = $("sessionForecast");
const sessionMsgs = $("sessionMsgs");
const sessionTick = $("sessionTick");
const sessionRingTick = $("sessionRingTick");

// Weekly
const weeklyPct = $("weeklyPct");
const weeklyBar = $("weeklyBar");
const weeklyReset = $("weeklyReset");
const weeklyLabel = $("weeklyLabel");
const weeklyForecast = $("weeklyForecast");
const weeklyTick = $("weeklyTick");
const weeklyRingTick = $("weeklyRingTick");

// Sparklines
const sessionSpark = $("sessionSpark");
const weeklySpark = $("weeklySpark");
const extraSpark = $("extraSpark");
const sparkTip = $("sparkTip");
const sparkToggle = $("sparkToggle");
const paceToggle = $("paceToggle");

// Fable
const fableCard = $("fableCard");
const fablePct = $("fablePct");
const fableBar = $("fableBar");
const fableReset = $("fableReset");
const fableLabel = $("fableLabel");

// Sonnet
const sonnetCard = $("sonnetCard");
const sonnetPct = $("sonnetPct");
const sonnetBar = $("sonnetBar");
const sonnetReset = $("sonnetReset");
const sonnetLabel = $("sonnetLabel");

// Opus
const opusCard = $("opusCard");
const opusPct = $("opusPct");
const opusBar = $("opusBar");
const opusReset = $("opusReset");
const opusLabel = $("opusLabel");

// Design
const designCard = $("designCard");
const designPct = $("designPct");
const designBar = $("designBar");
const designReset = $("designReset");
const designLabel = $("designLabel");

// Routine (daily runs)
const routineCard = $("routineCard");
const routinePct = $("routinePct");
const routineBar = $("routineBar");
const routineReset = $("routineReset");
const routineMenuItem = $("routineMenuItem");
const routineMenuCount = $("routineMenuCount");

// View menu (show/hide optional cards)
const viewWrap = $("viewWrap");
const viewBtn = $("viewBtn");
const viewMenu = $("viewMenu");
const viewAllBtn = $("viewAllBtn");
const cardsSection = $("cardsSection");
const themeDivider = $("themeDivider");
const themeSwatches = $("themeSwatches");
const fableMenuItem = $("fableMenuItem");
const sonnetMenuItem = $("sonnetMenuItem");
const opusMenuItem = $("opusMenuItem");
const designMenuItem = $("designMenuItem");
const fableMenuPct = $("fableMenuPct");
const sonnetMenuPct = $("sonnetMenuPct");
const opusMenuPct = $("opusMenuPct");
const designMenuPct = $("designMenuPct");
const extraMenuItem = $("extraMenuItem");
const extraMenuPct = $("extraMenuPct");

// Banners
const extraBanner = $("extraBanner");
const extraUsed = $("extraUsed");
const extraCap = $("extraCap");
const extraReset = $("extraReset");
const extraPct = $("extraPct");
const extraBar = $("extraBar");
const extraBalance = $("extraBalance");
const staleBanner = $("staleBanner");
const staleSubtitle = $("staleBannerSubtitle");
const signInBtn = $("signInBtn");
const fetchFailBanner = $("fetchFailBanner");
const fetchFailSubtitle = $("fetchFailSubtitle");
const retryBtn = $("retryBtn");
const cardsEl = $("cards");

// Ring gauges (Mixed & Grid layouts) + the layout picker
const sessionRing = $("sessionRing");
const sessionRingTxt = $("sessionRingTxt");
const weeklyRing = $("weeklyRing");
const weeklyRingTxt = $("weeklyRingTxt");
const routineRing = $("routineRing");
const routineRingTxt = $("routineRingTxt");
const layoutOptions = $("layoutOptions");

// ── Colour helpers ────────────────────────────────────────────────────────

function colorClass(pct) {
  if (pct < 50) return "green";
  if (pct < 80) return "yellow";
  return "red";
}

function applyColor(pctEl, barEl, pct) {
  const cls = colorClass(pct);
  ["green", "yellow", "red"].forEach((c) => {
    pctEl.classList.toggle(c, c === cls);
    barEl.classList.toggle(c, c === cls);
  });
}

// Drive a ring gauge from a percentage. pathLength=100 means the dash value is
// the raw percent ("<pct> 100"); colour uses the same thresholds as the bars.
function setRing(valEl, txtEl, pct, label) {
  if (!valEl) return;
  const p = Math.min(100, Math.max(0, Math.round(pct)));
  valEl.setAttribute("stroke-dasharray", `${p} 100`);
  ["green", "yellow", "red"].forEach((c) =>
    valEl.classList.toggle(c, c === colorClass(pct)),
  );
  if (txtEl) txtEl.textContent = label;
}

// ── Theme ───────────────────────────────────────────────────────────────────

const THEMES = ["clay", "slate", "violet", "midnight", "paper", "cool"];

function applyTheme(theme) {
  const th = THEMES.includes(theme) ? theme : "clay";
  document.documentElement.setAttribute("data-theme", th);
  themeSwatches?.querySelectorAll(".theme-swatch").forEach((sw) => {
    const on = sw.dataset.theme === th;
    sw.classList.toggle("active", on);
    sw.setAttribute("aria-pressed", on ? "true" : "false");
  });
}

function setTheme(theme) {
  const th = THEMES.includes(theme) ? theme : "clay";
  applyTheme(th);
  chrome.storage.local.set({ theme: th });
  mirrorTheme(th);
}

// chrome.storage is async, so the first paint would flash the default Clay
// theme before the saved one applies. Mirror the choice in localStorage and
// apply it synchronously at startup; chrome.storage stays the source of truth.
function mirrorTheme(th) {
  try {
    localStorage.setItem("theme", th);
  } catch {
    /* e.g. private mode */
  }
}

function readThemeMirror() {
  try {
    return localStorage.getItem("theme");
  } catch {
    return null;
  }
}

// ── Layout (Mixed / Grid / List; selectable from the View menu) ───────────────

const LAYOUTS = ["classic", "hybrid", "bento", "list"];

function applyLayout(layout) {
  const l = LAYOUTS.includes(layout) ? layout : "classic";
  document.documentElement.setAttribute("data-layout", l);
  layoutOptions?.querySelectorAll(".layout-option").forEach((opt) => {
    opt.setAttribute(
      "aria-pressed",
      opt.dataset.layout === l ? "true" : "false",
    );
  });
}

function setLayout(layout) {
  const l = LAYOUTS.includes(layout) ? layout : "classic";
  applyLayout(l);
  chrome.storage.local.set({ layout: l });
  mirrorLayout(l);
}

function mirrorLayout(l) {
  try {
    localStorage.setItem("layout", l);
  } catch {
    /* e.g. private mode */
  }
}

function readLayoutMirror() {
  try {
    return localStorage.getItem("layout");
  } catch {
    return null;
  }
}

// ── Render ────────────────────────────────────────────────────────────────

// The worker's last refresh outcome ({reason, at}) and the auth backoff, kept
// here because the empty state is picked from them.
let lastRefreshState = null;
let authBackoffState = null;

const EMPTY_STATES = {
  signedOut: {
    title: "emptySignedOutTitle",
    text: "emptySignedOutText",
    btn: "signIn",
    action: "sign-in",
  },
  org: {
    title: "emptyOrgTitle",
    text: "emptyOrgText",
    btn: "retry",
    action: "retry",
  },
  fail: { title: "emptyFailTitle", btn: "retry", action: "retry" },
  loading: { title: "emptyLoading" },
};

// With no reading to show, say why, most actionable first: an expired
// claude.ai session is the top support case, and it used to hide behind a
// "load your stats" button that opened a usage page. A Free account gets the
// bar offer (its only source of figures); "loading" only while nothing has
// been tried yet. Anything left over is a read that failed.
function emptyState() {
  const reason = lastRefreshState?.reason;
  if ((authBackoffState?.fails ?? 0) > 0 || reason === "auth-failed")
    return "signedOut";
  if (reason === "org-not-found") return "org";
  if (currentPlan?.label === "Free") return "free";
  if (reason === "api-fetch-failed" || reason === "api-data-rejected")
    return "fail";
  if (!lastRefreshState || refreshInFlight || orgSwitching) return "loading";
  // A good read with nothing stored: the reading was just cleared (account or
  // org switch) and the next one is on its way.
  if (reason === "ok") return "loading";
  return "fail";
}

function showNoData() {
  mainEl.style.display = "none";
  noDataEl.style.display = "block";
  const state = emptyState();
  const free = state === "free";
  if (freePlanNotice) freePlanNotice.style.display = free ? "block" : "none";
  if (noDataGeneric)
    noDataGeneric.style.display = free ? "none" : "block";
  if (free) {
    renderFreePlanNotice();
    return;
  }
  const s = EMPTY_STATES[state];
  emptyTitle.textContent = msg(s.title);
  emptyText.textContent = s.text ? msg(s.text) : "";
  emptyText.hidden = !s.text;
  emptyBtn.textContent = s.btn ? msg(s.btn) : "";
  emptyBtn.hidden = !s.btn;
  emptyBtn.dataset.action = s.action || "";
}

// The bar is the only way to read Free-plan limits, so the notice offers it.
// Once it is on, all that is missing is a message to read them from.
function renderFreePlanNotice() {
  if (!freePlanText || !freePlanActionBtn) return;
  freePlanText.textContent = pageBarOn
    ? msg("freeTextOn")
    : msg("freeTextOff");
  freePlanActionBtn.textContent = pageBarOn
    ? msg("openClaude")
    : msg("turnOn");
}

function refreshPageBarState() {
  chrome.storage.local.get("pageBar", ({ pageBar }) => {
    chrome.permissions.contains(PAGE_BAR_PERMS, (granted) => {
      pageBarOn = Boolean(pageBar?.enabled && granted);
      if (noDataEl.style.display !== "none") renderFreePlanNotice();
    });
  });
}

function render(data) {
  data = settleStreamWindows(data);
  if (!data) {
    // Cleared too: a reading removed on an org or account switch must not
    // come back from a later re-render.
    lastData = null;
    showNoData();
    return;
  }

  const {
    session,
    weekly,
    fable,
    sonnet,
    opus,
    design,
    extra,
    routine,
    prepaidBalance,
    lastUpdated: ts,
  } = data;
  lastData = data;
  const hasSomething =
    (session?.percentage ?? null) !== null ||
    (weekly?.percentage ?? null) !== null ||
    (fable?.percentage ?? null) !== null ||
    (sonnet?.percentage ?? null) !== null ||
    (opus?.percentage ?? null) !== null ||
    (design?.percentage ?? null) !== null;

  if (!hasSomething) {
    showNoData();
    return;
  }

  mainEl.style.display = "block";
  noDataEl.style.display = "none";

  // ── Session ──────────────────────────────────────────────────────────
  // Verified Ultra accounts have no 5-hour limit, so no card either, as on
  // claude.ai's own usage page.
  sessionCard.style.display = data.meta?.noSession ? "none" : "";
  const sPct = session?.percentage ?? null;
  if (sPct !== null) {
    const p = Math.min(100, Math.max(0, Math.round(sPct)));
    sessionPct.textContent = `${p}%`;
    sessionBar.style.width = `${p}%`;
    applyColor(sessionPct, sessionBar, sPct);
    setRing(sessionRing, sessionRingTxt, sPct, `${p}%`);
  } else {
    sessionPct.textContent = "–";
    setRing(sessionRing, sessionRingTxt, 0, "–");
  }

  const sReset = formatTimeUntil(session?.resetTime);
  const sStarted = sReset ? formatResetTime(session?.resetTime) : "";
  sessionReset.textContent = sReset
    ? sStarted
      ? `${sReset} (${sStarted})`
      : sReset
    : labelText(session?.label) || msg("resetTimeUnknown");
  sessionLabel.textContent = "";

  // ── Weekly ───────────────────────────────────────────────────────────
  const wPct = weekly?.percentage ?? null;
  if (wPct !== null) {
    const p = Math.min(100, Math.max(0, Math.round(wPct)));
    weeklyPct.textContent = `${p}%`;
    weeklyBar.style.width = `${p}%`;
    applyColor(weeklyPct, weeklyBar, wPct);
    setRing(weeklyRing, weeklyRingTxt, wPct, `${p}%`);
  } else {
    weeklyPct.textContent = "–";
    setRing(weeklyRing, weeklyRingTxt, 0, "–");
  }

  const wReset = formatTimeUntil(weekly?.resetTime);
  const wDate = wReset ? formatResetDate(weekly?.resetTime) : "";
  weeklyReset.textContent = wReset
    ? wDate
      ? `${wReset} (${wDate})`
      : wReset
    : labelText(weekly?.label) || msg("resetDayUnknown");
  weeklyLabel.textContent = "";

  // ── Pace forecast and messages left ─────────────────────────────────
  renderPace(data);

  // ── Weekly sub-caps (always selectable from the filter menu) ─────────
  renderSubCard("fable", fable, fableCard, fablePct, fableBar, fableReset, weekly?.resetTime);
  renderSubCard("sonnet", sonnet, sonnetCard, sonnetPct, sonnetBar, sonnetReset, weekly?.resetTime);
  renderSubCard("opus", opus, opusCard, opusPct, opusBar, opusReset, weekly?.resetTime);
  renderSubCard("design", design, designCard, designPct, designBar, designReset, weekly?.resetTime);

  // Compact sub-caps hide their reset rows; one shared note covers them all.
  if (subcapNote) {
    const anySubcap = [fableCard, sonnetCard, opusCard, designCard].some(
      (el) => el.style.display !== "none",
    );
    subcapNote.style.display = anySubcap ? "block" : "none";
  }

  // ── Daily routine runs (count-based; shown whenever the API returns it) ─
  renderRoutineCard(routine);

  // ── Usage credits (mirrors claude.ai /usage) ─────────────────────────
  if (extraOffered(extra) && cardVisible("extra", true)) {
    extraBanner.style.display = "flex";
    extraUsed.textContent = formatCredits(extra.usedCredits, extra.currency);
    extraCap.textContent = formatCredits(extra.monthlyLimit, extra.currency);

    // Show the true utilisation in text (e.g. 1302%) like /usage; clamp only
    // the bar fill. out_of_credits forces the full red "used up" treatment.
    const rawPct = Number.isFinite(extra.utilization)
      ? extra.utilization
      : (extra.usedCredits / extra.monthlyLimit) * 100;
    const barPct = Math.min(100, Math.max(0, rawPct));
    extraPct.textContent = `${Math.round(rawPct)}%`;
    extraBar.style.width = `${barPct}%`;
    applyColor(extraPct, extraBar, extra.outOfCredits ? 100 : rawPct);
    extraBanner.classList.toggle(
      "over",
      Boolean(extra.outOfCredits) || rawPct >= 100,
    );
    extraBanner.title = extra.outOfCredits
      ? creditsReasonText(extra.disabledReason)
      : "";

    extraBalance.textContent = prepaidBalance
      ? msg(
          "balance",
          formatCredits(prepaidBalance.amount, prepaidBalance.currency),
        )
      : "";

    // Prefer the API's real reset (disabled_until); else credits reset on the
    // 1st. Only if it is still ahead: disabled_until keeps the timestamp of a
    // past cycle once the account is re-enabled.
    const apiReset = Number(extra.resetTime);
    const reset =
      Number.isFinite(apiReset) && apiReset > Date.now()
        ? apiReset
        : firstOfNextMonth();
    const xReset = formatTimeUntil(reset);
    extraReset.textContent = xReset
      ? `${xReset} (${formatShortDate(reset)})`
      : msg("resetsMonthly");
  } else {
    extraBanner.style.display = "none";
  }

  // ── Sparklines ───────────────────────────────────────────────────────
  renderSparklines(data);

  // ── Timestamp ────────────────────────────────────────────────────────
  clearRefreshError();
  lastUpdated.textContent = formatTimestamp(ts);

  // ── Optional-cards menu ───────────────────────────────────────────────
  renderViewMenu(data);
}

// ── Pace forecast and messages left ─────────────────────────────────────────
// Both are computed by the worker (`forecast`, `msgLeft`); the popup only
// decides whether they still describe the window on screen.

const SAME_WINDOW_MS = 60 * 1000; // resets_at jitters between reads
const FORECAST_MAX_AGE_MS = 30 * 60 * 1000;

let forecastState = null;
let msgLeftState = null;

// The reset time is already on the line above, so only the forecast is shown
// here; the badge tooltip and the bar carry both (forecastLine).
function forecastText(win, bucket) {
  const now = Date.now();
  if (!win || !(Number(forecastState?.at) > now - FORECAST_MAX_AGE_MS))
    return null;
  const eta = Number(win.eta);
  const reset = Number(win.reset);
  const current = Number(bucket?.resetTime);
  if (!Number.isFinite(eta) || !Number.isFinite(reset) || !Number.isFinite(current))
    return null;
  if (eta <= now || eta >= reset || Math.abs(reset - current) > SAME_WINDOW_MS)
    return null;
  return msg("forecastAt", formatClock(eta));
}

function msgsLeftFor(session) {
  const m = msgLeftState;
  const reset = Number(session?.resetTime);
  if (!m || !Number.isFinite(m.n) || m.n < 1 || !Number.isFinite(reset) || reset <= Date.now())
    return null;
  return Math.abs(Number(m.reset) - reset) <= SAME_WINDOW_MS ? m : null;
}

function setPaceRow(el, text, title, ahead = false) {
  if (!el) return;
  el.textContent = text || "";
  el.title = title || "";
  el.hidden = !text;
  el.classList.toggle("ahead", ahead);
}

function renderPace(data) {
  // A spent weekly limit blocks every chat: the session's pace says nothing then.
  const spent =
    (data?.weekly?.percentage ?? 0) >= 100 &&
    !(Number(data?.weekly?.resetTime) <= Date.now());
  const session = spent
    ? null
    : paceLine(forecastState?.session, data?.session, SPARK_SESSION_SPAN, false);
  const weekly = paceLine(
    forecastState?.weekly,
    data?.weekly,
    SPARK_WEEKLY_SPAN,
    true,
  );
  setPaceRow(sessionForecast, session?.text, "", Boolean(session?.ahead));
  setPaceRow(weeklyForecast, weekly?.text, "", Boolean(weekly?.ahead));
  setPaceMark(sessionTick, sessionRingTick, paceStanding(data?.session, SPARK_SESSION_SPAN));
  setPaceMark(weeklyTick, weeklyRingTick, paceStanding(data?.weekly, SPARK_WEEKLY_SPAN));
  const left = spent ? null : msgsLeftFor(data?.session);
  setPaceRow(sessionMsgs, left && msg("msgsLeft", left.n), left && msg("msgsLeftTitle", left.basedOn));
}

// ── Pace marker ──────────────────────────────────────────────────────────────
// Where the bar would be now if the window's limit were used evenly from its
// start to its reset: the 5-hour session runs from its first message to
// resets_at, the week is the 7 days before resets_at. A fill past the mark is
// using the window faster than it lasts.

const PACE_AHEAD_POINTS = 10; // session line only
const PACE_AHEAD_FROM = 25; // % of the window gone
const PACE_RING_INNER = 15.5; // ring stroke spans r 17 to 21 (r 19, width 4)
const PACE_RING_OUTER = 22; // the viewBox edge

// On by default, like the trend line.
let showPaceMarker = true;

function evenPace(resetTime, spanMs) {
  const reset = Number(resetTime);
  const now = Date.now();
  if (!Number.isFinite(reset) || reset <= now) return null;
  const gone = 1 - (reset - now) / spanMs;
  // A reset further away than one window is not this window's: no mark.
  return gone >= 0 ? Math.min(1, gone) * 100 : null;
}

// Null without a reset in this window. `by` is the share as shown (rounded);
// ahead and within only once the window is far enough along to judge.
function paceStanding(bucket, spanMs) {
  const even = evenPace(bucket?.resetTime, spanMs);
  if (even === null) return null;
  const by = Math.round(even);
  const pct = bucket?.percentage;
  const judged = even >= PACE_AHEAD_FROM && Number.isFinite(pct) && pct < 100;
  return { even, by, ahead: judged && pct > by, within: judged && pct <= by, pct };
}

// The forecast when there is one (it says more); otherwise a warning when the
// reading is ahead of an even pace (`weekly`: by any point; the session: by
// PACE_AHEAD_POINTS). Ahead is measured, not estimated, so it takes the usage
// amber (.pace-row.ahead). Within an even pace there is no line: the hover
// says so.
function paceLine(win, bucket, spanMs, weekly) {
  const forecast = forecastText(win, bucket);
  if (forecast) return { text: forecast, ahead: false };
  if (!showPaceMarker) return null;
  const s = paceStanding(bucket, spanMs);
  if (!s?.ahead || (!weekly && s.pct - s.even < PACE_AHEAD_POINTS)) return null;
  return { text: msg("paceAhead", s.by), ahead: true };
}

function paceTitle(s) {
  if (!s) return "";
  if (s.ahead) return msg("paceAhead", s.by);
  if (s.within) return msg("paceWithin", s.by);
  return msg("paceEven", s.by);
}

function setPaceMark(tickEl, ringTickEl, standing) {
  const on = showPaceMarker && standing !== null;
  const even = standing?.even;
  const title = paceTitle(standing);
  if (tickEl) {
    tickEl.hidden = !on;
    if (on) tickEl.style.left = `${even}%`;
    tickEl.parentElement.title = title;
  }
  if (ringTickEl) {
    ringTickEl.setAttribute("visibility", on ? "visible" : "hidden");
    if (on) {
      // The ring starts at 12 o'clock and fills clockwise.
      const angle = (even / 100) * 2 * Math.PI;
      const x = (r) => (22 + r * Math.sin(angle)).toFixed(2);
      const y = (r) => (22 - r * Math.cos(angle)).toFixed(2);
      ringTickEl.setAttribute("x1", x(PACE_RING_INNER));
      ringTickEl.setAttribute("y1", y(PACE_RING_INNER));
      ringTickEl.setAttribute("x2", x(PACE_RING_OUTER));
      ringTickEl.setAttribute("y2", y(PACE_RING_OUTER));
    }
    const ring = ringTickEl.ownerSVGElement;
    if (ring) {
      // The ring is decorative (aria-hidden); the title is for the mouse only.
      let tip = ring.querySelector("title");
      if (!tip) {
        tip = document.createElementNS(SVG_NS, "title");
        ring.prepend(tip);
      }
      tip.textContent = title;
    }
  }
  // The bar is 6px tall: the card's big figure is the easier thing to hover.
  const pctEl = (tickEl || ringTickEl)
    ?.closest(".card")
    ?.querySelector(".card-pct");
  if (pctEl) pctEl.title = title;
}

function renderPaceToggle() {
  paceToggle?.classList.toggle("on", showPaceMarker);
}

function togglePaceMarker() {
  showPaceMarker = !showPaceMarker;
  chrome.storage.local.set({ showPaceMarker });
  renderPaceToggle();
  if (lastData) renderPace(lastData);
}

// ── Sparklines ───────────────────────────────────────────────────────────────
// Drawn from the local history series the background worker writes. The number
// says where you are; the curve says how you got there.

const SVG_NS = "http://www.w3.org/2000/svg";
const SPARK_W = 100;
const SPARK_H = 24;
const SPARK_PAD = 1.5; // keeps the stroke off the edges
const SPARK_MIN_POINTS = 2;
const SPARK_SESSION_SPAN = 5 * 60 * 60 * 1000;
const SPARK_WEEKLY_SPAN = 7 * 24 * 60 * 60 * 1000;

// A hole cuts the line, but "how long is a hole" depends on the span drawn. A
// fixed threshold would shred the weekly curve every night the browser is shut,
// so it scales with the window and only bottoms out near the sampling interval.
const SPARK_GAP_MIN_MS = 45 * 60 * 1000;
const SPARK_GAP_RATIO = 0.08;

function gapFor(spanMs) {
  return Math.max(SPARK_GAP_MIN_MS, spanMs * SPARK_GAP_RATIO);
}

let historySeries = [];
// Samples before this belong to another org or account (set by the worker on
// a switch); they stay stored but are never drawn.
let historyCutAt = 0;
// On by default: the curve is the reason the history is collected at all.
let showSparkline = true;

for (const el of [sessionSpark, weeklySpark, extraSpark]) bindSparkHover(el);

function renderSparklines(data) {
  const hint = $("sparkHint");
  if (!showSparkline) {
    for (const el of [sessionSpark, weeklySpark, extraSpark]) {
      if (el) {
        el.style.display = "none";
        sparkMeta.delete(el);
      }
    }
    if (hint) hint.hidden = true;
    return;
  }
  const now = Date.now();
  const sessionFrom = windowStart(data?.session?.resetTime, SPARK_SESSION_SPAN);
  const sessionState = renderSpark(
    sessionSpark,
    seriesFor(sessionFrom, (s) => s.buckets?.session?.pct),
    // The API reports whole percentages, so light use reads 0 for a long while.
    // A flat line on the floor is honest and still looks like a broken chart.
    {
      max: 100,
      floor: 10,
      hideWhenFlatZero: true,
      gapMs: gapFor(SPARK_SESSION_SPAN),
      label: msg("sparkSession"),
      fmt: pctText,
      from: sessionFrom,
      to: now,
    },
  );
  const weeklyFrom = windowStart(data?.weekly?.resetTime, SPARK_WEEKLY_SPAN);
  const weeklyState = renderSpark(
    weeklySpark,
    seriesFor(weeklyFrom, (s) => s.buckets?.weekly?.pct),
    {
      max: 100,
      floor: 10,
      hideWhenFlatZero: true,
      gapMs: gapFor(SPARK_WEEKLY_SPAN),
      label: msg("sparkWeekly"),
      fmt: pctText,
      from: weeklyFrom,
      to: now,
    },
  );
  const currency = data?.extra?.currency || "USD";
  const monthStart = startOfMonth();
  renderSpark(
    extraSpark,
    seriesFor(monthStart, (s) => s.spend?.used),
    // Nothing spent yet draws a flat line on the floor: honest, but only noise.
    {
      floor: 1,
      hideWhenFlatZero: true,
      gapMs: gapFor(now - monthStart),
      label: msg("sparkSpent"),
      fmt: (v) => formatCredits(v, currency),
      from: monthStart,
      to: now,
    },
  );
  // A curve missing because its history starts late (renderSpark 'waiting'):
  // the menu says which, or just why when both are.
  const waiting = [
    [sessionState, "sparkSession"],
    [weeklyState, "sparkWeekly"],
  ].filter(([s]) => s === "waiting");
  if (hint) {
    hint.hidden = !waiting.length;
    hint.textContent =
      waiting.length === 1
        ? msg("trendWaitingFor", msg(waiting[0][1]))
        : msg("trendWaiting");
  }
}

// Start of the live reset window, so the curve never crosses a reset: that would
// draw a cliff back to zero and read as usage dropping.
function windowStart(resetTime, spanMs) {
  const now = Date.now();
  const reset = Number(resetTime);
  return Number.isFinite(reset) && reset > now ? reset - spanMs : now - spanMs;
}

function seriesFor(fromTs, valueOf) {
  const out = [];
  const from = Math.max(fromTs, historyCutAt);
  for (const sample of historySeries) {
    if (!sample || !Number.isFinite(sample.t) || sample.t < from) continue;
    const raw = valueOf(sample);
    // A missing reading is a hole in the curve, never a zero.
    if (raw === null || raw === undefined || !Number.isFinite(Number(raw)))
      continue;
    out.push({ t: sample.t, v: Number(raw) });
  }
  return out;
}

const SPARK_MIN_COVER = 0.5;

// Returns 'drawn', 'waiting' (not drawn because the history starts late in
// the window: a fresh install, a copy that was off) or 'empty' (nothing worth
// drawing, or a window that just reset and has no curve yet, which is normal).
function renderSpark(el, points, opts) {
  if (!el) return "empty";
  while (el.firstChild) el.removeChild(el.firstChild);
  sparkMeta.delete(el);

  const values = points.map((p) => p.v);
  const maxV = values.length ? Math.max(...values) : 0;
  const minV = values.length ? Math.min(...values) : 0;
  if (!points.length || (opts.hideWhenFlatZero && maxV <= 0)) {
    el.style.display = "none";
    return "empty";
  }
  const anchored = Number.isFinite(opts.from) && Number.isFinite(opts.to);
  if (
    points.length < SPARK_MIN_POINTS ||
    (anchored &&
      opts.to - points[0].t < SPARK_MIN_COVER * (opts.to - opts.from))
  ) {
    el.style.display = "none";
    // Late means a hole at the start longer than the one that cuts a curve.
    return anchored && points[0].t - opts.from > SPARK_GAP_MIN_MS
      ? "waiting"
      : "empty";
  }

  const top = Math.min(opts.max ?? Infinity, Math.max(opts.floor, maxV * 1.3));
  const t0 = Number.isFinite(opts.from) ? opts.from : points[0].t;
  const t1 = Number.isFinite(opts.to) ? opts.to : points[points.length - 1].t;
  const span = Math.max(t1 - t0, 1);
  // Clamped so a sample from a skewed clock can't draw outside the viewBox.
  const x = (t) =>
    (Math.min(Math.max((t - t0) / span, 0), 1) * SPARK_W).toFixed(2);
  const y = (v) =>
    (SPARK_PAD + (1 - Math.min(v / top, 1)) * (SPARK_H - SPARK_PAD * 2)).toFixed(
      2,
    );

  sparkMeta.set(el, { points, t0, span, fmt: opts.fmt });

  for (const segment of splitOnGaps(points, opts.gapMs)) {
    const line = segment
      .map((p, i) => `${i ? "L" : "M"}${x(p.t)},${y(p.v)}`)
      .join(" ");
    if (segment.length > 1) {
      const last = segment[segment.length - 1];
      el.appendChild(
        sparkPath(
          "spark-area",
          `M${x(segment[0].t)},${SPARK_H} ${line.replace(/^M/, "L")} L${x(last.t)},${SPARK_H} Z`,
        ),
      );
      el.appendChild(sparkPath("spark-line", line));
    } else {
      // A lone point between two gaps still deserves a mark; round caps draw it.
      el.appendChild(
        sparkPath("spark-line", `${line} L${x(segment[0].t)},${y(segment[0].v)}`),
      );
    }
  }

  el.setAttribute(
    "aria-label",
    msg("sparkRange", opts.label, opts.fmt(minV), opts.fmt(maxV)),
  );
  el.style.display = "block";
  return "drawn";
}

// ── Sparkline hover readout ──────────────────────────────────────────────────
// The curve answers "how did I get here"; hovering answers "what was it at 3:20
// exactly". It snaps to the nearest stored sample and never interpolates.

const sparkMeta = new WeakMap();

function bindSparkHover(el) {
  if (!el) return;
  el.addEventListener("mousemove", (event) => showSparkTip(el, event));
  el.addEventListener("mouseleave", () => hideSparkTip(el));
}

function nearestSample(points, t) {
  let best = points[0];
  for (const p of points) {
    if (Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
  }
  return best;
}

// A weekly curve spans days, so the hour alone would be ambiguous there.
function sparkTipTime(t, spanMs) {
  const d = new Date(t);
  const time = d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  return spanMs > 24 * 60 * 60 * 1000
    ? `${d.toLocaleDateString("en-US", { weekday: "short" })} ${time}`
    : time;
}

function showSparkTip(el, event) {
  const meta = sparkMeta.get(el);
  const rect = el.getBoundingClientRect();
  if (!meta || !sparkTip || !rect.width) return;

  const frac = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1);
  const point = nearestSample(meta.points, meta.t0 + frac * meta.span);

  sparkTip.textContent = `${sparkTipTime(point.t, meta.span)} · ${meta.fmt(point.v)}`;
  sparkTip.hidden = false;

  // Anchored on the sample, not on the cursor, so the number and the mark on the
  // curve always point at the same reading.
  const px = rect.left + ((point.t - meta.t0) / meta.span) * rect.width;
  const maxLeft = document.documentElement.clientWidth - sparkTip.offsetWidth - 4;
  sparkTip.style.left = `${Math.round(Math.min(Math.max(px - sparkTip.offsetWidth / 2, 4), maxLeft))}px`;
  sparkTip.style.top = `${Math.round(rect.top - sparkTip.offsetHeight - 4)}px`;
  drawSparkCursor(el, meta, point);
}

function drawSparkCursor(el, meta, point) {
  let cursor = el.querySelector(".spark-cursor");
  if (!cursor) {
    cursor = document.createElementNS(SVG_NS, "line");
    cursor.setAttribute("class", "spark-cursor");
    cursor.setAttribute("y1", "0");
    cursor.setAttribute("y2", String(SPARK_H));
    el.appendChild(cursor);
  }
  const cx = (((point.t - meta.t0) / meta.span) * SPARK_W).toFixed(2);
  cursor.setAttribute("x1", cx);
  cursor.setAttribute("x2", cx);
}

function hideSparkTip(el) {
  if (sparkTip) sparkTip.hidden = true;
  el.querySelector(".spark-cursor")?.remove();
}

function sparkPath(className, d) {
  const node = document.createElementNS(SVG_NS, "path");
  node.setAttribute("class", className);
  node.setAttribute("d", d);
  return node;
}

// A hole this long means refreshes failed; the line is cut there rather than
// interpolated across data we never read. Unless both sides read the same:
// every curve is drawn inside one reset window, where usage only grows, so
// equal ends pin every value in between.
function splitOnGaps(points, gapMs) {
  const segments = [];
  let current = [points[0]];
  for (let i = 1; i < points.length; i++) {
    if (points[i].t - points[i - 1].t > gapMs && points[i].v !== points[i - 1].v) {
      segments.push(current);
      current = [];
    }
    current.push(points[i]);
  }
  segments.push(current);
  return segments;
}

function renderSparkToggle() {
  sparkToggle?.classList.toggle("on", showSparkline);
}

function toggleSparkline() {
  showSparkline = !showSparkline;
  chrome.storage.local.set({ showSparkline });
  renderSparkToggle();
  // Not guarded on lastData: hiding the curves needs no usage data, and the
  // series itself is enough to draw them back.
  renderSparklines(lastData);
}

function pctText(value) {
  return `${Math.round(value)}%`;
}

function startOfMonth() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
}

// ── Usage-credits helper ─────────────────────────────────────────────────────

// Short reason for the "used up" state, shown as the credits-banner tooltip.
function creditsReasonText(reason) {
  if (reason === "self_selected_spend_limit_reached")
    return msg("spendLimitMonthly");
  if (reason === "org_level_disabled_until") return msg("spendLimitOrg");
  return msg("spendLimit");
}

// ── Sub-card rendering ──────────────────────────────────────────────────────

// A sub-cap is offered only when the API is actually returning a weekly cap for
// it. Anthropic exposes e.g. a Fable weekly cap while folding Opus and Sonnet
// into the all-models weekly limit, so those cards must not appear at 0%.
function subcapOffered(_key, hasData) {
  return hasData;
}

// Tri-state visibility: explicit pref wins, otherwise show only when there's data.
function cardVisible(key, hasData) {
  const pref = cardPrefs[key];
  return pref === true ? true : pref === false ? false : hasData;
}

function renderSubCard(key, bucket, cardEl, pctEl, barEl, resetEl, weeklyResetTime) {
  const pct = bucket?.percentage ?? null;
  const hasData = pct !== null;
  if (!subcapOffered(key, hasData) || !cardVisible(key, hasData)) {
    cardEl.style.display = "none";
    return;
  }
  cardEl.style.display = "block";

  // The plan includes this sub-cap, so no data this week means 0% used.
  const p = hasData ? Math.min(100, Math.max(0, Math.round(pct))) : 0;
  pctEl.textContent = `${p}%`;
  barEl.style.width = `${p}%`;
  applyColor(pctEl, barEl, hasData ? pct : 0);
  setRing($(`${key}Ring`), $(`${key}RingTxt`), hasData ? pct : 0, `${p}`);

  // Sub-caps reset with the weekly window, so fall back to the weekly reset.
  const resetTime = bucket?.resetTime ?? weeklyResetTime ?? null;
  const reset = formatTimeUntil(resetTime);
  const date = reset ? formatResetDate(resetTime) : "";
  resetEl.textContent = reset
    ? date
      ? `${reset} (${date})`
      : reset
    : labelText(bucket?.label) || msg("resetDayUnknown");
  // Compact sub-caps hide the reset row; expose it on hover instead.
  cardEl.title = resetEl.textContent;
}

// ── Routine-runs card ───────────────────────────────────────────────────────

// The plan exposes a routine budget when it returns a positive limit.
function routineOffered(routine) {
  const limit = Number(routine?.limit);
  return Number.isFinite(limit) && limit > 0;
}

// Credits banner is filter-listed only when there's a real spend limit to show.
function extraOffered(extra) {
  return Boolean(extra && extra.monthlyLimit > 0);
}

// Count-based (`used / limit`), not a percentage. The API returns no reset
// timestamp, so the reset is labelled generically.
function renderRoutineCard(routine) {
  const offered = routineOffered(routine);
  if (!offered || !cardVisible("routine", offered)) {
    routineCard.style.display = "none";
    return;
  }
  routineCard.style.display = "block";

  const used = Math.max(0, routine.used ?? 0);
  const limit = routine.limit;
  const pct = Math.min(100, Math.max(0, (used / limit) * 100));
  routinePct.textContent = `${used} / ${limit}`;
  routineBar.style.width = `${pct}%`;
  applyColor(routinePct, routineBar, pct);
  setRing(routineRing, routineRingTxt, pct, `${used}`);
  routineReset.textContent = msg("resetsDaily");
  routineCard.title = msg("resetsDaily");
}

// ── Optional-cards menu ─────────────────────────────────────────────────────

function renderViewMenu(data) {
  // Only sub-caps the plan offers (or that already have data) are listed.
  const offered = {
    fable: subcapOffered("fable", (data?.fable?.percentage ?? null) !== null),
    opus: subcapOffered("opus", (data?.opus?.percentage ?? null) !== null),
    sonnet: subcapOffered("sonnet", (data?.sonnet?.percentage ?? null) !== null),
    design: subcapOffered("design", (data?.design?.percentage ?? null) !== null),
  };
  const routineOff = routineOffered(data?.routine);
  const extraOff = extraOffered(data?.extra);
  const anyOffered =
    offered.fable ||
    offered.opus ||
    offered.sonnet ||
    offered.design ||
    routineOff ||
    extraOff;
  // The options menu is always available (it hosts the theme picker); only the
  // card-toggle section follows the plan's sub-caps.
  if (cardsSection) cardsSection.style.display = anyOffered ? "block" : "none";
  if (themeDivider) themeDivider.style.display = anyOffered ? "block" : "none";

  updateMenuItem("fable", offered.fable, data?.fable?.percentage, fableMenuItem, fableMenuPct);
  updateMenuItem("opus", offered.opus, data?.opus?.percentage, opusMenuItem, opusMenuPct);
  updateMenuItem("sonnet", offered.sonnet, data?.sonnet?.percentage, sonnetMenuItem, sonnetMenuPct);
  updateMenuItem("design", offered.design, data?.design?.percentage, designMenuItem, designMenuPct);
  updateRoutineMenuItem(routineOff, data?.routine);
  const extraPctVal = extraOff
    ? Number.isFinite(data.extra.utilization)
      ? data.extra.utilization
      : (data.extra.usedCredits / data.extra.monthlyLimit) * 100
    : null;
  updateMenuItem("extra", extraOff, extraPctVal, extraMenuItem, extraMenuPct);

  if (viewAllBtn) {
    const keys = OPTIONAL_CARDS.filter((k) =>
      k === "routine" ? routineOff : k === "extra" ? extraOff : offered[k],
    );
    const allShown =
      keys.length > 0 &&
      keys.every((k) =>
        cardVisible(
          k,
          k === "routine"
            ? true
            : k === "extra"
              ? extraOff
              : (data?.[k]?.percentage ?? null) !== null,
        ),
      );
    viewAllBtn.textContent = allShown ? msg("deselectAll") : msg("selectAll");
  }
}

function updateMenuItem(key, offered, pct, itemEl, pctEl) {
  if (!itemEl) return;
  itemEl.style.display = offered ? "flex" : "none";
  if (!offered) return;
  const hasData = (pct ?? null) !== null;
  itemEl.classList.toggle("on", cardVisible(key, hasData));
  // Dim when nothing was used this week (no data, or a 0% reading) so an idle
  // sub-cap doesn't read as bold next to active ones.
  itemEl.classList.toggle("no-usage", !hasData || Math.round(pct) === 0);
  if (pctEl) pctEl.textContent = hasData ? `${Math.round(pct)}%` : "–";
}

// Routine has no percentage, just a used / limit count.
function updateRoutineMenuItem(offered, routine) {
  if (!routineMenuItem) return;
  routineMenuItem.style.display = offered ? "flex" : "none";
  if (!offered) return;
  routineMenuItem.classList.toggle("on", cardVisible("routine", true));
  const used = Math.max(0, Number(routine?.used) || 0);
  const limit = Number(routine?.limit) || 0;
  routineMenuItem.classList.toggle("no-usage", used === 0);
  if (routineMenuCount) routineMenuCount.textContent = `${used} / ${limit}`;
}

function toggleCard(key) {
  if (!OPTIONAL_CARDS.includes(key)) return;
  const hasData =
    key === "routine"
      ? routineOffered(lastData?.routine)
      : key === "extra"
        ? extraOffered(lastData?.extra)
        : (lastData?.[key]?.percentage ?? null) !== null;
  // Flip current effective visibility into an explicit, persisted preference.
  cardPrefs[key] = !cardVisible(key, hasData);
  chrome.storage.local.set({ cardPrefs });
  if (lastData) render(lastData);
}

function toggleAllCards() {
  const keys = OPTIONAL_CARDS.filter((k) => {
    if (k === "routine") return routineOffered(lastData?.routine);
    if (k === "extra") return extraOffered(lastData?.extra);
    const pct = lastData ? (lastData[k]?.percentage ?? null) : null;
    return subcapOffered(k, pct !== null);
  });
  const allShown =
    keys.length > 0 &&
    keys.every((k) => {
      if (k === "routine") return cardVisible("routine", true);
      if (k === "extra") return cardVisible("extra", extraOffered(lastData?.extra));
      const pct = lastData ? (lastData[k]?.percentage ?? null) : null;
      return cardVisible(k, pct !== null);
    });
  const next = !allShown;
  keys.forEach((k) => {
    cardPrefs[k] = next;
  });
  chrome.storage.local.set({ cardPrefs });
  if (lastData) render(lastData);
}

function openViewMenu() {
  if (!viewMenu) return;
  viewMenu.hidden = false;
  viewBtn?.classList.add("active");
  viewBtn?.setAttribute("aria-expanded", "true");
}

function closeViewMenu() {
  if (!viewMenu) return;
  viewMenu.hidden = true;
  viewBtn?.classList.remove("active");
  viewBtn?.setAttribute("aria-expanded", "false");
}

// ── Stale-data banners (signed out, or refreshes failing) ─────────────────

function renderAuthState(authBackoff, fetchFailures, lastUpdatedTs) {
  const authFailing = Boolean(authBackoff && authBackoff.fails > 0);
  // Signed out explains the stale data on its own, so it wins over this one.
  const fetchFailing =
    !authFailing && (fetchFailures?.count ?? 0) >= FETCH_FAIL_STALE;
  const age = lastUpdatedTs ? readingAge(lastUpdatedTs) : null;
  const subtitle = !lastUpdatedTs
    ? msg("noDataCaptured")
    : !age
      ? msg("lastUpdateNow")
      : age.ago
        ? msg("lastUpdateAgo", age.ago)
        : msg("lastUpdateAt", age.at);

  staleBanner.style.display = authFailing ? "flex" : "none";
  if (fetchFailBanner)
    fetchFailBanner.style.display = fetchFailing ? "flex" : "none";
  cardsEl?.classList.toggle("dimmed", authFailing || fetchFailing);
  if (authFailing) staleSubtitle.textContent = subtitle;
  if (fetchFailing && fetchFailSubtitle) fetchFailSubtitle.textContent = subtitle;
}

// ── Subscription badge ──────────────────────────────────────────────────────

let currentPlan = null;

function renderPlanBadge(plan) {
  if (!planBadgeEl) return;
  const label = plan && typeof plan === "object" ? plan.label : null;
  // The org picker carries each org's plan, so it takes the badge's place.
  if (label && !orgPickerShown()) {
    planBadgeEl.textContent = label;
    planBadgeEl.hidden = false;
  } else {
    planBadgeEl.hidden = true;
  }
}

function applyPlan(plan) {
  currentPlan = plan && typeof plan === "object" ? plan : null;
  renderPlanBadge(plan);
  renderFooterLink();
}

// The Free plan has no usage page on claude.ai, so the footer opens the chat.
function renderFooterLink() {
  if (openUsageLabel)
    openUsageLabel.textContent = msg(
      currentPlan?.label === "Free" ? "openClaude" : "openUsagePage",
    );
}

// ── Organization picker ─────────────────────────────────────────────────────
// Accounts in more than one Claude organization pick which one is read. The
// worker keeps the choice (claudeOrgPinned) and refreshes against it; the names
// come from the org list it already fetches and never leave the device.

let orgsState = [];
let orgIdState = null;

function orgPickerShown() {
  return orgsState.length > 1;
}

function applyOrgs(orgs, orgId) {
  orgsState = Array.isArray(orgs)
    ? orgs.filter((o) => o && typeof o.id === "string")
    : [];
  orgIdState = typeof orgId === "string" ? orgId : null;
  renderOrgSelect();
  renderPlanBadge(currentPlan);
}

function renderOrgSelect() {
  if (!orgSelect) return;
  orgSelect.hidden = !orgPickerShown();
  // The header row is ~100px wide: next to the version, the picker would show
  // little more than the plan. Which org is shown matters more here.
  if (appVersionEl) appVersionEl.hidden = !orgSelect.hidden;
  if (orgSelect.hidden) return;
  // Name first: two orgs on the same plan only differ there, and the closed
  // picker is cut at ~120px. The full text is in the tooltip.
  orgSelect.replaceChildren(
    ...orgsState.map((o) => {
      const opt = document.createElement("option");
      opt.value = o.id;
      opt.textContent = [o.name, o.plan || "?"].filter(Boolean).join(" · ");
      return opt;
    }),
  );
  orgSelect.value = orgIdState || "";
  orgSelect.title =
    orgSelect.selectedOptions[0]?.textContent || msg("orgSelectTitle");
}

// ── Load from storage ─────────────────────────────────────────────────────

const STORED_KEYS = [
  "claudeUsage",
  "refreshInterval",
  "authBackoff",
  "fetchFailures",
  "cardPrefs",
  "claudePlan",
  "claudeOrgs",
  "claudeOrgId",
  "lastRefresh",
  "theme",
  "layout",
  "usageHistory",
  "historyCutAt",
  "showSparkline",
  "showPaceMarker",
  "forecast",
  "msgLeft",
  "pageBar",
  "notifSettings",
];

async function loadData() {
  const manifestVersion = chrome.runtime.getManifest?.().version;
  if (appVersionEl && manifestVersion) {
    appVersionEl.textContent = `v${manifestVersion}`;
  }

  const s = await chrome.storage.local.get(STORED_KEYS);
  historySeries = Array.isArray(s.usageHistory) ? s.usageHistory : [];
  historyCutAt = Number(s.historyCutAt) || 0;
  showSparkline = s.showSparkline !== false; // absent means on
  showPaceMarker = s.showPaceMarker !== false;
  forecastState = s.forecast || null;
  msgLeftState = s.msgLeft || null;
  lastRefreshState = s.lastRefresh || null;
  authBackoffState = s.authBackoff || null;
  renderSparkToggle();
  renderPaceToggle();
  applyTheme(s.theme);
  if (s.theme) mirrorTheme(s.theme);
  applyLayout(s.layout);
  if (s.layout) mirrorLayout(s.layout);
  if (s.cardPrefs && typeof s.cardPrefs === "object") {
    cardPrefs = { ...s.cardPrefs };
  }
  applyPlan(s.claudePlan);
  applyOrgs(s.claudeOrgs, s.claudeOrgId);
  refreshPageBarState();
  if (intervalSelect)
    intervalSelect.value = String(intervalMinutes(s.refreshInterval));
  render(s.claudeUsage || null);
  renderAuthState(s.authBackoff, s.fetchFailures, s.claudeUsage?.lastUpdated);
  refreshOnOpen(s.claudeUsage, s.authBackoff, s.lastRefresh, s.refreshInterval);
}

// 1m is gone from the picker: a stored 1 reads as the 2-minute floor.
function intervalMinutes(stored) {
  const minutes = Number(stored) || 5;
  return minutes < 2 ? 2 : minutes;
}

// Opening the popup is when someone wants a number, so a missing, signed-out
// or older-than-one-interval reading is refreshed now instead of on the next
// tick. 'auto' lets the worker skip it when a forced refresh ran in the last
// minute, so reopening the popup does not hammer claude.ai.
function refreshOnOpen(usage, authBackoff, lastRefresh, refreshInterval) {
  const maxAgeMs = intervalMinutes(refreshInterval) * 60 * 1000;
  const old =
    !Number.isFinite(lastRefresh?.at) || Date.now() - lastRefresh.at > maxAgeMs;
  if (!usage || (authBackoff?.fails ?? 0) > 0 || old) triggerRefresh("auto");
}

// ── Refresh flow ──────────────────────────────────────────────────────────

let refreshInFlight = false;
let refreshErrorTimer = null;
let footerTextBeforeError = "";

function refreshErrorMessage(reason) {
  if (reason === "auth-failed") return msg("errAuth");
  if (reason === "org-not-found") return msg("errOrg");
  // Not a failure: the Free plan has no usage page, so its figures only move
  // when a reply on claude.ai carries them.
  if (reason === "free-plan") return msg("errFree");
  if (reason === "api-data-rejected") return msg("errRejected");
  return msg("errUnreachable");
}

function clearRefreshError() {
  if (refreshErrorTimer === null) return;
  clearTimeout(refreshErrorTimer);
  refreshErrorTimer = null;
  lastUpdated.classList.remove("error");
}

// Surface a failed manual refresh in the footer for a few seconds, then
// restore the regular "Updated …" timestamp.
function flashRefreshError(reason) {
  clearRefreshError();
  footerTextBeforeError = lastUpdated.textContent;
  lastUpdated.textContent = refreshErrorMessage(reason);
  lastUpdated.classList.add("error");
  refreshErrorTimer = setTimeout(() => {
    refreshErrorTimer = null;
    lastUpdated.classList.remove("error");
    lastUpdated.textContent = footerTextBeforeError;
  }, 3000);
}

// An org switch is a refresh too: same spinner, and the empty state reads
// "loading" meanwhile instead of flashing an error for the cleared reading.
let orgSwitching = false;

function setBusy() {
  refreshBtn.classList.toggle("spinning", refreshInFlight || orgSwitching);
  if (!lastData) showNoData();
}

// 'manual' is a click (refresh, Retry) and always reads; 'auto' is the popup
// opening, which the worker may skip as 'throttled'.
function triggerRefresh(source = "manual") {
  if (refreshInFlight) return;
  refreshInFlight = true;
  setBusy();

  chrome.runtime.sendMessage({ type: "REFRESH", source }, (response) => {
    const lastError = chrome.runtime.lastError; // only readable in this callback
    refreshInFlight = false;
    // Background persists before responding; re-render from storage directly.
    chrome.storage.local.get(["claudeUsage", "lastRefresh"], ({ claudeUsage, lastRefresh }) => {
      if (lastRefresh) lastRefreshState = lastRefresh;
      // A worker that never got to write lastRefresh would leave the empty
      // state on "loading" for good.
      else if (!lastRefreshState && response?.reason !== "throttled") {
        lastRefreshState = {
          reason: response?.refreshed ? "ok" : response?.reason || "api-fetch-failed",
          at: Date.now(),
        };
      }
      setBusy();
      render(claudeUsage || null);
      // Only a refresh someone asked for reports failure in the footer.
      if (source !== "manual") return;
      if (lastError || !response || response.ok === false || response.refreshed === false) {
        flashRefreshError(response && response.reason);
      }
    });
  });
}

// ── Events ────────────────────────────────────────────────────────────────

refreshBtn.addEventListener("click", () => triggerRefresh("manual"));

intervalSelect?.addEventListener("change", () => {
  const minutes = parseInt(intervalSelect.value, 10);
  chrome.runtime.sendMessage({ type: "SET_INTERVAL", minutes }, (response) => {
    void chrome.runtime.lastError;
    // The worker clamps to its 2-60 minute range; show what it kept.
    if (response?.minutes) intervalSelect.value = String(response.minutes);
  });
});

// Picking another org: the worker validates it, pins it and refreshes against
// it, clearing the old org's reading. Disabled until it answers.
orgSelect?.addEventListener("change", () => {
  const orgId = orgSelect.value;
  if (!orgId || orgId === orgIdState) return;
  orgSelect.disabled = true;
  orgSwitching = true;
  setBusy();
  chrome.runtime.sendMessage({ type: "SET_ORG", orgId }, () => {
    void chrome.runtime.lastError;
    orgSwitching = false;
    orgSelect.disabled = false;
    chrome.storage.local.get(
      ["claudeUsage", "claudeOrgs", "claudeOrgId", "lastRefresh"],
      (s) => {
        if (s.lastRefresh) lastRefreshState = s.lastRefresh;
        // Also puts the picker back on the org in use when the switch is refused.
        applyOrgs(s.claudeOrgs, s.claudeOrgId);
        setBusy();
        render(s.claudeUsage || null);
      },
    );
  });
});

viewBtn?.addEventListener("click", (e) => {
  e.stopPropagation();
  if (viewMenu?.hidden) openViewMenu();
  else closeViewMenu();
});

viewMenu?.addEventListener("click", (e) => {
  // Display options carry data-opt and are not cards: "Deselect all" must not
  // sweep them, and they have no percentage to show.
  const opt = e.target.closest("[data-opt]");
  if (opt) {
    e.stopPropagation();
    if (opt.dataset.opt === "spark") toggleSparkline();
    if (opt.dataset.opt === "pace") togglePaceMarker();
    // What these change sits under the open menu: closing it lets the click
    // show its effect.
    closeViewMenu();
    viewBtn?.focus();
    return;
  }
  const item = e.target.closest(".view-menu-item");
  if (!item) return;
  e.stopPropagation();
  toggleCard(item.dataset.card);
});

viewAllBtn?.addEventListener("click", (e) => {
  e.stopPropagation();
  toggleAllCards();
});

themeSwatches?.addEventListener("click", (e) => {
  const sw = e.target.closest(".theme-swatch");
  if (!sw) return;
  e.stopPropagation();
  setTheme(sw.dataset.theme);
});

layoutOptions?.addEventListener("click", (e) => {
  const opt = e.target.closest(".layout-option");
  if (!opt) return;
  e.stopPropagation();
  setLayout(opt.dataset.layout);
});

document.addEventListener("click", (e) => {
  if (viewMenu && !viewMenu.hidden && viewWrap && !viewWrap.contains(e.target)) {
    closeViewMenu();
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && viewMenu && !viewMenu.hidden) {
    closeViewMenu();
    viewBtn?.focus();
  }
});

function openTab(url) {
  chrome.tabs.create({ url, active: true });
  window.close();
}

openUsagePage?.addEventListener("click", () =>
  openTab(currentPlan?.label === "Free" ? CHAT_URL : USAGE_URL),
);

signInBtn?.addEventListener("click", () => openTab(SIGN_IN_URL));

emptyBtn?.addEventListener("click", () => {
  if (emptyBtn.dataset.action === "sign-in") openTab(SIGN_IN_URL);
  else triggerRefresh("manual");
});

// "Something wrong?" in the footer and in every empty state.
document.querySelectorAll(".help-link").forEach((link) => {
  link.href = HELP_URL;
  link.addEventListener("click", (e) => {
    e.preventDefault();
    openTab(HELP_URL);
  });
});

settingsBtn?.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
  window.close();
});

retryBtn?.addEventListener("click", () => triggerRefresh("manual"));

// Turns the on-page bar on from a click here. The request is the first async
// call in the click, as the permissions API requires; `pageBarRequested` goes
// out in the same tick so the worker can still switch the bar on if the popup
// closes during the prompt.
function enablePageBar(onEnabled) {
  chrome.storage.local.set({ pageBarRequested: Date.now() });
  chrome.permissions.request(PAGE_BAR_PERMS, (granted) => {
    if (chrome.runtime.lastError || !granted) {
      if (chrome.runtime.lastError) chrome.runtime.openOptionsPage();
      return;
    }
    chrome.storage.local.set({ pageBar: { enabled: true } }, () => {
      pageBarOn = true;
      onEnabled?.();
    });
  });
}

freePlanActionBtn?.addEventListener("click", () => {
  if (pageBarOn) openTab(CHAT_URL);
  else enablePageBar(renderFreePlanNotice);
});

// Listen for storage changes while popup is open
chrome.storage.onChanged.addListener((changes) => {
  // State the renders below read, so it goes first.
  if (changes.lastRefresh)
    lastRefreshState = changes.lastRefresh.newValue || null;
  if (changes.authBackoff)
    authBackoffState = changes.authBackoff.newValue || null;
  if (changes.forecast) forecastState = changes.forecast.newValue || null;
  if (changes.msgLeft) msgLeftState = changes.msgLeft.newValue || null;
  if (changes.historyCutAt)
    historyCutAt = Number(changes.historyCutAt.newValue) || 0;
  // The worker persists the snapshot first and appends the history sample after,
  // so the series arrives in its own event and the curves are redrawn then.
  if (changes.usageHistory) {
    historySeries = Array.isArray(changes.usageHistory.newValue)
      ? changes.usageHistory.newValue
      : [];
  }
  if ((changes.usageHistory || changes.historyCutAt) && lastData)
    renderSparklines(lastData);
  if (changes.claudeUsage) {
    render(changes.claudeUsage.newValue || null);
  } else if (changes.lastRefresh || changes.authBackoff) {
    // The empty state is picked from these; a reading on screen doesn't change.
    if (!lastData) showNoData();
  }
  if ((changes.forecast || changes.msgLeft) && lastData) renderPace(lastData);
  if (changes.claudeOrgs || changes.claudeOrgId) {
    chrome.storage.local.get(
      ["claudeOrgs", "claudeOrgId"],
      ({ claudeOrgs, claudeOrgId }) => applyOrgs(claudeOrgs, claudeOrgId),
    );
  }
  if (changes.claudeUsage || changes.authBackoff || changes.fetchFailures) {
    chrome.storage.local.get(
      ["claudeUsage", "authBackoff", "fetchFailures"],
      ({ claudeUsage, authBackoff, fetchFailures }) => {
        renderAuthState(authBackoff, fetchFailures, claudeUsage?.lastUpdated);
      },
    );
  }
  if (changes.pageBar) refreshPageBarState();
  if (changes.claudePlan) {
    applyPlan(changes.claudePlan.newValue);
    // Also with no data yet: the plan decides which empty state is shown.
    render(lastData);
  }
  if (changes.theme) {
    applyTheme(changes.theme.newValue);
    if (changes.theme.newValue) mirrorTheme(changes.theme.newValue);
  }
  if (changes.layout) {
    applyLayout(changes.layout.newValue);
    if (changes.layout.newValue) mirrorLayout(changes.layout.newValue);
  }
  if (changes.showSparkline) {
    showSparkline = changes.showSparkline.newValue !== false;
    renderSparkToggle();
    renderSparklines(lastData);
  }
  if (changes.showPaceMarker) {
    showPaceMarker = changes.showPaceMarker.newValue !== false;
    renderPaceToggle();
    if (lastData) renderPace(lastData);
  }
});

// ── Init ──────────────────────────────────────────────────────────────────

function applyI18n() {
  document.documentElement.lang = "en";
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = msg(el.dataset.i18n);
  });
  document.querySelectorAll("[data-i18n-title]").forEach((el) => {
    el.title = msg(el.dataset.i18nTitle);
  });
  document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
    el.setAttribute("aria-label", msg(el.dataset.i18nAria));
  });
  document.querySelectorAll(".theme-swatch").forEach((sw) => {
    sw.setAttribute("aria-label", msg("themeAria", sw.title));
  });
  document.querySelectorAll("#intervalSelect option").forEach((opt) => {
    opt.textContent = msg("intervalOpt", opt.value);
  });
}

applyI18n();
applyTheme(readThemeMirror()); // sync, pre-storage: avoids the theme flash
applyLayout(readLayoutMirror()); // same, for the layout
loadData();

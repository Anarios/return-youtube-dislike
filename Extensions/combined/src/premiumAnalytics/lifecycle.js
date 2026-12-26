import { ALL_TIME, analyticsState, RANGE_ANCHORS, RANGE_OPTIONS, resetStateForVideo, setSession } from "./state";
import {
  configurePanelCallbacks,
  ensurePanel,
  updateRangeButtons,
  updateRangeAnchorButtons,
  updateModeButtons,
  applyChartExpansionState,
  applyPanelView,
  setPanelExpanded,
  cancelPanelRetry,
} from "./panel";
import {
  resizeActivityChart,
  disposeActivityChart,
  registerZoomSelectionListener,
  refreshActivityTheme,
} from "./activity";
import { renderMap, resizeMapChart, disposeMapChart, refreshMapTheme } from "./map";
import { debounce } from "./utils";
import { getBrowser, getVideoId } from "../utils";
import { loadRawCounts, resetRawCounts } from "./rawCounts";

import { EXPANDABLE_SECTIONS } from "./constants";
import { clearAnalytics } from "./render";
import {
  cancelAnalyticsRequests,
  normalizeSelection,
  postponeAnalytics,
  requestAnalytics,
  scheduleSelectionFetch,
} from "./requests";
import { setTeaserSuppressed, TEASER_SUPPRESSION_REASON_PREMIUM } from "./teaser";
import { observeTheme } from "./theme";

const SAVED_PREFERENCES = [
  "premiumAnalyticsView",
  "hidePremiumTeaser",
  "premiumAnalyticsRange",
  "premiumAnalyticsRangeAnchor",
];

let resizeListener = null;
let themeObserver = null;
let panelViewStorageListener = null;
let panelViewRevision = 0;
let panelDismissedRevision = 0;
let rangeRevision = 0;

function normalizePanelView(value) {
  return value === "raw" || value === "hidden" ? value : "full";
}

function isPanelOpen() {
  return analyticsState.panelView === "full" && !analyticsState.panelDismissed;
}

function loadVisibleRawCounts() {
  const { preferencesLoaded, panelView, panelDismissed, currentVideoId } = analyticsState;
  if (preferencesLoaded && panelView !== "hidden" && !panelDismissed) loadRawCounts(currentVideoId);
}

function hasNoAnswer() {
  return analyticsState.result === null && !analyticsState.isLoading;
}

function applyPanelPreferences(view, dismissed) {
  const wasOpen = isPanelOpen();
  analyticsState.panelView = normalizePanelView(view);
  analyticsState.panelDismissed = dismissed === true;
  if (!isPanelOpen()) {
    analyticsState.expandedChart = null;
    setPanelExpanded(false);
    applyChartExpansionState();
    if (cancelAnalyticsRequests()) postponeAnalytics();
  }
  applyPanelView();
  loadVisibleRawCounts();
  if (isPanelOpen()) {
    resizeCharts();
    if (analyticsState.requestPending || (!wasOpen && hasNoAnswer())) loadAnalytics();
  }
}

function applySavedRange(range, anchor) {
  analyticsState.rangePreset = RANGE_OPTIONS.includes(range) ? range : ALL_TIME;
  analyticsState.currentRange = analyticsState.rangePreset;
  analyticsState.rangeAnchor = RANGE_ANCHORS.includes(anchor) ? anchor : "first";
  updateRangeButtons();
  updateRangeAnchorButtons();
}

function loadAnalytics() {
  if (!analyticsState.preferencesLoaded || !isPanelOpen() || document.hidden) {
    postponeAnalytics();
    return;
  }
  analyticsState.requestPending = false;
  requestAnalytics();
}

function loadPostponedAnalytics() {
  if (!document.hidden && analyticsState.requestPending) loadAnalytics();
}

function savePanelPreferences(preferences) {
  try {
    const saved = getBrowser()?.storage?.sync?.set(preferences);
    saved?.catch?.(() => {});
  } catch {
    // The display choice still applies when storage is unavailable.
  }
}

function saveRange() {
  rangeRevision++;
  savePanelPreferences({
    premiumAnalyticsRange: analyticsState.rangePreset,
    premiumAnalyticsRangeAnchor: analyticsState.rangeAnchor,
  });
}

function handlePanelViewChange(value) {
  panelViewRevision++;
  applyPanelPreferences(value, analyticsState.panelDismissed);
  savePanelPreferences({ premiumAnalyticsView: analyticsState.panelView });
}

function handlePanelDismiss() {
  panelDismissedRevision++;
  applyPanelPreferences(analyticsState.panelView, true);
  savePanelPreferences({ hidePremiumTeaser: true });
}

function syncPanelView() {
  try {
    const storage = getBrowser()?.storage;
    if (!storage?.sync) return;
    panelViewStorageListener = (changes, area) => {
      if (area !== "sync" || (!changes.premiumAnalyticsView && !changes.hidePremiumTeaser)) return;
      if (changes.premiumAnalyticsView) panelViewRevision++;
      if (changes.hidePremiumTeaser) panelDismissedRevision++;
      applyPanelPreferences(
        changes.premiumAnalyticsView ? changes.premiumAnalyticsView.newValue : analyticsState.panelView,
        changes.hidePremiumTeaser ? changes.hidePremiumTeaser.newValue : analyticsState.panelDismissed,
      );
    };
    storage.onChanged.addListener(panelViewStorageListener);
    const revision = panelViewRevision;
    const dismissedRevision = panelDismissedRevision;
    const savedRangeRevision = rangeRevision;
    analyticsState.preferencesLoaded = false;
    storage.sync.get(SAVED_PREFERENCES, (result) => {
      if (analyticsState.initialized) {
        analyticsState.preferencesLoaded = true;
        if (savedRangeRevision === rangeRevision) {
          applySavedRange(result?.premiumAnalyticsRange, result?.premiumAnalyticsRangeAnchor);
        }
        applyPanelPreferences(
          revision === panelViewRevision ? result?.premiumAnalyticsView : analyticsState.panelView,
          dismissedRevision === panelDismissedRevision ? result?.hidePremiumTeaser : analyticsState.panelDismissed,
        );
      }
    });
  } catch {
    // Keep the current display choice when storage is unavailable.
    analyticsState.preferencesLoaded = true;
  }
}

function initPremiumAnalytics() {
  if (analyticsState.initialized) return;
  analyticsState.initialized = true;
  themeObserver = observeTheme(() => {
    refreshActivityTheme();
    refreshMapTheme();
  });

  if (!analyticsState.zoomListenerRegistered) {
    registerZoomSelectionListener(handleChartSelection);
    analyticsState.zoomListenerRegistered = true;
  }

  configurePanelCallbacks({
    onRangePreset: handleRangePreset,
    onRangeAnchorChange: handleRangeAnchorChange,
    onModeChange: handleModeChange,
    onChartExpand: handleChartExpand,
    onPanelViewChange: handlePanelViewChange,
    onPanelDismiss: handlePanelDismiss,
  });

  syncPanelView();

  document.addEventListener("yt-navigate-finish", handleNavigation, { passive: true });
  document.addEventListener("keydown", closeExpandedChartOnEscape);
  document.addEventListener("visibilitychange", loadPostponedAnalytics);
  resizeListener = resizeListener || debounce(resizeCharts, 200);
  window.addEventListener("resize", resizeListener);

  handleNavigation();
}

function restorePanel() {
  const removedByPage = analyticsState.panelElement?.isConnected === false;
  if (removedByPage) {
    analyticsState.panelElement = null;
    clearAnalytics();
  }
  ensurePanel();
  return removedByPage;
}

function handleNavigation() {
  const videoId = resolveVideoId();
  if (!videoId) {
    teardownPanel();
    return;
  }

  if (videoId === analyticsState.currentVideoId) {
    if (restorePanel()) loadAnalytics();
    loadVisibleRawCounts();
    return;
  }

  analyticsState.currentVideoId = videoId;
  resetStateForVideo();
  resetRawCounts();
  applyChartExpansionState();
  clearAnalytics();
  if (analyticsState.initialized) {
    ensurePanel();
  }
  loadAnalytics();
  loadVisibleRawCounts();
}

function handleRangePreset(rangeDays) {
  const state = analyticsState;
  const samePreset = !state.usingCustomRange && rangeDays === state.currentRange;
  if (samePreset) {
    if (hasNoAnswer()) loadPreset();
    return;
  }
  state.rangePreset = rangeDays;
  saveRange();
  loadPreset();
}

function loadPreset() {
  const state = analyticsState;
  state.usingCustomRange = false;
  state.customSelection = null;
  state.selectionRange = { from: null, to: null };
  state.currentRange = state.rangePreset;
  clearAnalytics();
  updateRangeButtons();
  updateRangeAnchorButtons();
  loadAnalytics();
}

function handleRangeAnchorChange(anchor) {
  const normalized = anchor === "last" ? "last" : "first";
  if (analyticsState.rangeAnchor === normalized) {
    return;
  }
  analyticsState.rangeAnchor = normalized;
  saveRange();
  loadPreset();
}

function handleModeChange(mode) {
  if (!mode || mode === analyticsState.currentMode) return;
  analyticsState.currentMode = mode;
  updateModeButtons();
  renderMap();
}

function handleChartExpand(chartKey) {
  if (!EXPANDABLE_SECTIONS.has(chartKey)) {
    return;
  }

  const state = analyticsState;
  const previous = state.expandedChart;
  const next = state.expandedChart === chartKey ? null : chartKey;
  state.expandedChart = next;
  applyChartExpansionState();

  if (next === "activity") {
    resizeActivityChart();
  } else if (next === "map") {
    resizeMapChart();
    resizeActivityChart();
  } else if (next === "lists") {
    resizeActivityChart();
    resizeMapChart();
  } else {
    resizeActivityChart();
    resizeMapChart();
  }

  if (previous === "map" || next === "map") {
    renderMap();
  }
}

function closeExpandedChartOnEscape(event) {
  if (event.key !== "Escape" || !analyticsState.expandedChart) return;
  event.stopPropagation();
  handleChartExpand(analyticsState.expandedChart);
}

function handleChartSelection(range) {
  const normalized = normalizeSelection(range);
  if (!normalized) {
    return;
  }

  const sameAsCurrent =
    analyticsState.selectionRange.from === normalized.from && analyticsState.selectionRange.to === normalized.to;
  if (sameAsCurrent) return;

  analyticsState.selectionRange = normalized;
  analyticsState.shownRange = null;
  analyticsState.customSelection = { ...normalized };
  analyticsState.usingCustomRange = true;
  updateRangeButtons();
  updateRangeAnchorButtons();

  scheduleSelectionFetch(normalized);
}

function teardownPanel() {
  cancelAnalyticsRequests();
  cancelPanelRetry();
  resetRawCounts();
  const state = analyticsState;
  state.currentVideoId = null;
  state.latestCountries = [];
  resetStateForVideo();
  state.panelExpanded = false;
  state.isLoading = false;
  state.requestPending = false;
  state.result = null;

  if (state.panelElement) {
    state.panelElement.remove();
    state.panelElement = null;
  }

  disposeActivityChart();
  disposeMapChart();
}

function teardownPremiumAnalytics() {
  panelViewRevision++;
  panelDismissedRevision++;
  if (panelViewStorageListener) {
    try {
      getBrowser()?.storage?.onChanged?.removeListener(panelViewStorageListener);
    } catch {
      // An invalidated extension context still needs its page resources removed.
    }
    panelViewStorageListener = null;
  }
  themeObserver?.disconnect();
  themeObserver = null;
  teardownPanel();
  if (resizeListener) {
    window.removeEventListener("resize", resizeListener);
  }
  document.removeEventListener("yt-navigate-finish", handleNavigation);
  document.removeEventListener("keydown", closeExpandedChartOnEscape);
  document.removeEventListener("visibilitychange", loadPostponedAnalytics);
  analyticsState.initialized = false;
}

function updatePremiumSession({ token, active, membershipTier }) {
  const previousToken = analyticsState.sessionToken;
  const wasActive = analyticsState.sessionActive;
  const previousTier = analyticsState.membershipTier;

  setSession(token || null, token && active, membershipTier);

  if (!analyticsState.sessionActive) {
    setTeaserSuppressed(false, TEASER_SUPPRESSION_REASON_PREMIUM);
    teardownPremiumAnalytics();
    return;
  }

  setTeaserSuppressed(true, TEASER_SUPPRESSION_REASON_PREMIUM);

  if (analyticsState.membershipTier !== "premium") {
    teardownPremiumAnalytics();
    return;
  }

  const panelReplaced = resolveVideoId() != null && restorePanel();

  const tokenChanged = analyticsState.sessionToken && analyticsState.sessionToken !== previousToken;
  const tierUpgraded = previousTier !== "premium" && analyticsState.membershipTier === "premium";
  const activated = (!wasActive && analyticsState.sessionActive) || tierUpgraded;

  if ((tokenChanged || activated || panelReplaced) && analyticsState.currentVideoId) {
    loadAnalytics();
    loadVisibleRawCounts();
  }
}

function resolveVideoId() {
  if (window.location.pathname.startsWith("/shorts")) return null;
  const videoId = getVideoId(window.location.href);
  if (!videoId || videoId.length !== 11) return null;
  return videoId;
}

function resizeCharts() {
  applyChartExpansionState();
  resizeActivityChart();
  resizeMapChart();
}

export { initPremiumAnalytics, teardownPremiumAnalytics, updatePremiumSession };

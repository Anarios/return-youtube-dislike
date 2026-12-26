import { analyticsState } from "./state";
import {
  applyResultState,
  clearPanelContent,
  ensurePanel,
  renderSummary,
  updateRangeButtons,
  updateRangeAnchorButtons,
  updateModeButtons,
  applyChartExpansionState,
} from "./panel";
import { disposeActivityChart, renderActivityChart, resizeActivityChart } from "./activity";
import { disposeMapChart, renderMap, resizeMapChart } from "./map";
import { sanitizeCount, toEpoch } from "./utils";
import { updateCountryList } from "./lists";

import { BUCKET_SIZES_MS, MIN_VOTES_FOR_CHARTS } from "./constants";

function renderAnalytics(data, isCurrentRequest) {
  if (!isCurrentRequest()) return;
  const panel = ensurePanel();
  if (!panel) {
    setTimeout(() => renderAnalytics(data, isCurrentRequest), 200);
    return;
  }

  const wasUsingCustomRange = analyticsState.usingCustomRange;

  analyticsState.availableRange = {
    min: toEpoch(data?.timeSeries?.totalRangeStartUtc),
    max: toEpoch(data?.timeSeries?.totalRangeEndUtc),
  };

  analyticsState.selectionRange = {
    from: toEpoch(data?.timeSeries?.selectedRangeStartUtc),
    to: toEpoch(data?.timeSeries?.selectedRangeEndUtc),
  };

  analyticsState.customSelection = wasUsingCustomRange ? { ...analyticsState.selectionRange } : null;
  analyticsState.usingCustomRange = analyticsState.customSelection != null;
  analyticsState.pendingSelection = null;

  analyticsState.latestBucketMs = BUCKET_SIZES_MS[data?.timeSeries?.bucket] ?? analyticsState.latestBucketMs;
  const votes = sanitizeCount(data?.summary?.totalLikes) + sanitizeCount(data?.summary?.totalDislikes);
  analyticsState.shownRange = resolveShownRange(analyticsState.selectionRange, votes);
  analyticsState.result = resolveResult(votes, analyticsState.usingCustomRange);
  applyResultState();

  renderSummary(data?.summary);
  updateRangeButtons();
  updateRangeAnchorButtons();

  if (analyticsState.result === "few") {
    collapseExpandedChart();
    disposeCharts();
    return;
  }

  analyticsState.suppressZoomEvents = true;

  applyChartExpansionState();
  renderActivityChart(data?.timeSeries);

  analyticsState.latestCountries = data?.geo?.countries ?? [];
  analyticsState.latestSubdivisions = data?.geo?.subdivisions ?? [];

  if (analyticsState.mapView === "subdivision") {
    const focusCode =
      typeof analyticsState.mapFocusCountry === "string" ? analyticsState.mapFocusCountry.toUpperCase() : "";
    const hasFocusedSubdivisions =
      focusCode &&
      analyticsState.latestSubdivisions.some(
        (entry) => typeof entry?.countryCode === "string" && entry.countryCode.toUpperCase() === focusCode,
      );
    if (!hasFocusedSubdivisions) {
      analyticsState.mapView = "world";
      analyticsState.mapFocusCountry = null;
    }
  }

  updateCountryList(panel.querySelector("#ryd-analytics-top-likes"), data?.geo?.topLikes ?? [], "likes");
  updateCountryList(panel.querySelector("#ryd-analytics-top-dislikes"), data?.geo?.topDislikes ?? [], "dislikes");

  updateModeButtons();

  renderMap();

  if (analyticsState.expandedChart === "activity") {
    resizeActivityChart();
  } else if (analyticsState.expandedChart === "map") {
    resizeMapChart();
    resizeActivityChart();
  } else if (analyticsState.expandedChart === "lists") {
    resizeActivityChart();
    resizeMapChart();
  }
}

// Without votes the server reports the current moment as the window.
function resolveShownRange({ from, to }, votes) {
  if (from == null || to == null || (votes === 0 && from === to)) return null;
  return { from, to };
}

function resolveResult(votes, zoomed) {
  return votes < MIN_VOTES_FOR_CHARTS && !zoomed ? "few" : "charts";
}

function disposeCharts() {
  disposeActivityChart();
  disposeMapChart();
}

function collapseExpandedChart() {
  analyticsState.expandedChart = null;
  applyChartExpansionState();
}

function clearAnalytics() {
  analyticsState.result = null;
  analyticsState.shownRange = null;
  analyticsState.latestCountries = [];
  analyticsState.latestSubdivisions = [];
  disposeCharts();
  clearPanelContent();
  applyResultState();
  updateRangeAnchorButtons();
}

function clearFailedAnalytics() {
  collapseExpandedChart();
  clearAnalytics();
}

export { clearAnalytics, clearFailedAnalytics, renderAnalytics };

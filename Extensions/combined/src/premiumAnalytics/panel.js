import { ALL_TIME, analyticsState, RANGE_OPTIONS, RANGE_ANCHORS } from "./state";
import { createRetryTimer, sanitizeCount } from "./utils";
import { localize } from "../utils";
import { renderRawCounts } from "./rawCounts";
import { formatDateRange, formatVoteDatesStart, startsWhereVoteDatesStart } from "./dates";

const PANEL_RETRY_DELAY_MS = 500;

const panelRetry = createRetryTimer(() => ensurePanel(), PANEL_RETRY_DELAY_MS);
let callbacks = {
  onRangePreset: () => {},
  onRangeAnchorChange: () => {},
  onModeChange: () => {},
  onChartExpand: () => {},
  onPanelViewChange: () => {},
  onPanelDismiss: () => {},
};

export function configurePanelCallbacks(newCallbacks) {
  callbacks = { ...callbacks, ...newCallbacks };
}

export function ensurePanel() {
  if (analyticsState.panelElement && analyticsState.panelElement.isConnected) {
    applyPanelView();
    renderRawCounts();
    applyExpansionState();
    applyLoadingState();
    applyResultState();
    updateRangeAnchorButtons();
    return analyticsState.panelElement;
  }

  const secondaryInner =
    document.querySelector("#secondary #secondary-inner") || document.querySelector("#secondary-inner");
  if (!secondaryInner) {
    panelRetry.schedule();
    return null;
  }

  const panel = document.createElement("section");
  panel.className = "ryd-premium-analytics ryd-premium-feature";
  panel.innerHTML = createPanelMarkup();
  secondaryInner.insertBefore(panel, secondaryInner.firstChild);
  analyticsState.panelElement = panel;

  bindUiControls(panel);
  updateRangeButtons();
  updateRangeAnchorButtons();
  updateModeButtons();
  applyExpansionState();
  applyLoadingState();
  applyResultState();
  applyFooterMessage();
  applyChartExpansionState();
  applyPanelView();
  renderRawCounts();

  return panel;
}

export function cancelPanelRetry() {
  panelRetry.cancel();
}

export function updateRangeButtons() {
  const panel = analyticsState.panelElement;
  if (!panel) return;

  panel.querySelectorAll(".ryd-range").forEach((btn) => {
    const value = btn.dataset.range;
    const numeric = parseInt(value ?? "", 10);
    setPressed(btn, !analyticsState.usingCustomRange && numeric === analyticsState.currentRange);
  });
}

export function updateRangeAnchorButtons() {
  const panel = analyticsState.panelElement;
  if (!panel) return;

  const resolvedAnchor = resolveRangeAnchor();
  panel.querySelectorAll(".ryd-range-anchor").forEach((btn) => {
    setPressed(btn, btn.dataset.anchor === resolvedAnchor);
  });
  panel.querySelector(".ryd-analytics__window-toggle").hidden = analyticsState.rangePreset === ALL_TIME;

  const label = formatRangeWindowLabel(resolvedAnchor);
  const dates = formatShownDates();
  panel.querySelector("#ryd-analytics-range-window").textContent = dates ? `${label} · ${dates}` : label;
  panel.querySelector("#ryd-analytics-undated-votes").hidden = !startsWhereVoteDatesStart(analyticsState.shownRange);
}

export function updateModeButtons() {
  const panel = analyticsState.panelElement;
  if (!panel) return;

  panel.querySelectorAll(".ryd-mode").forEach((btn) => {
    setPressed(btn, btn.dataset.mode === analyticsState.currentMode);
  });
}

function setPressed(button, pressed) {
  button.classList.toggle("is-active", pressed);
  button.setAttribute("aria-pressed", `${pressed}`);
}

export function setListsLoading() {
  const panel = analyticsState.panelElement;
  if (!panel) return;
  panel.classList.add("is-loading");
}

export function setFooterMessage(text) {
  analyticsState.footerMessage = text || "";
  applyFooterMessage();
}

function applyFooterMessage() {
  const footer = analyticsState.panelElement?.querySelector("#ryd-analytics-footer");
  if (footer) {
    footer.textContent = analyticsState.footerMessage;
  }
}

export function setPanelExpanded(expanded) {
  analyticsState.panelExpanded = expanded;
  applyExpansionState();
}

export function togglePanelExpanded() {
  setPanelExpanded(!analyticsState.panelExpanded);
}

export function setLoadingState(isLoading) {
  analyticsState.isLoading = isLoading;
  applyLoadingState();
  applyResultState();
}

export function applyResultState() {
  const panel = analyticsState.panelElement;
  if (!panel) return;
  const { result, isLoading } = analyticsState;
  const hasCharts = result === "charts" || (result === null && isLoading);
  panel.querySelectorAll(".ryd-analytics__section").forEach((section) => {
    section.hidden = !hasCharts;
  });
  panel.querySelector("#ryd-analytics-too-few-votes").hidden = result !== "few";
}

export function clearPanelContent() {
  setFooterMessage("");
  const panel = analyticsState.panelElement;
  if (!panel) return;
  panel.querySelectorAll(".ryd-analytics__list-items").forEach((list) => list.replaceChildren());
  panel.querySelectorAll("[role=img]").forEach((chart) => chart.removeAttribute("aria-label"));
  setActivityBucketLabel("");
}

export function describeChart(selector, description) {
  const container = analyticsState.panelElement?.querySelector(selector);
  if (!container) return;
  container.setAttribute("role", "img");
  container.setAttribute("aria-label", description);
}

export function setActivityBucketLabel(text) {
  const panel = analyticsState.panelElement;
  if (!panel) return;
  const container = panel.querySelector("#ryd-analytics-activity-meta");
  const label = panel.querySelector("#ryd-analytics-bucket-label");
  if (!container || !label) return;
  const content = typeof text === "string" ? text.trim() : "";
  label.textContent = content;
  container.hidden = content.length === 0;
}

export function renderSummary(summary) {
  if (!summary) return;
  const panel = analyticsState.panelElement;
  if (!panel) return;
  const footer = panel.querySelector("#ryd-analytics-footer");
  if (!footer) return;

  analyticsState.footerMessage = "";
  const likes = sanitizeCount(summary.totalLikes);
  const dislikes = sanitizeCount(summary.totalDislikes);
  const totalInteractions = likes + dislikes;
  const countries = sanitizeCount(summary.countriesRepresented);
  const voters = sanitizeCount(summary.uniqueIps);
  const periodLabel = formatShownDates() || formatRangeWindowLabel(resolveRangeAnchor());
  const formattedLikes = likes.toLocaleString();
  const formattedDislikes = dislikes.toLocaleString();
  const formattedInteractions = totalInteractions.toLocaleString();
  const formattedCountries = countries.toLocaleString();
  const formattedVoters = voters.toLocaleString();

  const periodMarkup = periodLabel
    ? `<span class="ryd-analytics__period-label">${localize("premiumAnalytics_selectedPeriod", [periodLabel])}</span>`
    : "";

  footer.innerHTML = `
    <div class="ryd-analytics__totals" role="status" aria-live="polite">
      <div class="ryd-analytics__totals-header">
        <span class="ryd-analytics__totals-label">${localize("premiumAnalytics_totalsHeading")}</span>
        ${periodMarkup}
      </div>
      <div class="ryd-analytics__totals-values">
        <span class="ryd-analytics__totals-value ryd-analytics__totals-likes">${localize("premiumAnalytics_totalsLikes", [formattedLikes])}</span>
        <span class="ryd-analytics__totals-divider" aria-hidden="true">•</span>
        <span class="ryd-analytics__totals-value ryd-analytics__totals-dislikes">${localize("premiumAnalytics_totalsDislikes", [formattedDislikes])}</span>
      </div>
    </div>
    <div class="ryd-analytics__summary-meta">
      ${localize("premiumAnalytics_summaryMeta", [formattedInteractions, formattedCountries, formattedVoters])}
    </div>
    <div class="ryd-analytics__counts-help">${localize("premiumAnalytics_countsHelp")}</div>
  `;
}

function bindUiControls(container) {
  for (const type of ["keydown", "keyup"]) {
    container.addEventListener(type, (event) => {
      if ((event.key === " " || event.key === "Enter") && event.target.closest("button")) event.stopPropagation();
    });
  }
  container.querySelector(".ryd-analytics__hide").addEventListener("click", () => {
    callbacks.onPanelViewChange("hidden");
  });
  container.querySelector(".ryd-analytics__dismiss").addEventListener("click", () => {
    callbacks.onPanelDismiss();
  });
  container.querySelector(".ryd-analytics__disclosure").addEventListener("click", () => {
    callbacks.onPanelViewChange(analyticsState.panelView === "full" ? "raw" : "full");
  });

  container.querySelectorAll(".ryd-range").forEach((btn) => {
    btn.addEventListener("click", () => {
      const value = btn.dataset.range;
      if (!value || value === "custom") return;
      const numeric = parseInt(value, 10);
      if (Number.isNaN(numeric)) return;
      callbacks.onRangePreset(numeric);
    });
  });

  container.querySelectorAll(".ryd-mode").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.mode;
      if (!mode) return;
      callbacks.onModeChange(mode);
    });
  });

  container.querySelectorAll(".ryd-range-anchor").forEach((btn) => {
    btn.addEventListener("click", () => {
      const anchor = btn.dataset.anchor;
      if (!anchor) return;
      callbacks.onRangeAnchorChange(anchor);
    });
  });

  container.querySelectorAll(".ryd-analytics__section-expand").forEach((btn) => {
    btn.addEventListener("click", () => {
      const chart = btn.dataset.chart;
      if (!chart) return;
      callbacks.onChartExpand(chart);
    });
  });
}

function createPanelMarkup() {
  const rangeControls = RANGE_OPTIONS.map((days) => {
    const label = formatRangeLabel(days);
    return `<button class="ryd-range" type="button" data-range="${days}">${label}</button>`;
  }).join("");
  const anchorControls = createRangeAnchorControls();
  const modeControls = createModeControls();
  const expandLabel = localize("premiumAnalytics_expand");

  return `
    <header class="ryd-analytics__header">
      <h2 class="ryd-analytics__title">
        <button class="ryd-analytics__disclosure" type="button" aria-expanded="true" aria-controls="ryd-analytics-details">
          <span>${localize("premiumAnalytics_title")}</span>
          <span class="ryd-analytics__disclosure-icon" aria-hidden="true"></span>
        </button>
      </h2>
      <button class="ryd-analytics__hide" type="button" aria-label="${localize("hidePremiumTeaser")}">
        <span aria-hidden="true">&times;</span>
      </button>
      <button class="ryd-analytics__dismiss" type="button" aria-label="${localize("hidePremiumAnalytics")}" hidden>
        <span aria-hidden="true">&times;</span>
      </button>
    </header>
    <div class="ryd-analytics__raw-counts" id="ryd-analytics-raw-counts" role="status" aria-live="polite">
      <div class="ryd-analytics__raw-count">
        <span class="ryd-analytics__raw-label">${localize("premiumTeaser_statLikes")}</span>
        <span class="ryd-analytics__raw-value" id="ryd-analytics-raw-likes">—</span>
      </div>
      <div class="ryd-analytics__raw-count">
        <span class="ryd-analytics__raw-label">${localize("premiumTeaser_statRaw")}</span>
        <span class="ryd-analytics__raw-value" id="ryd-analytics-raw-dislikes">—</span>
      </div>
      <p class="ryd-analytics__raw-status" id="ryd-analytics-raw-status"></p>
    </div>
    <div id="ryd-analytics-details">
      <div class="ryd-analytics__controls ryd-analytics__detail-controls">
        <div class="ryd-analytics__ranges">${rangeControls}</div>
        ${anchorControls}
        <p class="ryd-analytics__window-hint" id="ryd-analytics-undated-votes" hidden>${localize(
          "premiumAnalytics_undatedVotes",
          [formatVoteDatesStart()],
        )}</p>
      </div>
    <div class="ryd-analytics__body">
      <p class="ryd-analytics__window-hint" id="ryd-analytics-too-few-votes" hidden>${localize(
        "premiumAnalytics_tooFewVotes",
      )}</p>
      <section class="ryd-analytics__section" data-chart="activity">
        <div class="ryd-analytics__section-header">
          <h3 class="ryd-analytics__section-title">${localize("premiumAnalytics_activityTitle")}</h3>
          <button class="ryd-analytics__section-expand" type="button" data-chart="activity" aria-expanded="false">${expandLabel}</button>
        </div>
        <div class="ryd-analytics__section-content">
          <div class="ryd-analytics__chart-meta" id="ryd-analytics-activity-meta" hidden>
            <span class="ryd-analytics__bucket-label" id="ryd-analytics-bucket-label"></span>
          </div>
          <div class="ryd-analytics__chart" id="ryd-analytics-activity"></div>  
        </div>
      </section>
      <section class="ryd-analytics__section" data-chart="lists">
        <div class="ryd-analytics__section-header">
          <h3 class="ryd-analytics__section-title">${localize("premiumAnalytics_listsTitle")}</h3>
          <button class="ryd-analytics__section-expand" type="button" data-chart="lists" aria-expanded="false">${expandLabel}</button> 
        </div>
        <div class="ryd-analytics__section-content">
          <div class="ryd-analytics__lists">
            <div class="ryd-analytics__list" data-type="likes">
              <h4>${localize("premiumAnalytics_listLikesTitle")}</h4>
              <ul class="ryd-analytics__list-items" id="ryd-analytics-top-likes"></ul>
            </div>
            <div class="ryd-analytics__list" data-type="dislikes">
              <h4>${localize("premiumAnalytics_listDislikesTitle")}</h4>
              <ul class="ryd-analytics__list-items" id="ryd-analytics-top-dislikes"></ul>
            </div>
          </div>
        </div>
      </section>
      <section class="ryd-analytics__section" data-chart="map">
        <div class="ryd-analytics__section-header">
          <h3 class="ryd-analytics__section-title">${localize("premiumAnalytics_mapTitle")}</h3>
          <button class="ryd-analytics__section-expand" type="button" data-chart="map" aria-expanded="false">${expandLabel}</button>
        </div>
        <div class="ryd-analytics__section-content">
          <div class="ryd-analytics__map-block">
            <div class="ryd-analytics__map-controls">
              <span class="ryd-analytics__map-label">${localize("premiumAnalytics_mapMetricLabel")}</span>
              <div class="ryd-analytics__modes" role="group" aria-label="${localize("premiumAnalytics_mapMetricLabel")}">${modeControls}</div>
              <button class="ryd-analytics__map-reset" type="button" id="ryd-analytics-map-reset" hidden>${localize(
                "premiumAnalytics_mapReset",
              )}</button>
            </div>
            <div class="ryd-analytics__map" id="ryd-analytics-map"></div>
          </div>
        </div>
      </section>
      <div class="ryd-analytics__footer" id="ryd-analytics-footer"></div>
    </div>
    </div>
  `;
}

export function applyPanelView() {
  const panel = analyticsState.panelElement;
  if (!panel) return;
  const full = analyticsState.panelView === "full";
  const hidden = analyticsState.panelView === "hidden";
  panel.hidden = analyticsState.panelDismissed;
  panel.dataset.view = analyticsState.panelView;
  panel.querySelector("#ryd-analytics-raw-counts").hidden = hidden;
  panel.querySelector(".ryd-analytics__hide").hidden = hidden;
  panel.querySelector(".ryd-analytics__dismiss").hidden = !hidden;
  panel.querySelector("#ryd-analytics-details").hidden = !full;
  const disclosure = panel.querySelector(".ryd-analytics__disclosure");
  disclosure.setAttribute("aria-expanded", `${full}`);
}

function createModeControls() {
  const modes = [
    { key: "likes", label: localize("premiumAnalytics_modeLikes") },
    { key: "dislikes", label: localize("premiumAnalytics_modeDislikes") },
    { key: "ratio", label: localize("premiumAnalytics_modeRatio") },
  ];

  return modes
    .map(({ key, label }) => {
      return `<button class="ryd-mode" type="button" data-mode="${key}">${label}</button>`;
    })
    .join("");
}

function createRangeAnchorControls() {
  const buttons = RANGE_ANCHORS.map((anchor) => {
    const label =
      anchor === "last" ? localize("premiumAnalytics_windowLatest") : localize("premiumAnalytics_windowFirst");
    const title =
      anchor === "last"
        ? localize("premiumAnalytics_windowLatestTitle")
        : localize("premiumAnalytics_windowFirstTitle");
    return `<button class="ryd-range-anchor" type="button" data-anchor="${anchor}" title="${title}">${label}</button>`;
  }).join("");

  return `
    <div class="ryd-analytics__window" role="group" aria-label="${localize("premiumAnalytics_windowGroupLabel")}">
      <span class="ryd-analytics__window-label">${localize("premiumAnalytics_windowGroupLabel")}</span>
      <div class="ryd-analytics__window-toggle">${buttons}</div>
      <span class="ryd-analytics__window-hint" id="ryd-analytics-range-window"></span>
    </div>
  `;
}

function formatRangeLabel(days) {
  return days === 0
    ? localize("premiumAnalytics_rangeLabelAllTime")
    : localize("premiumAnalytics_rangeLabelDays", [`${days}`]);
}

function resolveRangeAnchor() {
  const anchor = typeof analyticsState.rangeAnchor === "string" ? analyticsState.rangeAnchor.toLowerCase() : "";
  return anchor === "last" ? "last" : "first";
}

function formatRangeWindowLabel(anchor) {
  if (
    analyticsState.usingCustomRange &&
    analyticsState.selectionRange?.from != null &&
    analyticsState.selectionRange?.to != null
  ) {
    return localize("premiumAnalytics_windowSummaryCustom");
  }

  const range = analyticsState.currentRange;
  if (!Number.isFinite(range) || range <= 0) {
    return localize("premiumAnalytics_windowSummaryAllTime");
  }
  const absoluteRange = Math.max(0, Math.round(range));
  if (absoluteRange <= 0) {
    return localize("premiumAnalytics_windowSummaryAllTime");
  }
  const dayLabel = formatDayCount(absoluteRange);
  return anchor === "last"
    ? localize("premiumAnalytics_windowSummaryLast", [dayLabel])
    : localize("premiumAnalytics_windowSummaryFirst", [dayLabel]);
}

function formatDayCount(count) {
  const numeric = Number(count);
  const formatted = Number.isFinite(numeric) ? numeric.toLocaleString() : `${count}`;
  if (numeric === 1) {
    return localize("premiumAnalytics_daysSingular", [formatted]);
  }
  return localize("premiumAnalytics_daysPlural", [formatted]);
}

function applyExpansionState() {
  const panel = analyticsState.panelElement;
  if (!panel) return;

  panel.classList.toggle("is-expanded", analyticsState.panelExpanded);
  const expandButton = panel.querySelector(".ryd-analytics__expand");
  if (analyticsState.panelExpanded) {
    positionExpandedPanel(panel, expandButton);
  } else {
    resetPanelPosition(panel, expandButton);
  }
}

export function applyChartExpansionState() {
  const panel = analyticsState.panelElement;
  if (!panel) return;

  const expandedChart = analyticsState.expandedChart;
  const sections = panel.querySelectorAll(".ryd-analytics__section");

  sections.forEach((section) => {
    const chartKey = section.dataset.chart;
    const button = section.querySelector(".ryd-analytics__section-expand");
    const isMatch = expandedChart && chartKey === expandedChart;

    section.classList.toggle("is-expanded", isMatch);

    if (isMatch) {
      positionExpandedSection(section, button);
    } else {
      resetSectionPosition(section, button);
    }
  });
}

function positionExpandedPanel(panel, button) {
  const anchorRect = resolveAnchorRect();
  panel.style.position = "fixed";
  panel.style.top = "72px";
  applyAnchorPosition(panel, anchorRect, { maxWidthFallback: "min(960px, calc(100vw - 48px))" });
  panel.style.maxHeight = "calc(100vh - 96px)";
  panel.style.overflowY = "auto";
  panel.style.zIndex = "2147483646";
  if (button) {
    button.textContent = localize("premiumAnalytics_collapse");
    button.setAttribute("aria-expanded", "true");
    button.classList.add("is-active");
  }
}

function resetPanelPosition(panel, button) {
  panel.removeAttribute("style");
  if (button) {
    button.textContent = localize("premiumAnalytics_expand");
    button.setAttribute("aria-expanded", "false");
    button.classList.remove("is-active");
  }
}

function positionExpandedSection(section, button) {
  const anchorRect = resolveAnchorRect();
  section.style.position = "fixed";
  section.style.top = "72px";
  applyAnchorPosition(section, anchorRect, { maxWidthFallback: "min(960px, calc(100vw - 48px))" });
  section.style.maxHeight = "calc(100vh - 120px)";
  section.style.zIndex = "2147483647";
  section.style.background = "var(--ryd-analytics-bg)";
  section.style.boxShadow = "0 30px 60px rgba(0, 0, 0, 0.45)";
  section.style.padding = "16px";
  section.style.overflowY = "auto";

  const viewportHeight = window.innerHeight || 0;
  const computed = viewportHeight > 0 ? Math.min(viewportHeight * 0.8, viewportHeight - 160) : NaN;
  const targetHeight = Math.max(360, Number.isFinite(computed) && computed > 0 ? computed : 560);
  section.style.height = `${Math.round(targetHeight)}px`;

  section.querySelectorAll(".ryd-analytics__chart, .ryd-analytics__map").forEach((element) => {
    const chartHeight = Math.max(320, Math.round(targetHeight - 120));
    element.style.height = `${chartHeight}px`;
  });
  if (button) {
    button.textContent = localize("premiumAnalytics_collapse");
    button.setAttribute("aria-expanded", "true");
    button.classList.add("is-active");
  }
}

function resetSectionPosition(section, button) {
  section.removeAttribute("style");
  section
    .querySelectorAll(".ryd-analytics__chart, .ryd-analytics__map")
    .forEach((element) => element.removeAttribute("style"));
  if (button) {
    button.textContent = localize("premiumAnalytics_expand");
    button.setAttribute("aria-expanded", "false");
    button.classList.remove("is-active");
  }
}

function applyLoadingState() {
  const panel = analyticsState.panelElement;
  if (!panel) return;
  panel.classList.toggle("is-loading", analyticsState.isLoading);
  panel.setAttribute("aria-busy", analyticsState.isLoading ? "true" : "false");
}

function formatShownDates() {
  return formatDateRange(analyticsState.shownRange, analyticsState.latestBucketMs);
}

function resolveAnchorRect() {
  const selectors = [
    "#primary-inner",
    "#columns #primary-inner",
    "#primary",
    "#columns #primary",
    "ytd-watch-flexy #primary",
    "#columns",
    "ytd-watch-flexy",
  ];

  for (const selector of selectors) {
    const element = document.querySelector(selector);
    if (!element || typeof element.getBoundingClientRect !== "function") continue;
    const rect = element.getBoundingClientRect();
    if (rect && typeof rect.width === "number" && rect.width > 1) {
      return rect;
    }
  }

  return null;
}

function applyAnchorPosition(target, rect, { maxWidthFallback }) {
  if (rect) {
    target.style.left = `${Math.round(rect.left)}px`;
    target.style.width = `${Math.round(rect.width)}px`;
    target.style.transform = "";
    return;
  }

  target.style.left = "50%";
  target.style.width = maxWidthFallback;
  target.style.transform = "translateX(-50%)";
}

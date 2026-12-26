/**
 * @jest-environment jsdom
 */

import { analyticsState, resetStateForVideo } from "./state";
import {
  configurePanelCallbacks,
  ensurePanel,
  updateRangeButtons,
  updateRangeAnchorButtons,
  updateModeButtons,
  setListsLoading,
  renderSummary,
  setFooterMessage,
  setPanelExpanded,
  setLoadingState,
  applyChartExpansionState,
  applyPanelView,
  cancelPanelRetry,
  applyResultState,
  clearPanelContent,
  describeChart,
} from "./panel";

const enMessages = require("../../_locales/en/messages.json");

function getMessage(key, substitutions) {
  const entry = enMessages[key];
  if (!entry) {
    return key;
  }
  let message = entry.message ?? "";
  if (substitutions == null) {
    return message;
  }
  const values = Array.isArray(substitutions) ? substitutions : [substitutions];
  values.forEach((value, index) => {
    const replacement = value != null ? `${value}` : "";
    message = message.replace(new RegExp(`\\$${index + 1}`, "g"), replacement);
  });
  return message;
}

describe("premiumAnalytics.panel", () => {
  function mountSecondaryContainer() {
    document.body.innerHTML = `
      <div id="columns">
        <div id="primary" style="width: 640px; position: relative;"></div>
        <div id="secondary">
          <div id="secondary-inner"></div>
        </div>
      </div>
    `;
  }

  beforeEach(() => {
    global.chrome = {
      i18n: {
        getMessage,
      },
    };
    analyticsState.rangePreset = 30;
    analyticsState.isLoading = false;
    analyticsState.result = null;
    resetStateForVideo();
    analyticsState.panelElement = null;
    analyticsState.panelView = "full";
    analyticsState.panelDismissed = false;
    analyticsState.currentRange = 30;
    analyticsState.rangeAnchor = "first";
    analyticsState.currentMode = "ratio";
    mountSecondaryContainer();
  });

  afterEach(() => {
    document.body.innerHTML = "";
    delete global.chrome;
  });

  it.each([
    ["shows a message that arrived before YouTube built the sidebar", () => {}, "Failed"],
    ["drops such a message when the video changes", clearPanelContent, ""],
  ])("%s", (_name, meanwhile, expected) => {
    document.body.innerHTML = "";
    setFooterMessage("Failed");
    meanwhile();
    mountSecondaryContainer();

    ensurePanel();

    expect(document.querySelector("#ryd-analytics-footer").textContent).toBe(expected);
  });

  it("configures callbacks and triggers them via UI interactions", () => {
    const rangeSpy = jest.fn();
    const anchorSpy = jest.fn();
    const modeSpy = jest.fn();
    const expandSpy = jest.fn();

    configurePanelCallbacks({
      onRangePreset: rangeSpy,
      onRangeAnchorChange: anchorSpy,
      onModeChange: modeSpy,
      onChartExpand: expandSpy,
    });
    const panel = ensurePanel();

    const rangeButton = panel.querySelector(".ryd-range[data-range='7']");
    rangeButton.click();
    expect(rangeSpy).toHaveBeenCalledWith(7);

    const anchorButton = panel.querySelector(".ryd-range-anchor[data-anchor='last']");
    anchorButton.click();
    expect(anchorSpy).toHaveBeenCalledWith("last");

    const modeButton = panel.querySelector(".ryd-mode[data-mode='likes']");
    modeButton.click();
    expect(modeSpy).toHaveBeenCalledWith("likes");

    const activityExpand = panel.querySelector(".ryd-analytics__section-expand[data-chart='activity']");
    activityExpand.click();
    expect(expandSpy).toHaveBeenCalledWith("activity");

    const listsExpand = panel.querySelector(".ryd-analytics__section-expand[data-chart='lists']");
    listsExpand.click();
    expect(expandSpy).toHaveBeenCalledWith("lists");
  });

  it("keeps raw counts visible while the analytics controls and charts are collapsed", () => {
    const panel = ensurePanel();
    const changeView = jest.fn((view) => {
      analyticsState.panelView = view;
      applyPanelView();
    });
    configurePanelCallbacks({ onPanelViewChange: changeView });
    const disclosure = panel.querySelector(".ryd-analytics__disclosure");
    const details = panel.querySelector("#ryd-analytics-details");
    expect(details.hidden).toBe(false);
    expect(disclosure.getAttribute("aria-expanded")).toBe("true");
    panel.querySelector(".ryd-analytics__hide").click();
    expect(changeView).toHaveBeenLastCalledWith("hidden");
    expect(panel.hidden).toBe(false);
    expect(panel.querySelector("#ryd-analytics-raw-counts").hidden).toBe(true);
    expect(panel.querySelector(".ryd-analytics__hide").hidden).toBe(true);
    expect(panel.querySelector(".ryd-analytics__dismiss").hidden).toBe(false);
    expect(disclosure.closest("[hidden]")).toBeNull();
    expect(ensurePanel()).toBe(panel);
    expect(panel.querySelector("#ryd-analytics-raw-counts").hidden).toBe(true);
    disclosure.click();
    expect(changeView).toHaveBeenLastCalledWith("full");
    expect(panel.querySelector("#ryd-analytics-raw-counts").hidden).toBe(false);
    expect(panel.querySelector(".ryd-analytics__hide").hidden).toBe(false);
    expect(panel.querySelector(".ryd-analytics__dismiss").hidden).toBe(true);
    analyticsState.panelView = "raw";
    applyPanelView();
    expect(panel.hidden).toBe(false);

    disclosure.click();
    expect(changeView).toHaveBeenLastCalledWith("full");
    disclosure.click();
    expect(changeView).toHaveBeenLastCalledWith("raw");
    expect(details.hidden).toBe(true);
    expect(disclosure.getAttribute("aria-expanded")).toBe("false");
    expect(panel.querySelector("#ryd-analytics-raw-counts").closest("[hidden]")).toBeNull();
    expect(panel.querySelector(".ryd-range").closest("[hidden]")).toBe(details);
    expect(panel.querySelector("#ryd-analytics-footer").closest("[hidden]")).toBe(details);

    disclosure.click();
    expect(changeView).toHaveBeenLastCalledWith("full");
    expect(details.hidden).toBe(false);
    expect(disclosure.getAttribute("aria-expanded")).toBe("true");
  });

  it("preserves the selected display after the host replaces the panel", () => {
    analyticsState.panelView = "raw";
    const first = ensurePanel();
    first.remove();
    const replacement = ensurePanel();
    expect(replacement).not.toBe(first);
    expect(replacement.querySelector("#ryd-analytics-details").hidden).toBe(true);
  });

  it("dismisses the whole collapsed panel and keeps it dismissed when the host replaces it", () => {
    analyticsState.panelView = "hidden";
    const panel = ensurePanel();
    const dismiss = jest.fn(() => {
      analyticsState.panelDismissed = true;
      applyPanelView();
    });
    configurePanelCallbacks({ onPanelDismiss: dismiss });
    const closeButton = panel.querySelector(".ryd-analytics__dismiss");
    expect(closeButton.getAttribute("aria-label")).toBe(getMessage("hidePremiumAnalytics"));
    expect(closeButton.hidden).toBe(false);
    closeButton.click();
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(panel.hidden).toBe(true);
    expect(analyticsState.panelView).toBe("hidden");
    expect(ensurePanel().hidden).toBe(true);
    panel.remove();
    const replacement = ensurePanel();
    expect(replacement).not.toBe(panel);
    expect(replacement.hidden).toBe(true);
    analyticsState.panelDismissed = false;
    applyPanelView();
    expect(replacement.hidden).toBe(false);
    expect(replacement.querySelector("#ryd-analytics-raw-counts").hidden).toBe(true);
    expect(replacement.querySelector(".ryd-analytics__dismiss").hidden).toBe(false);
  });

  it("keeps activation keys of every button away from host playback shortcuts without cancelling native buttons", () => {
    const panel = ensurePanel();
    const hostShortcut = jest.fn();
    document.addEventListener("keydown", hostShortcut);
    document.addEventListener("keyup", hostShortcut);
    try {
      for (const button of panel.querySelectorAll("button")) {
        for (const type of ["keydown", "keyup"]) {
          for (const key of [" ", "Enter"]) {
            const event = new KeyboardEvent(type, { key, bubbles: true, cancelable: true });
            button.dispatchEvent(event);
            expect(event.defaultPrevented).toBe(false);
          }
        }
      }
      expect(hostShortcut).not.toHaveBeenCalled();
      panel
        .querySelector(".ryd-analytics__disclosure")
        .dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
      expect(hostShortcut).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener("keydown", hostShortcut);
      document.removeEventListener("keyup", hostShortcut);
    }
  });

  it("creates the analytics panel inside the secondary column", () => {
    const panel = ensurePanel();

    expect(panel).not.toBeNull();
    expect(document.querySelector("#secondary-inner").firstChild).toBe(panel);
    expect(panel.querySelector(".ryd-analytics__expand")).toBeNull();
    expect(panel.querySelectorAll(".ryd-analytics__section-expand")).toHaveLength(3);
  });

  it("mounts the panel once the secondary column appears, with one pending retry", () => {
    jest.useFakeTimers();

    try {
      document.body.innerHTML = "";
      expect(ensurePanel()).toBeNull();
      expect(ensurePanel()).toBeNull();
      expect(jest.getTimerCount()).toBe(1);

      mountSecondaryContainer();
      jest.advanceTimersByTime(500);

      expect(document.querySelectorAll(".ryd-premium-analytics")).toHaveLength(1);
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });

  it("does not mount the panel after its pending retry is cancelled", () => {
    jest.useFakeTimers();

    try {
      document.body.innerHTML = "";
      expect(ensurePanel()).toBeNull();

      cancelPanelRetry();
      mountSecondaryContainer();
      jest.advanceTimersByTime(1000);

      expect(document.querySelector(".ryd-premium-analytics")).toBeNull();
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });

  it("renders preset range buttons without custom toggle", () => {
    const panel = ensurePanel();
    const rangeButtons = [...panel.querySelectorAll(".ryd-range")];
    const values = rangeButtons.map((btn) => btn.dataset.range);
    expect(values).toEqual(["7", "30", "90", "0"]);
    expect(rangeButtons.every((btn) => btn.dataset.range !== "custom")).toBe(true);
    const anchorButtons = [...panel.querySelectorAll(".ryd-range-anchor")];
    const anchors = anchorButtons.map((btn) => btn.dataset.anchor);
    expect(anchors).toEqual(["first", "last"]);
  });

  it("updates range button active states based on state", () => {
    const panel = ensurePanel();
    analyticsState.currentRange = 7;

    updateRangeButtons();

    const activeRanges = [...panel.querySelectorAll(".ryd-range.is-active")].map((btn) => btn.dataset.range);
    expect(activeRanges).toContain("7");
    expect(activeRanges).toHaveLength(1);
  });

  it("updates mode button active states", () => {
    const panel = ensurePanel();
    analyticsState.currentMode = "likes";

    updateModeButtons();

    const likesBtn = panel.querySelector(".ryd-mode[data-mode='likes']");
    const ratioBtn = panel.querySelector(".ryd-mode[data-mode='ratio']");
    expect(likesBtn.classList.contains("is-active")).toBe(true);
    expect(ratioBtn.classList.contains("is-active")).toBe(false);
  });

  it("applies loading styles", () => {
    const panel = ensurePanel();
    setLoadingState(true);

    expect(panel.classList.contains("is-loading")).toBe(true);
    expect(panel.getAttribute("aria-busy")).toBe("true");

    setLoadingState(false);
    expect(panel.classList.contains("is-loading")).toBe(false);
    expect(panel.getAttribute("aria-busy")).toBe("false");
  });

  it("shows loading state when requested", () => {
    const panel = ensurePanel();
    setListsLoading();

    expect(panel.classList.contains("is-loading")).toBe(true);
  });

  it("renders summary footer with totals and selected period", () => {
    ensurePanel();
    renderSummary({
      totalLikes: 1200,
      totalDislikes: 300,
      uniqueIps: 45,
      countriesRepresented: 12,
    });

    const footer = document.querySelector("#ryd-analytics-footer");
    const likes = footer.querySelector(".ryd-analytics__totals-likes");
    const dislikes = footer.querySelector(".ryd-analytics__totals-dislikes");
    const summaryMeta = footer.querySelector(".ryd-analytics__summary-meta");
    const periodLabel = footer.querySelector(".ryd-analytics__period-label");

    expect(likes?.textContent).toBe(getMessage("premiumAnalytics_totalsLikes", ["1,200"]));
    expect(dislikes?.textContent).toBe(getMessage("premiumAnalytics_totalsDislikes", ["300"]));
    expect(summaryMeta?.textContent?.trim()).toBe("Captured 1,500 interactions from 12 countries (45 voters)");
    expect(footer.querySelector(".ryd-analytics__counts-help").textContent).toBe(
      "Raw counts cover all votes by extension users. These totals cover only the dates shown.",
    );
    const dayLabel = getMessage("premiumAnalytics_daysPlural", ["30"]);
    const windowLabel = getMessage("premiumAnalytics_windowSummaryFirst", [dayLabel]);
    expect(periodLabel?.textContent).toBe(getMessage("premiumAnalytics_selectedPeriod", [windowLabel]));
  });

  it("updates anchor toggle state and descriptor", () => {
    const panel = ensurePanel();
    analyticsState.rangeAnchor = "last";
    analyticsState.currentRange = 30;
    analyticsState.usingCustomRange = false;

    updateRangeAnchorButtons();

    const activeAnchor = panel.querySelector(".ryd-range-anchor.is-active");
    expect(activeAnchor?.dataset.anchor).toBe("last");
    const descriptor = panel.querySelector("#ryd-analytics-range-window");
    const lastLabel = getMessage("premiumAnalytics_daysPlural", ["30"]);
    expect(descriptor?.textContent).toBe(getMessage("premiumAnalytics_windowSummaryLast", [lastLabel]));
  });

  it.each([
    [24 * 60 * 60 * 1000, Date.UTC(2022, 6, 15, 0, 30), Date.UTC(2026, 11, 6, 23, 30), false],
    [24 * 60 * 60 * 1000, Date.UTC(2023, 0, 2, 0, 30), Date.UTC(2023, 0, 2, 23, 30), true],
  ])("names the dates shown and explains missing older votes", (bucketMs, from, to, noteHidden) => {
    const panel = ensurePanel();
    analyticsState.rangePreset = 0;
    analyticsState.currentRange = 0;
    analyticsState.latestBucketMs = bucketMs;
    analyticsState.shownRange = { from, to };

    updateRangeAnchorButtons();
    renderSummary({ totalLikes: 12 });

    const dates = noteHidden ? "Jan 2, 2023" : "Jul 15, 2022 – Dec 6, 2026";
    expect(panel.querySelector("#ryd-analytics-range-window").textContent).toBe(`All time · ${dates}`);
    expect(panel.querySelector(".ryd-analytics__period-label").textContent).toBe(`Selected period: ${dates}`);
    const note = panel.querySelector("#ryd-analytics-undated-votes");
    expect(note.hidden).toBe(noteHidden);
    expect(note.textContent).toBe("Votes before Jul 15, 2022 have no date and are not shown.");
  });

  it("offers first and latest days only for a range of days", () => {
    const panel = ensurePanel();
    const toggle = panel.querySelector(".ryd-analytics__window-toggle");
    expect(toggle.hidden).toBe(false);
    analyticsState.rangePreset = 0;
    updateRangeAnchorButtons();
    expect(toggle.hidden).toBe(true);
  });

  it("exposes the active choices as pressed buttons", () => {
    const panel = ensurePanel();
    const pressed = () =>
      [...panel.querySelectorAll('[aria-pressed="true"]')].map((button) => Object.values(button.dataset)[0]);
    expect(pressed()).toEqual(["30", "first", "ratio"]);
    analyticsState.usingCustomRange = true;
    analyticsState.rangeAnchor = "last";
    analyticsState.currentMode = "likes";
    updateRangeButtons();
    updateRangeAnchorButtons();
    updateModeButtons();
    expect(pressed()).toEqual(["last", "likes"]);
    expect(panel.querySelector(".ryd-analytics__modes").getAttribute("role")).toBe("group");
  });

  it("shows charts, one sentence or only the footer depending on the result", () => {
    const panel = ensurePanel();
    const visible = () => ({
      sections: [...panel.querySelectorAll(".ryd-analytics__section")].filter((section) => !section.hidden).length,
      sentence: !panel.querySelector("#ryd-analytics-too-few-votes").hidden,
    });

    setLoadingState(true);
    expect(visible()).toEqual({ sections: 3, sentence: false });
    setFooterMessage("Unable to load premium analytics.");
    setLoadingState(false);
    expect(visible()).toEqual({ sections: 0, sentence: false });
    analyticsState.result = "few";
    applyResultState();
    expect(visible()).toEqual({ sections: 0, sentence: true });
    expect(panel.querySelector("#ryd-analytics-too-few-votes").textContent).toBe(
      "Not enough votes in this period for a chart or map.",
    );
    analyticsState.result = "charts";
    applyResultState();
    expect(visible()).toEqual({ sections: 3, sentence: false });
  });

  it("empties the lists, the bucket label and the footer", () => {
    const panel = ensurePanel();
    panel.querySelector("#ryd-analytics-top-likes").innerHTML = "<li>Poland 12</li>";
    panel.querySelector("#ryd-analytics-top-dislikes").innerHTML = "<li>Poland 3</li>";
    panel.querySelector("#ryd-analytics-bucket-label").textContent = "Votes per day";
    renderSummary({ totalLikes: 12, totalDislikes: 3 });
    describeChart("#ryd-analytics-map", "Geography. Poland 12");

    clearPanelContent();

    for (const id of ["top-likes", "top-dislikes", "bucket-label", "footer"]) {
      expect(panel.querySelector(`#ryd-analytics-${id}`).textContent).toBe("");
    }
    expect(panel.querySelector("#ryd-analytics-map").hasAttribute("aria-label")).toBe(false);
  });

  it("sets footer message directly", () => {
    ensurePanel();
    setFooterMessage("Custom message");

    expect(document.querySelector("#ryd-analytics-footer").textContent).toBe("Custom message");
  });

  it("setPanelExpanded respects provided state", () => {
    const panel = ensurePanel();
    setPanelExpanded(true);
    expect(panel.classList.contains("is-expanded")).toBe(true);
    setPanelExpanded(false);
    expect(panel.classList.contains("is-expanded")).toBe(false);
  });

  it("applies chart expansion state exclusively", () => {
    const panel = ensurePanel();
    const activitySection = panel.querySelector(".ryd-analytics__section[data-chart='activity']");
    const listsSection = panel.querySelector(".ryd-analytics__section[data-chart='lists']");
    const mapSection = panel.querySelector(".ryd-analytics__section[data-chart='map']");

    analyticsState.expandedChart = "activity";
    applyChartExpansionState();
    expect(activitySection.classList.contains("is-expanded")).toBe(true);
    expect(listsSection.classList.contains("is-expanded")).toBe(false);
    expect(mapSection.classList.contains("is-expanded")).toBe(false);

    analyticsState.expandedChart = "lists";
    applyChartExpansionState();
    expect(activitySection.classList.contains("is-expanded")).toBe(false);
    expect(listsSection.classList.contains("is-expanded")).toBe(true);
    expect(mapSection.classList.contains("is-expanded")).toBe(false);

    analyticsState.expandedChart = "map";
    applyChartExpansionState();
    expect(activitySection.classList.contains("is-expanded")).toBe(false);
    expect(listsSection.classList.contains("is-expanded")).toBe(false);
    expect(mapSection.classList.contains("is-expanded")).toBe(true);

    analyticsState.expandedChart = null;
    applyChartExpansionState();
    expect(activitySection.classList.contains("is-expanded")).toBe(false);
    expect(listsSection.classList.contains("is-expanded")).toBe(false);
    expect(mapSection.classList.contains("is-expanded")).toBe(false);
  });

  it("positions expanded sections using the first anchor with a valid width", () => {
    const columns = document.querySelector("#columns");
    const primary = document.querySelector("#primary");
    const primaryInner = document.createElement("div");
    primaryInner.id = "primary-inner";
    columns.insertBefore(primaryInner, primary);

    Object.defineProperty(primary, "getBoundingClientRect", {
      value: jest.fn(() => ({ left: 0, top: 0, width: 0, height: 720 })),
      configurable: true,
    });

    Object.defineProperty(primaryInner, "getBoundingClientRect", {
      value: jest.fn(() => ({ left: 120, top: 72, width: 960, height: 720 })),
      configurable: true,
    });

    const panel = ensurePanel();
    analyticsState.expandedChart = "activity";
    applyChartExpansionState();

    const section = panel.querySelector(".ryd-analytics__section[data-chart='activity']");
    expect(section.classList.contains("is-expanded")).toBe(true);
    expect(section.style.left).toBe("120px");
    expect(section.style.width).toBe("960px");
    expect(section.style.transform).toBe("");
  });
});

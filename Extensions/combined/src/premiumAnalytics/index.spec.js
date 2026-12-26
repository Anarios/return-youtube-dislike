/**
 * @jest-environment jsdom
 */

jest.mock("../config", () => ({
  __esModule: true,
  getApiEndpoint: jest.fn((path) => `https://api.example${path}`),
}));

jest.mock("../data-collection-permissions", () => ({
  hasAuthenticationDataPermission: jest.fn(),
  onAuthenticationDataPermissionRemoved: () => () => {},
  usesFirefoxDataCollectionConsent: jest.fn(),
}));

jest.mock("./panel", () => ({
  configurePanelCallbacks: jest.fn(),
  ensurePanel: jest.fn(() => ({})),
  updateRangeButtons: jest.fn(),
  updateRangeAnchorButtons: jest.fn(),
  updateModeButtons: jest.fn(),
  setListsLoading: jest.fn(),
  renderSummary: jest.fn(),
  setFooterMessage: jest.fn(),
  setLoadingState: jest.fn(),
  showPanel: jest.fn(),
  hidePanel: jest.fn(),
  togglePanel: jest.fn(),
  applyChartExpansionState: jest.fn(),
  applyPanelView: jest.fn(),
  setPanelExpanded: jest.fn(),
  cancelPanelRetry: jest.fn(),
  applyResultState: jest.fn(),
  clearPanelContent: jest.fn(),
}));

jest.mock("./rawCounts", () => ({
  loadRawCounts: jest.fn(),
  resetRawCounts: jest.fn(),
}));

jest.mock("./activity", () => ({
  renderActivityChart: jest.fn(),
  clearActivityChart: jest.fn(),
  resetChartZoom: jest.fn(),
  resizeActivityChart: jest.fn(),
  refreshActivityTheme: jest.fn(),
  disposeActivityChart: jest.fn(),
  registerZoomSelectionListener: jest.fn(),
}));

jest.mock("./map", () => ({
  ensureMapChart: jest.fn(),
  renderMap: jest.fn(),
  refreshMapTheme: jest.fn(),
  clearMapChart: jest.fn(),
  resizeMapChart: jest.fn(),
  disposeMapChart: jest.fn(),
}));

jest.mock("./lists", () => ({
  updateCountryList: jest.fn(),
}));

jest.mock("./teaser", () => ({
  setTeaserSuppressed: jest.fn(),
  TEASER_SUPPRESSION_REASON_PREMIUM: "premium",
}));

jest.mock("./utils", () => {
  const actual = jest.requireActual("./utils");
  return {
    __esModule: true,
    ...actual,
    safeJson: jest.fn(async () => ({ error: "membership_inactive" })),
    toEpoch: jest.fn(actual.toEpoch),
  };
});

jest.mock("./logging", () => ({
  logFetchRequest: jest.fn(),
}));

const panelMocks = jest.requireMock("./panel");
const activityMocks = jest.requireMock("./activity");
const mapMocks = jest.requireMock("./map");
const listsMocks = jest.requireMock("./lists");
const utilsMocks = jest.requireMock("./utils");
const loggingMocks = jest.requireMock("./logging");
const configMocks = jest.requireMock("../config");
const { hasAuthenticationDataPermission: mockHasAuthenticationDataPermission } = jest.requireMock(
  "../data-collection-permissions",
);
const { usesFirefoxDataCollectionConsent: mockUsesFirefoxDataCollectionConsent } = jest.requireMock(
  "../data-collection-permissions",
);

const {
  configurePanelCallbacks: mockConfigurePanelCallbacks,
  ensurePanel: mockEnsurePanel,
  updateRangeButtons: mockUpdateRangeButtons,
  updateModeButtons: mockUpdateModeButtons,
  renderSummary: mockRenderSummary,
  setFooterMessage: mockSetFooterMessage,
  setLoadingState: mockSetLoadingState,
  applyChartExpansionState: mockApplyChartExpansionState,
} = panelMocks;

const { updateCountryList: mockUpdateCountryList } = listsMocks;
const { loadRawCounts: mockLoadRawCounts } = jest.requireMock("./rawCounts");

const {
  renderActivityChart: mockRenderActivityChart,
  resetChartZoom: mockResetChartZoom,
  resizeActivityChart: mockResizeActivityChart,
  disposeActivityChart: mockDisposeActivityChart,
  registerZoomSelectionListener: mockRegisterZoomSelectionListener,
} = activityMocks;

const {
  ensureMapChart: mockEnsureMapChart,
  renderMap: mockRenderMap,
  resizeMapChart: mockResizeMapChart,
  disposeMapChart: mockDisposeMapChart,
} = mapMocks;

const { safeJson: mockSafeJson, toEpoch: mockToEpoch } = utilsMocks;

const { logFetchRequest: mockLogFetchRequest } = loggingMocks;
const { getApiEndpoint: mockGetApiEndpoint } = configMocks;
const { setTeaserSuppressed: mockSetTeaserSuppressed, TEASER_SUPPRESSION_REASON_PREMIUM } =
  jest.requireMock("./teaser");

jest.mock("../utils", () => {
  const actual = jest.requireActual("../utils");
  return {
    ...actual,
    getVideoId: jest.fn(() => "video1234567"),
  };
});

import { analyticsState, resetSessionState, resetStateForVideo } from "./state";
import { initPremiumAnalytics, requestAnalytics, teardownPremiumAnalytics, updatePremiumSession } from "./index";
const premiumAnalyticsModule = require("./index");

const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));

const WATCH_VIDEO_ID = "abcdefghijk";
const { getVideoId: mockGetVideoId } = jest.requireMock("../utils");
const defaultGetVideoId = mockGetVideoId.getMockImplementation();

function initOnWatchPage() {
  const videoId = "video123456";
  mockGetVideoId.mockReturnValue(videoId);
  analyticsState.currentVideoId = videoId;
  initPremiumAnalytics();
}

function rateLimitResponse(retryAfter = "1") {
  const headers = new Headers(retryAfter === null ? {} : { "Retry-After": retryAfter });
  return errorResponse(429, "analytics_busy", headers);
}

function errorResponse(status, error, headers = new Headers()) {
  const json = async () => ({ error });
  return { ok: false, status, headers, json, clone: () => ({ json }) };
}

const enMessages = require("../../_locales/en/messages.json");
const jaMessages = require("../../_locales/ja/messages.json");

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

describe("premiumAnalytics", () => {
  let random;

  beforeEach(() => {
    jest.clearAllMocks();
    random = jest.spyOn(Math, "random").mockReturnValue(0);
    mockGetApiEndpoint.mockImplementation((path) => `https://api.example${path}`);
    mockToEpoch.mockImplementation(jest.requireActual("./utils").toEpoch);
    mockHasAuthenticationDataPermission.mockResolvedValue(true);
    mockUsesFirefoxDataCollectionConsent.mockReturnValue(false);
    analyticsState.rangePreset = 0;
    analyticsState.preferencesLoaded = true;
    analyticsState.requestPending = false;
    analyticsState.result = null;
    resetStateForVideo();
    resetSessionState();
    analyticsState.sessionToken = "token";
    analyticsState.sessionActive = true;
    analyticsState.membershipTier = "premium";
    analyticsState.currentRange = 7;
    analyticsState.rangeAnchor = "first";
    analyticsState.currentVideoId = "video1234567";
    analyticsState.zoomListenerRegistered = false;
    analyticsState.initialized = false;
    analyticsState.panelView = "full";
    analyticsState.panelDismissed = false;
    global.chrome = {
      runtime: {},
      i18n: {
        getMessage,
      },
    };
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            timeSeries: {
              points: [],
              totalRangeStartUtc: "2025-01-01T00:00:00Z",
              totalRangeEndUtc: "2025-01-10T00:00:00Z",
              selectedRangeStartUtc: "2025-01-01T00:00:00Z",
              selectedRangeEndUtc: "2025-01-07T00:00:00Z",
            },
            geo: { topLikes: [], topDislikes: [], countries: [] },
            summary: {
              totalLikes: 10,
              totalDislikes: 5,
              uniqueIps: 3,
              countriesRepresented: 2,
              peakLikes: { timestampUtc: "2025-01-01T00:00:00Z", count: 5 },
              peakDislikes: { timestampUtc: "2025-01-01T01:00:00Z", count: 2 },
            },
          }),
      }),
    );
    mockEnsurePanel.mockReturnValue({
      querySelector: jest.fn(() => ({
        innerHTML: "",
        querySelector: jest.fn(),
      })),
    });
  });

  afterEach(() => {
    teardownPremiumAnalytics();
    mockSetLoadingState.mockReset();
    random.mockRestore();
    mockGetVideoId.mockImplementation(defaultGetVideoId);
    document.documentElement.removeAttribute("dark");
    delete global.fetch;
    delete global.chrome;
  });

  it("starts analytics immediately on a watch page and sends nothing for Shorts", async () => {
    const originalUrl = window.location.href;
    window.history.replaceState(null, "", `/watch?v=${WATCH_VIDEO_ID}`);
    mockGetVideoId.mockImplementation(jest.requireActual("../utils").getVideoId);
    try {
      initPremiumAnalytics();

      expect(fetch).toHaveBeenCalledTimes(1);
      expect(new URL(fetch.mock.calls[0][0]).pathname).toContain(WATCH_VIDEO_ID);
      expect(new URL(fetch.mock.calls[0][0]).searchParams.get("rangeDays")).toBe("0");
      await flushPromises();
      expect(mockRenderSummary).toHaveBeenCalledTimes(1);

      mockEnsurePanel.mockClear();
      mockLoadRawCounts.mockClear();
      window.history.replaceState(null, "", "/shorts/zyxwvutsrqp");
      document.dispatchEvent(new Event("yt-navigate-finish"));
      updatePremiumSession({ token: "renewed", active: true, membershipTier: "premium" });
      await flushPromises();
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(mockEnsurePanel).not.toHaveBeenCalled();
      expect(mockLoadRawCounts).not.toHaveBeenCalled();
      expect(mockDisposeActivityChart).toHaveBeenCalled();
    } finally {
      window.history.replaceState(null, "", originalUrl);
    }
  });

  function useStorage(saved = {}) {
    const storage = { read: null, listener: null, set: jest.fn() };
    chrome.storage = {
      sync: {
        get: jest.fn((_keys, callback) => {
          storage.read = () => callback(saved);
        }),
        set: storage.set,
      },
      onChanged: {
        addListener: jest.fn((listener) => {
          storage.listener = listener;
        }),
        removeListener: jest.fn(),
      },
    };
    return storage;
  }

  function requestedParams(call = -1) {
    return Object.fromEntries(new URL(fetch.mock.calls.at(call)[0]).searchParams);
  }

  function openVideo(videoId) {
    mockGetVideoId.mockReturnValue(videoId);
    document.dispatchEvent(new Event("yt-navigate-finish"));
  }

  it.each([
    [{}, { rangeDays: "0", rangeAnchor: "first" }],
    [
      { premiumAnalyticsRange: 90, premiumAnalyticsRangeAnchor: "last" },
      { rangeDays: "90", rangeAnchor: "last" },
    ],
    [
      { premiumAnalyticsRange: 13, premiumAnalyticsRangeAnchor: "middle" },
      { rangeDays: "0", rangeAnchor: "first" },
    ],
  ])("sends one request with the remembered range %j", async (saved, expected) => {
    mockGetVideoId.mockReturnValue(WATCH_VIDEO_ID);
    const storage = useStorage(saved);
    initPremiumAnalytics();
    expect(fetch).not.toHaveBeenCalled();
    storage.read();
    await flushPromises();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(requestedParams()).toMatchObject(expected);
  });

  it("remembers a range chosen before the saved one was read", async () => {
    mockGetVideoId.mockReturnValue(WATCH_VIDEO_ID);
    const storage = useStorage({ premiumAnalyticsRange: 90 });
    initPremiumAnalytics();
    const { onRangePreset, onRangeAnchorChange } = mockConfigurePanelCallbacks.mock.calls.at(-1)[0];
    onRangePreset(30);
    expect(storage.set).toHaveBeenLastCalledWith({ premiumAnalyticsRange: 30, premiumAnalyticsRangeAnchor: "first" });
    storage.read();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(requestedParams().rangeDays).toBe("30");
    onRangeAnchorChange("last");
    expect(storage.set).toHaveBeenLastCalledWith({ premiumAnalyticsRange: 30, premiumAnalyticsRangeAnchor: "last" });
    openVideo("video123456");
    expect(requestedParams()).toMatchObject({ rangeDays: "30", rangeAnchor: "last" });
  });

  it.each([
    [{ premiumAnalyticsView: "raw" }, { premiumAnalyticsView: { newValue: "full" } }],
    [{ premiumAnalyticsView: "hidden" }, { premiumAnalyticsView: { newValue: "full" } }],
    [{ hidePremiumTeaser: true }, { hidePremiumTeaser: { newValue: false } }],
  ])("requests analytics for a panel saved as %j only when it opens", async (saved, opened) => {
    mockGetVideoId.mockReturnValue(WATCH_VIDEO_ID);
    const storage = useStorage(saved);
    initPremiumAnalytics();
    storage.read();
    openVideo("video123456");
    updatePremiumSession({ token: "renewed", active: true, membershipTier: "premium" });
    await flushPromises();
    expect(fetch).not.toHaveBeenCalled();

    storage.listener(opened, "sync");
    storage.listener(opened, "sync");
    await flushPromises();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toContain("video123456");
  });

  it.each([
    ["hidden", { premiumAnalyticsView: "hidden" }],
    ["dismissed", { hidePremiumTeaser: true }],
  ])("loads raw counts for a %s panel only when it is shown again", (_name, saved) => {
    mockGetVideoId.mockReturnValue(WATCH_VIDEO_ID);
    const storage = useStorage(saved);
    initPremiumAnalytics();
    expect(mockLoadRawCounts).not.toHaveBeenCalled();
    storage.read();
    openVideo("video123456");
    openVideo("video123456");
    updatePremiumSession({ token: "renewed", active: true, membershipTier: "premium" });
    expect(mockLoadRawCounts).not.toHaveBeenCalled();

    const shown = { premiumAnalyticsView: { newValue: "raw" }, hidePremiumTeaser: { newValue: false } };
    storage.listener(shown, "sync");
    expect(mockLoadRawCounts).toHaveBeenCalledTimes(1);
    expect(mockLoadRawCounts).toHaveBeenCalledWith("video123456");
  });

  it("forgets the countries of the old range before the map is redrawn for a new one", async () => {
    initOnWatchPage();
    requestAnalytics();
    await flushPromises();
    analyticsState.latestCountries = [{ countryCode: "PL", likes: 9, dislikes: 1 }];
    analyticsState.latestSubdivisions = [{ countryCode: "US", likes: 9, dislikes: 1 }];
    mockRenderMap.mockClear();
    fetch.mockReturnValue(new Promise(() => {}));
    const { onRangePreset, onModeChange } = mockConfigurePanelCallbacks.mock.calls.at(-1)[0];

    onRangePreset(30);
    onModeChange("likes");

    expect(mockRenderMap).toHaveBeenCalledTimes(1);
    expect(analyticsState.latestCountries).toEqual([]);
    expect(analyticsState.latestSubdivisions).toEqual([]);
  });

  it("cancels a running request when the next video opens behind a collapsed panel", () => {
    initOnWatchPage();
    fetch.mockReturnValue(new Promise(() => {}));
    requestAnalytics();
    const { signal } = fetch.mock.calls[0][1];
    const { onPanelViewChange } = mockConfigurePanelCallbacks.mock.calls.at(-1)[0];
    onPanelViewChange("raw");
    openVideo(WATCH_VIDEO_ID);
    expect(signal.aborted).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(mockSetLoadingState).toHaveBeenLastCalledWith(false);
  });

  const ZOOM = { from: Date.UTC(2025, 0, 2), to: Date.UTC(2025, 0, 15) };

  function trackLoadingState() {
    mockSetLoadingState.mockImplementation((isLoading) => {
      analyticsState.isLoading = isLoading;
    });
  }

  it("asks again when the panel is reopened after a failed request, but not after a finished one", async () => {
    trackLoadingState();
    const success = await fetch();
    fetch.mockClear();
    fetch.mockResolvedValueOnce(errorResponse(500, "analytics_failure")).mockResolvedValueOnce(success);
    const storage = useStorage();
    initOnWatchPage();
    storage.read();
    requestAnalytics();
    await flushPromises();
    const { onPanelViewChange } = mockConfigurePanelCallbacks.mock.calls.at(-1)[0];

    onPanelViewChange("raw");
    expect(fetch).toHaveBeenCalledTimes(1);
    onPanelViewChange("full");
    storage.listener({ premiumAnalyticsView: { newValue: "full" } }, "sync");
    await flushPromises();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(mockRenderSummary).toHaveBeenCalledTimes(1);

    onPanelViewChange("raw");
    onPanelViewChange("full");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("waits in a background tab until the tab is visible", () => {
    const hidden = jest.spyOn(document, "hidden", "get").mockReturnValue(true);
    try {
      mockGetVideoId.mockReturnValue(WATCH_VIDEO_ID);
      initPremiumAnalytics();
      document.dispatchEvent(new Event("visibilitychange"));
      expect(fetch).not.toHaveBeenCalled();

      hidden.mockReturnValue(false);
      document.dispatchEvent(new Event("visibilitychange"));
      document.dispatchEvent(new Event("visibilitychange"));
      expect(fetch).toHaveBeenCalledTimes(1);
    } finally {
      hidden.mockRestore();
    }
  });

  it.each([
    ["a zoom", 100, 0],
    ["a busy retry", 900, 1],
  ])("postpones %s that is still waiting when the tab is hidden", async (_name, delay, sent) => {
    jest.useFakeTimers();
    trackLoadingState();
    const hidden = jest.spyOn(document, "hidden", "get").mockReturnValue(false);
    try {
      initOnWatchPage();
      requestAnalytics();
      await jest.advanceTimersByTimeAsync(0);
      fetch.mockClear();
      mockSafeJson.mockResolvedValue({ error: "analytics_busy" });
      fetch.mockResolvedValueOnce(rateLimitResponse());

      mockRegisterZoomSelectionListener.mock.calls.at(-1)[0](ZOOM);
      await jest.advanceTimersByTimeAsync(delay);
      hidden.mockReturnValue(true);
      document.dispatchEvent(new Event("visibilitychange"));
      await jest.advanceTimersByTimeAsync(5000);
      expect(fetch).toHaveBeenCalledTimes(sent);
      expect(analyticsState.isLoading).toBe(false);

      hidden.mockReturnValue(false);
      document.dispatchEvent(new Event("visibilitychange"));
      expect(fetch).toHaveBeenCalledTimes(sent + 1);
      expect(requestedParams().selectedRangeStartUtc).toBe("2025-01-02T00:00:00.000Z");
    } finally {
      hidden.mockRestore();
      jest.useRealTimers();
    }
  });

  it.each([
    ["the same video is opened again", () => openVideo("video123456")],
    [
      "the sign-in is confirmed",
      () => updatePremiumSession({ token: "token", active: true, membershipTier: "premium" }),
    ],
    [
      "the sign-in is renewed",
      () => updatePremiumSession({ token: "renewed", active: true, membershipTier: "premium" }),
    ],
  ])("fills the panel again once when YouTube rebuilt the sidebar and %s", async (_name, event) => {
    initOnWatchPage();
    const panel = document.createElement("section");
    document.body.append(panel);
    analyticsState.panelElement = panel;
    openVideo("video123456");
    expect(fetch).not.toHaveBeenCalled();
    requestAnalytics();
    await flushPromises();
    fetch.mockClear();
    mockDisposeActivityChart.mockClear();
    mockDisposeMapChart.mockClear();
    mockRenderActivityChart.mockClear();

    panel.remove();
    event();
    await flushPromises();

    expect(mockDisposeActivityChart).toHaveBeenCalled();
    expect(mockDisposeMapChart).toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(mockRenderActivityChart).toHaveBeenCalledTimes(1);
  });

  it("never names the dates of a zoom above the data of another period", async () => {
    jest.useFakeTimers();
    try {
      initOnWatchPage();
      requestAnalytics();
      await jest.advanceTimersByTimeAsync(0);
      expect(analyticsState.shownRange).not.toBeNull();
      analyticsState.expandedChart = "activity";
      [mockDisposeActivityChart, mockDisposeMapChart, panelMocks.clearPanelContent].forEach((mock) => mock.mockClear());
      fetch.mockResolvedValueOnce(errorResponse(500, "analytics_failure"));

      mockRegisterZoomSelectionListener.mock.calls.at(-1)[0](ZOOM);
      expect(analyticsState.shownRange).toBeNull();
      await jest.advanceTimersByTimeAsync(400);

      expect(analyticsState.shownRange).toBeNull();
      expect(analyticsState.result).toBeNull();
      expect(analyticsState.expandedChart).toBeNull();
      expect(mockDisposeActivityChart).toHaveBeenCalled();
      expect(mockDisposeMapChart).toHaveBeenCalled();
      expect(panelMocks.clearPanelContent).toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it("keeps the dates and the preset when the slider reports the range already shown", async () => {
    initOnWatchPage();
    requestAnalytics();
    await flushPromises();
    const shown = analyticsState.shownRange;

    mockRegisterZoomSelectionListener.mock.calls.at(-1)[0]({ ...analyticsState.selectionRange });

    expect(shown).not.toBeNull();
    expect(analyticsState.shownRange).toBe(shown);
    expect(analyticsState.usingCustomRange).toBe(false);
  });

  it.each([
    ["during the delay after a zoom", 100, 0],
    ["while the server is answering", 400, 1],
    ["while a busy server is waited for", 900, 1],
  ])("sends nothing more when the panel is collapsed %s and repeats the zoom later", async (_name, delay, sent) => {
    jest.useFakeTimers();
    trackLoadingState();
    try {
      initOnWatchPage();
      requestAnalytics();
      await jest.advanceTimersByTimeAsync(0);
      fetch.mockClear();
      mockSafeJson.mockResolvedValue({ error: "analytics_busy" });
      fetch.mockImplementationOnce(() => new Promise((resolve) => setTimeout(resolve, 300, rateLimitResponse())));
      const { onPanelViewChange } = mockConfigurePanelCallbacks.mock.calls.at(-1)[0];

      mockRegisterZoomSelectionListener.mock.calls.at(-1)[0](ZOOM);
      await jest.advanceTimersByTimeAsync(delay);
      onPanelViewChange("raw");
      await jest.advanceTimersByTimeAsync(5000);
      expect(fetch).toHaveBeenCalledTimes(sent);
      expect(analyticsState.isLoading).toBe(false);

      onPanelViewChange("full");
      expect(fetch).toHaveBeenCalledTimes(sent + 1);
      expect(requestedParams().selectedRangeStartUtc).toBe("2025-01-02T00:00:00.000Z");
    } finally {
      jest.useRealTimers();
    }
  });

  it.each(["video change", "latest days"])("drops a zoom after %s and returns to the chosen range", async (next) => {
    jest.useFakeTimers();
    try {
      initOnWatchPage();
      const { onRangePreset, onRangeAnchorChange } = mockConfigurePanelCallbacks.mock.calls.at(-1)[0];
      onRangePreset(90);
      const onSelection = mockRegisterZoomSelectionListener.mock.calls.at(-1)[0];
      onSelection(ZOOM);
      await jest.advanceTimersByTimeAsync(400);
      expect(requestedParams()).toHaveProperty("selectedRangeStartUtc");

      if (next === "video change") openVideo(WATCH_VIDEO_ID);
      else onRangeAnchorChange("last");

      expect(requestedParams().rangeDays).toBe("90");
      expect(analyticsState.currentRange).toBe(90);
      expect(analyticsState.usingCustomRange).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it.each(["running", "failed"])("shows nothing of the previous video while the next request is %s", async (status) => {
    initOnWatchPage();
    requestAnalytics();
    await flushPromises();
    expect(analyticsState.result).toBe("charts");
    expect(analyticsState.shownRange).not.toBeNull();
    [mockDisposeActivityChart, mockDisposeMapChart, panelMocks.clearPanelContent].forEach((mock) => mock.mockClear());
    mockRenderActivityChart.mockClear();
    if (status === "running") fetch.mockReturnValueOnce(new Promise(() => {}));
    else fetch.mockResolvedValueOnce(errorResponse(503, "analytics_timeout"));

    openVideo(WATCH_VIDEO_ID);
    await flushPromises();

    expect(mockDisposeActivityChart).toHaveBeenCalled();
    expect(mockDisposeMapChart).toHaveBeenCalled();
    expect(panelMocks.clearPanelContent).toHaveBeenCalled();
    expect(mockRenderActivityChart).not.toHaveBeenCalled();
    expect(analyticsState.result).toBeNull();
    expect(analyticsState.shownRange).toBeNull();
  });

  function respondWithVotes(totalLikes, totalDislikes) {
    const range = { from: "2026-12-01T10:00:00Z", to: "2026-12-05T10:00:00Z" };
    fetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        timeSeries: {
          bucket: "hour",
          points: [],
          totalRangeStartUtc: range.from,
          totalRangeEndUtc: range.to,
          selectedRangeStartUtc: range.from,
          selectedRangeEndUtc: range.to,
        },
        geo: { topLikes: [], topDislikes: [], countries: [] },
        summary: { totalLikes, totalDislikes },
      }),
    });
  }

  it.each([
    [0, 0, "few"],
    [6, 3, "few"],
    [6, 4, "charts"],
  ])("shows the totals of %i likes and %i dislikes with the result %s", async (likes, dislikes, result) => {
    respondWithVotes(likes, dislikes);
    requestAnalytics();
    await flushPromises();

    expect(analyticsState.result).toBe(result);
    expect(mockRenderSummary).toHaveBeenCalledWith({ totalLikes: likes, totalDislikes: dislikes });
    const charts = Number(result === "charts");
    expect(mockRenderActivityChart).toHaveBeenCalledTimes(charts);
    expect(mockRenderMap).toHaveBeenCalledTimes(charts);
  });

  it("keeps the chart of a zoom with few votes so that it can be zoomed out", async () => {
    respondWithVotes(2, 0);
    requestAnalytics({ selection: { from: Date.UTC(2026, 11, 1), to: Date.UTC(2026, 11, 2) } });
    await flushPromises();
    expect(analyticsState.result).toBe("charts");
    expect(mockRenderActivityChart).toHaveBeenCalledTimes(1);
  });

  it("shows no dates for a video without dated votes", async () => {
    const now = "2026-12-26T10:00:00Z";
    fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ timeSeries: { bucket: "hour", selectedRangeStartUtc: now, selectedRangeEndUtc: now } }),
    });
    requestAnalytics();
    await flushPromises();
    expect(analyticsState.result).toBe("few");
    expect(analyticsState.shownRange).toBeNull();
  });

  it("closes an expanded chart with Escape", () => {
    initPremiumAnalytics();
    const { onChartExpand } = mockConfigurePanelCallbacks.mock.calls.at(-1)[0];
    onChartExpand("map");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    expect(analyticsState.expandedChart).toBe("map");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(analyticsState.expandedChart).toBeNull();
  });

  it("persists display changes, closes enlarged charts, and resizes on reopening", () => {
    const set = jest.fn();
    chrome.storage = { sync: { set } };
    initPremiumAnalytics();
    const { onPanelViewChange } = mockConfigurePanelCallbacks.mock.calls.at(-1)[0];
    analyticsState.expandedChart = "map";
    onPanelViewChange("raw");
    expect(analyticsState.panelView).toBe("raw");
    expect(analyticsState.expandedChart).toBeNull();
    expect(panelMocks.setPanelExpanded).toHaveBeenCalledWith(false);
    expect(set).toHaveBeenLastCalledWith({ premiumAnalyticsView: "raw" });
    onPanelViewChange("hidden");
    expect(analyticsState.panelView).toBe("hidden");
    expect(analyticsState.panelDismissed).toBe(false);
    expect(set).toHaveBeenLastCalledWith({ premiumAnalyticsView: "hidden" });
    mockResizeActivityChart.mockClear();
    mockResizeMapChart.mockClear();
    onPanelViewChange("full");
    expect(mockResizeActivityChart).toHaveBeenCalledTimes(1);
    expect(mockResizeMapChart).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenLastCalledWith({ premiumAnalyticsView: "full" });
  });

  it("restores and synchronizes the display preference without overwriting a newer click", () => {
    let storageCallback;
    let storageListener;
    const removeListener = jest.fn();
    chrome.storage = {
      sync: {
        get: jest.fn((keys, callback) => {
          storageCallback = callback;
        }),
        set: jest.fn(),
      },
      onChanged: {
        addListener: jest.fn((listener) => {
          storageListener = listener;
        }),
        removeListener,
      },
    };
    initPremiumAnalytics();
    storageCallback({ premiumAnalyticsView: "raw" });
    expect(analyticsState.panelView).toBe("raw");
    const { onPanelViewChange } = mockConfigurePanelCallbacks.mock.calls.at(-1)[0];
    onPanelViewChange("full");
    storageCallback({ premiumAnalyticsView: "raw" });
    expect(analyticsState.panelView).toBe("full");
    storageListener({ premiumAnalyticsView: { newValue: "raw" } }, "sync");
    expect(analyticsState.panelView).toBe("raw");
    storageListener({ hidePremiumTeaser: { newValue: true } }, "sync");
    expect(analyticsState.panelView).toBe("raw");
    expect(analyticsState.panelDismissed).toBe(true);
    storageListener({ premiumAnalyticsView: { newValue: "full" } }, "sync");
    expect(analyticsState.panelView).toBe("full");
    expect(analyticsState.panelDismissed).toBe(true);
    storageListener({ hidePremiumTeaser: { newValue: false } }, "sync");
    expect(analyticsState.panelView).toBe("full");
    expect(analyticsState.panelDismissed).toBe(false);
    storageListener({ premiumAnalyticsView: { newValue: "raw" } }, "sync");
    resetStateForVideo();
    expect(analyticsState.panelView).toBe("raw");
    teardownPremiumAnalytics();
    expect(removeListener).toHaveBeenCalledWith(storageListener);
    storageCallback({ premiumAnalyticsView: "full" });
    expect(analyticsState.panelView).toBe("raw");
  });

  it.each(["raw", "hidden"])("restores a saved dismissed panel in its %s view from the popup setting", (view) => {
    let listener;
    chrome.storage = {
      sync: { get: jest.fn((keys, callback) => callback({ premiumAnalyticsView: view, hidePremiumTeaser: true })) },
      onChanged: {
        addListener: jest.fn((callback) => {
          listener = callback;
        }),
        removeListener: jest.fn(),
      },
    };
    initPremiumAnalytics();
    expect(analyticsState.panelView).toBe(view);
    expect(analyticsState.panelDismissed).toBe(true);
    listener({ hidePremiumTeaser: { newValue: false } }, "sync");
    expect(analyticsState.panelView).toBe(view);
    expect(analyticsState.panelDismissed).toBe(false);
  });

  it("dismisses a header-only panel through the shared setting without losing its display mode", () => {
    let initialRead;
    let listener;
    const set = jest.fn();
    chrome.storage = {
      sync: {
        get: jest.fn((keys, callback) => {
          initialRead = callback;
        }),
        set,
      },
      onChanged: {
        addListener: jest.fn((callback) => {
          listener = callback;
        }),
        removeListener: jest.fn(),
      },
    };
    initPremiumAnalytics();
    const { onPanelViewChange, onPanelDismiss } = mockConfigurePanelCallbacks.mock.calls.at(-1)[0];
    onPanelViewChange("hidden");
    expect(analyticsState.panelView).toBe("hidden");
    expect(analyticsState.panelDismissed).toBe(false);
    onPanelDismiss();
    expect(set).toHaveBeenLastCalledWith({ hidePremiumTeaser: true });
    expect(analyticsState.panelDismissed).toBe(true);
    initialRead({ premiumAnalyticsView: "full", hidePremiumTeaser: false });
    resetStateForVideo();
    expect(analyticsState.panelView).toBe("hidden");
    expect(analyticsState.panelDismissed).toBe(true);
    listener({ hidePremiumTeaser: { newValue: false } }, "sync");
    expect(analyticsState.panelView).toBe("hidden");
    expect(analyticsState.panelDismissed).toBe(false);
    onPanelViewChange("full");
    expect(analyticsState.panelView).toBe("full");
    expect(analyticsState.panelDismissed).toBe(false);
  });

  it("applies saved dismissal even when a view click wins the initial storage race", () => {
    let initialRead;
    chrome.storage = {
      sync: {
        get: jest.fn((keys, callback) => {
          initialRead = callback;
        }),
        set: jest.fn(),
      },
      onChanged: { addListener: jest.fn(), removeListener: jest.fn() },
    };
    initPremiumAnalytics();
    const { onPanelViewChange } = mockConfigurePanelCallbacks.mock.calls.at(-1)[0];
    onPanelViewChange("raw");
    initialRead({ premiumAnalyticsView: "full", hidePremiumTeaser: true });
    expect(analyticsState.panelView).toBe("raw");
    expect(analyticsState.panelDismissed).toBe(true);
    expect(chrome.storage.sync.set).toHaveBeenLastCalledWith({ premiumAnalyticsView: "raw" });
  });

  it("repaints existing charts after a host theme toggle without fetching or changing the selected range", async () => {
    document.documentElement.removeAttribute("dark");
    initPremiumAnalytics();
    await flushPromises();
    analyticsState.selectionRange = { from: 10, to: 20 };
    analyticsState.mapView = "us";
    fetch.mockClear();
    activityMocks.refreshActivityTheme.mockClear();
    mapMocks.refreshMapTheme.mockClear();
    mockRenderMap.mockClear();
    document.documentElement.setAttribute("dark", "");
    await flushPromises();
    expect(activityMocks.refreshActivityTheme).toHaveBeenCalledTimes(1);
    expect(mapMocks.refreshMapTheme).toHaveBeenCalledTimes(1);
    expect(mockRenderMap).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(analyticsState.selectionRange).toEqual({ from: 10, to: 20 });
    expect(analyticsState.mapView).toBe("us");
    teardownPremiumAnalytics();
    document.documentElement.removeAttribute("dark");
    await flushPromises();
    expect(activityMocks.refreshActivityTheme).toHaveBeenCalledTimes(1);
  });

  it("initializes only once and wires listeners", () => {
    initPremiumAnalytics();
    expect(mockConfigurePanelCallbacks).toHaveBeenCalled();
    expect(mockRegisterZoomSelectionListener).toHaveBeenCalledTimes(1);
    const listener = mockRegisterZoomSelectionListener.mock.calls.at(-1)?.[0];
    expect(typeof listener).toBe("function");

    const callbacks = mockConfigurePanelCallbacks.mock.calls.at(-1)?.[0];
    expect(typeof callbacks?.onChartExpand).toBe("function");

    initPremiumAnalytics();
    expect(mockConfigurePanelCallbacks).toHaveBeenCalledTimes(1);
    expect(mockRegisterZoomSelectionListener).toHaveBeenCalledTimes(1);
  });

  it("requests analytics and renders results", async () => {
    requestAnalytics();

    await flushPromises();

    expect(fetch).toHaveBeenCalled();
    expect(mockRenderActivityChart).toHaveBeenCalled();
    expect(mockUpdateCountryList).toHaveBeenCalled();
    expect(mockRenderSummary).toHaveBeenCalled();
    expect(mockSetLoadingState).toHaveBeenCalledWith(true);
    expect(mockSetLoadingState).toHaveBeenCalledWith(false);
    expect(mockToEpoch).toHaveBeenCalledWith("2025-01-01T00:00:00Z");
    expect(mockToEpoch).toHaveBeenCalledWith("2025-01-07T00:00:00Z");
  });

  it("aborts a previous range response body without clearing the replacement's loading state", async () => {
    const logError = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      initOnWatchPage();
      const { onRangePreset } = mockConfigurePanelCallbacks.mock.calls.at(-1)[0];
      const response = await fetch();
      fetch.mockClear();
      const readBody = jest.fn();
      let completeReplacement;
      fetch
        .mockImplementationOnce(async (_url, { signal }) => {
          readBody.mockImplementation(
            () => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))),
          );
          return { ok: true, json: readBody };
        })
        .mockImplementationOnce(() => new Promise((resolve) => (completeReplacement = resolve)));

      requestAnalytics();
      await flushPromises();
      expect(readBody).toHaveBeenCalledTimes(1);
      const firstSignal = fetch.mock.calls[0][1].signal;
      onRangePreset(30);
      await flushPromises();

      expect(firstSignal.aborted).toBe(true);
      expect(fetch.mock.calls[1][1].signal.aborted).toBe(false);
      expect(mockSetLoadingState).toHaveBeenLastCalledWith(true);
      expect(mockRenderSummary).not.toHaveBeenCalled();
      expect(logError).not.toHaveBeenCalled();

      completeReplacement(response);
      await flushPromises();
      expect(mockSetLoadingState).toHaveBeenLastCalledWith(false);
      expect(mockRenderSummary).toHaveBeenCalledTimes(1);
    } finally {
      logError.mockRestore();
    }
  });

  it.each(["success", "still busy"])(
    "retries only the latest rapid preset once when recovery is %s",
    async (result) => {
      jest.useFakeTimers();
      try {
        initOnWatchPage();
        const { onRangePreset } = mockConfigurePanelCallbacks.mock.calls.at(-1)[0];
        const response = await fetch();
        fetch.mockClear();
        mockSafeJson.mockResolvedValue({ error: "analytics_busy" });
        fetch
          .mockReturnValueOnce(new Promise(() => {}))
          .mockReturnValueOnce(new Promise(() => {}))
          .mockResolvedValueOnce(rateLimitResponse())
          .mockResolvedValueOnce(result === "success" ? response : rateLimitResponse());

        requestAnalytics();
        onRangePreset(90);
        onRangePreset(30);
        await jest.advanceTimersByTimeAsync(999);

        expect(fetch).toHaveBeenCalledTimes(3);
        expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
        expect(fetch.mock.calls[1][1].signal.aborted).toBe(true);
        expect(mockSetLoadingState).toHaveBeenLastCalledWith(true);
        expect(mockRenderSummary).not.toHaveBeenCalled();

        await jest.advanceTimersByTimeAsync(1);
        expect(fetch).toHaveBeenCalledTimes(4);
        const latestUrl = fetch.mock.calls[2][0];
        expect(new URL(latestUrl).searchParams.get("rangeDays")).toBe("30");
        expect(fetch.mock.calls[3][0]).toBe(latestUrl);
        await jest.advanceTimersByTimeAsync(1000);
        expect(fetch).toHaveBeenCalledTimes(4);
        expect(jest.getTimerCount()).toBe(0);
        expect(mockSetLoadingState).toHaveBeenLastCalledWith(false);
        expect(mockRenderSummary).toHaveBeenCalledTimes(result === "success" ? 1 : 0);
        if (result === "still busy") {
          expect(mockSetFooterMessage).toHaveBeenLastCalledWith(getMessage("premiumAnalytics_errorGeneric"));
        }
      } finally {
        jest.useRealTimers();
      }
    },
  );

  it.each([
    ["1", 1000, 0],
    ["1", 1500, 0.5],
    ["10", 10999, 0.9999],
    ["Thu, 01 Jan 2099 00:00:00 GMT", 3000, 0],
    ["1.5", 3500, 0.5],
    [null, 3000, 0],
    ["", 3000, 0],
    ["-1", 3000, 0],
    ["0x1", 3000, 0],
    ["1e0", 3000, 0],
    ["invalid", 3000, 0],
  ])("retries the initial busy request with Retry-After %j at %i ms", async (retryAfter, delay, randomValue) => {
    jest.useFakeTimers();
    try {
      random.mockReturnValue(randomValue);
      mockSafeJson.mockResolvedValue({ error: "analytics_busy" });
      fetch.mockResolvedValueOnce(rateLimitResponse(retryAfter));
      requestAnalytics();
      await jest.advanceTimersByTimeAsync(delay - 1);

      expect(fetch).toHaveBeenCalledTimes(1);
      expect(mockLogFetchRequest).toHaveBeenCalledTimes(1);
      expect(mockSetFooterMessage).toHaveBeenLastCalledWith(getMessage("premiumAnalytics_loading"));
      expect(mockSetLoadingState).toHaveBeenLastCalledWith(true);
      await jest.advanceTimersByTimeAsync(1);

      expect(fetch).toHaveBeenCalledTimes(2);
      expect(fetch.mock.calls[1][0]).toBe(fetch.mock.calls[0][0]);
      expect(mockLogFetchRequest).toHaveBeenCalledTimes(2);
      const [first, retry] = mockLogFetchRequest.mock.calls;
      expect(retry[0]).toBe(first[0]);
      expect(retry[1].toString()).toBe(first[1].toString());
      expect(mockRenderSummary).toHaveBeenCalledTimes(1);
      expect(mockSetLoadingState).toHaveBeenLastCalledWith(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it.each(["11", "60", "120"])(
    "shows the error immediately without scheduling a retry for Retry-After %j",
    async (retryAfter) => {
      jest.useFakeTimers();
      try {
        mockSafeJson.mockResolvedValue({ error: "analytics_busy" });
        fetch.mockResolvedValueOnce(rateLimitResponse(retryAfter));
        requestAnalytics();
        await jest.advanceTimersByTimeAsync(0);

        expect(fetch).toHaveBeenCalledTimes(1);
        expect(mockLogFetchRequest).toHaveBeenCalledTimes(1);
        expect(jest.getTimerCount()).toBe(0);
        expect(mockSetFooterMessage).toHaveBeenLastCalledWith(getMessage("premiumAnalytics_errorGeneric"));
        expect(mockSetLoadingState).toHaveBeenLastCalledWith(false);
      } finally {
        jest.useRealTimers();
      }
    },
  );

  it("schedules a zero-second retry asynchronously", async () => {
    jest.useFakeTimers();
    try {
      mockSafeJson.mockResolvedValue({ error: "analytics_busy" });
      fetch.mockResolvedValueOnce(rateLimitResponse("0"));
      requestAnalytics();
      await Promise.resolve();
      await Promise.resolve();

      expect(fetch).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(1);
      expect(mockSetLoadingState).toHaveBeenLastCalledWith(true);
      await jest.advanceTimersByTimeAsync(0);

      expect(fetch).toHaveBeenCalledTimes(2);
      expect(fetch.mock.calls[1][0]).toBe(fetch.mock.calls[0][0]);
      expect(mockRenderSummary).toHaveBeenCalledTimes(1);
      expect(mockSetLoadingState).toHaveBeenLastCalledWith(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it.each([
    [429, "rate_limited"],
    [503, "analytics_timeout"],
    [503, "analytics_budget_exceeded"],
  ])("keeps the regular error for HTTP %i with error %s", async (status, error) => {
    jest.useFakeTimers();
    try {
      mockSafeJson.mockImplementation(jest.requireActual("./utils").safeJson);
      fetch.mockResolvedValueOnce(errorResponse(status, error, new Headers({ "Retry-After": "1" })));
      requestAnalytics();
      await jest.advanceTimersByTimeAsync(1000);

      expect(fetch).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(0);
      expect(mockSetFooterMessage).toHaveBeenLastCalledWith(getMessage("premiumAnalytics_errorGeneric"));
      expect(mockSetLoadingState).toHaveBeenLastCalledWith(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it("repeats a failed request when the active range is clicked, but not a running or finished one", async () => {
    trackLoadingState();
    mockSafeJson.mockResolvedValue({ error: "analytics_failure" });
    const success = await fetch();
    fetch.mockClear();
    fetch.mockResolvedValueOnce(errorResponse(500, "analytics_failure")).mockResolvedValueOnce(success);
    initOnWatchPage();
    const { onRangePreset } = mockConfigurePanelCallbacks.mock.calls.at(-1)[0];
    onRangePreset(30);
    onRangePreset(30);
    expect(fetch).toHaveBeenCalledTimes(1);
    await flushPromises();
    expect(mockSetFooterMessage).toHaveBeenLastCalledWith(getMessage("premiumAnalytics_errorBackend"));

    onRangePreset(30);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(requestedParams().rangeDays).toBe("30");
    await flushPromises();
    expect(mockRenderSummary).toHaveBeenCalledTimes(1);

    onRangePreset(30);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each([
    [401, "invalid_session", "signInEnded_message"],
    [409, "session_upgrade_required", "signInEnded_message"],
    [null, null, "premiumAnalytics_errorNetwork"],
  ])("handles a failed retry with status %j through the usual error path", async (status, error, message) => {
    jest.useFakeTimers();
    const logError = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      mockSafeJson.mockImplementation(jest.requireActual("./utils").safeJson);
      fetch.mockResolvedValueOnce(rateLimitResponse());
      if (status === null) {
        fetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));
      } else {
        fetch.mockResolvedValueOnce(errorResponse(status, error));
      }

      requestAnalytics();
      await jest.advanceTimersByTimeAsync(999);
      expect(fetch).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(1);

      expect(fetch).toHaveBeenCalledTimes(2);
      expect(fetch.mock.calls[1][0]).toBe(fetch.mock.calls[0][0]);
      expect(jest.getTimerCount()).toBe(0);
      expect(mockRenderSummary).not.toHaveBeenCalled();
      expect(mockSetFooterMessage).toHaveBeenLastCalledWith(getMessage(message));
      expect(mockSetLoadingState).toHaveBeenLastCalledWith(false);
      expect(logError).toHaveBeenCalledTimes(Number(status === null));
    } finally {
      logError.mockRestore();
      jest.useRealTimers();
    }
  });

  it.each([
    [401, "session_expired"],
    [401, "invalid_session"],
    [409, "session_upgrade_required"],
  ])("reports a session rejected with %i %s once and never sends it again", async (status, error) => {
    mockSafeJson.mockResolvedValue({ error });
    fetch.mockResolvedValue(errorResponse(status, error));
    const token = analyticsState.sessionToken;
    const sendMessage = jest.fn();
    const originalChrome = global.chrome;
    global.chrome = { ...originalChrome, runtime: { ...originalChrome?.runtime, sendMessage } };
    try {
      requestAnalytics();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(sendMessage.mock.calls.map(([request]) => request)).toEqual([
        { message: "patreon_session_rejected", sessionToken: token },
      ]);
      analyticsState.currentVideoId = "othervideo1";
      requestAnalytics();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(mockSetFooterMessage).toHaveBeenLastCalledWith(getMessage("signInEnded_message"));
    } finally {
      global.chrome = originalChrome;
    }
  });

  it.each(["abort rejection", "late body"])("ignores a retry's %s after navigating to a new video", async (result) => {
    jest.useFakeTimers();
    const logError = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      initOnWatchPage();
      const response = await fetch.getMockImplementation()();
      let completeRetry;
      let completeReplacement;
      const readRetryBody = jest.fn();
      mockSafeJson.mockImplementation(jest.requireActual("./utils").safeJson);
      fetch
        .mockResolvedValueOnce(rateLimitResponse())
        .mockImplementationOnce(async (_url, { signal }) => {
          readRetryBody.mockImplementation(
            () =>
              new Promise((resolve, reject) => {
                if (result === "abort rejection") {
                  signal.addEventListener("abort", () => reject(signal.reason));
                }
                completeRetry = resolve;
              }),
          );
          return { ok: true, json: readRetryBody };
        })
        .mockImplementationOnce(() => new Promise((resolve) => (completeReplacement = resolve)));

      requestAnalytics();
      await jest.advanceTimersByTimeAsync(1000);
      expect(readRetryBody).toHaveBeenCalledTimes(1);
      const retrySignal = fetch.mock.calls[1][1].signal;
      expect(retrySignal.aborted).toBe(false);

      mockGetVideoId.mockReturnValue(WATCH_VIDEO_ID);
      document.dispatchEvent(new Event("yt-navigate-finish"));
      expect(fetch).toHaveBeenCalledTimes(3);
      expect(retrySignal.aborted).toBe(true);
      if (result === "late body") completeRetry(await response.json());
      await jest.advanceTimersByTimeAsync(0);

      expect(logError).not.toHaveBeenCalled();
      expect(mockRenderSummary).not.toHaveBeenCalled();
      expect(mockSetFooterMessage).toHaveBeenLastCalledWith(getMessage("premiumAnalytics_loading"));
      expect(mockSetLoadingState).toHaveBeenLastCalledWith(true);

      completeReplacement(response);
      await jest.advanceTimersByTimeAsync(0);
      expect(mockRenderSummary).toHaveBeenCalledTimes(1);
      expect(mockSetLoadingState).toHaveBeenLastCalledWith(false);
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      logError.mockRestore();
      jest.useRealTimers();
    }
  });

  it.each(["preset", "video change", "account change", "teardown"])(
    "cancels a pending busy retry after %s",
    async (invalidation) => {
      jest.useFakeTimers();
      try {
        initOnWatchPage();
        const { onRangePreset } = mockConfigurePanelCallbacks.mock.calls.at(-1)[0];
        mockSafeJson.mockResolvedValue({ error: "analytics_busy" });
        fetch.mockResolvedValueOnce(rateLimitResponse());
        requestAnalytics();
        await jest.advanceTimersByTimeAsync(100);
        expect(jest.getTimerCount()).toBe(1);

        if (invalidation !== "teardown") fetch.mockResolvedValueOnce(rateLimitResponse());
        if (invalidation === "preset") {
          onRangePreset(30);
        } else if (invalidation === "video change") {
          mockGetVideoId.mockReturnValue(WATCH_VIDEO_ID);
          document.dispatchEvent(new Event("yt-navigate-finish"));
        } else if (invalidation === "account change") {
          updatePremiumSession({ token: "new-account-token", active: true, membershipTier: "premium" });
        } else {
          teardownPremiumAnalytics();
        }
        const attempts = invalidation === "teardown" ? 1 : 2;
        expect(fetch).toHaveBeenCalledTimes(attempts);
        await jest.advanceTimersByTimeAsync(900);
        expect(fetch).toHaveBeenCalledTimes(attempts);
        await jest.advanceTimersByTimeAsync(100);
        const retries = invalidation !== "teardown";
        expect(fetch).toHaveBeenCalledTimes(attempts + Number(retries));
        if (retries) {
          expect(fetch.mock.calls[2][0]).toBe(fetch.mock.calls[1][0]);
          const url = new URL(fetch.mock.calls[2][0]);
          if (invalidation === "preset") expect(url.searchParams.get("rangeDays")).toBe("30");
          if (invalidation === "video change") expect(url.pathname).toContain(WATCH_VIDEO_ID);
          if (invalidation === "account change") {
            expect(fetch.mock.calls[2][1].headers.Authorization).toBe("Bearer new-account-token");
          }
        }
        expect(jest.getTimerCount()).toBe(0);
      } finally {
        jest.useRealTimers();
      }
    },
  );

  it("shows the localized loading message while analytics load", async () => {
    const loadingMessage = jaMessages.premiumAnalytics_loading.message;
    global.chrome.i18n.getMessage = (key, substitutions) =>
      key === "premiumAnalytics_loading" ? loadingMessage : getMessage(key, substitutions);

    requestAnalytics();
    await flushPromises();

    expect(mockSetFooterMessage).toHaveBeenCalledWith(loadingMessage);
  });

  it("does not use a cached analytics token after authentication consent is removed", async () => {
    mockUsesFirefoxDataCollectionConsent.mockReturnValueOnce(true);
    mockHasAuthenticationDataPermission.mockResolvedValueOnce(false);

    await requestAnalytics();

    expect(fetch).not.toHaveBeenCalled();
    expect(analyticsState.sessionToken).toBeNull();
    expect(analyticsState.sessionActive).toBe(false);
  });

  it("does not send or log a retry after Firefox revokes authentication consent", async () => {
    jest.useFakeTimers();
    const logError = jest.spyOn(console, "error").mockImplementation(() => {});
    const originalResponse = global.Response;
    try {
      const actualConsent = jest.requireActual("../data-collection-permissions");
      let accountGranted = true;
      const sendMessage = jest.fn(async ({ message, feature }) => {
        if (message !== "ryd_has_feature_consent") return undefined;
        return { granted: feature === "counts" || (feature === "account" && accountGranted) };
      });
      chrome.runtime = {
        getManifest: () => require("../../manifest-firefox.json"),
        onMessage: { addListener: jest.fn(), removeListener: jest.fn() },
        sendMessage,
      };
      mockUsesFirefoxDataCollectionConsent.mockImplementation(actualConsent.usesFirefoxDataCollectionConsent);
      mockHasAuthenticationDataPermission.mockImplementation(actualConsent.hasAuthenticationDataPermission);
      mockSafeJson.mockImplementation(jest.requireActual("./utils").safeJson);

      // jsdom lacks Response. Keep the request and permission checks in the real consent wrappers.
      global.Response = jest.fn((body, { headers, status }) =>
        errorResponse(status, JSON.parse(Buffer.from(body).toString("utf8")).error, headers),
      );
      fetch.mockResolvedValueOnce({
        ...rateLimitResponse(),
        arrayBuffer: async () => Uint8Array.from(Buffer.from('{"error":"analytics_busy"}')).buffer,
      });

      await requestAnalytics();
      await jest.advanceTimersByTimeAsync(999);
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(mockLogFetchRequest).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(1);
      sendMessage.mockClear();
      accountGranted = false;

      await jest.advanceTimersByTimeAsync(1);
      expect(sendMessage).toHaveBeenCalledWith({ message: "ryd_has_feature_consent", feature: "account" });
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(mockLogFetchRequest).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(0);
      expect(logError).not.toHaveBeenCalled();
      expect(mockRenderSummary).not.toHaveBeenCalled();
      expect(mockSetFooterMessage).toHaveBeenLastCalledWith("");
      expect(mockSetLoadingState).toHaveBeenLastCalledWith(false);
    } finally {
      if (originalResponse) global.Response = originalResponse;
      else delete global.Response;
      logError.mockRestore();
      jest.useRealTimers();
    }
  });

  it.each([[], undefined])("does not send a bearer token without an explicit Firefox grant: %j", async (granted) => {
    const actualConsent = jest.requireActual("../data-collection-permissions");
    chrome.runtime = { getManifest: () => require("../../manifest-firefox.json") };
    chrome.permissions = {
      contains: jest.fn().mockResolvedValue(true),
      getAll: jest.fn().mockResolvedValue({ permissions: ["identity"], data_collection: granted }),
    };
    mockUsesFirefoxDataCollectionConsent.mockImplementationOnce(actualConsent.usesFirefoxDataCollectionConsent);
    mockHasAuthenticationDataPermission.mockImplementationOnce(actualConsent.hasAuthenticationDataPermission);

    await requestAnalytics();

    expect(fetch).not.toHaveBeenCalled();
    expect(analyticsState.sessionToken).toBeNull();
    expect(analyticsState.sessionActive).toBe(false);
  });

  it.each(["sign-out", "downgrade", "leaving the watch page"])(
    "aborts and ignores an analytics response after %s",
    async (invalidation) => {
      initOnWatchPage();
      let completeRequest;
      const response = await fetch();
      fetch.mockClear();
      fetch.mockReturnValueOnce(new Promise((resolve) => (completeRequest = resolve)));
      requestAnalytics();
      const signal = fetch.mock.calls[0][1].signal;
      if (invalidation === "sign-out") {
        updatePremiumSession({ token: null, active: false });
      } else if (invalidation === "downgrade") {
        updatePremiumSession({ token: "token", active: true, membershipTier: "supporter" });
      } else {
        mockGetVideoId.mockReturnValue(null);
        document.dispatchEvent(new Event("yt-navigate-finish"));
      }
      expect(signal.aborted).toBe(true);
      completeRequest(response);
      await flushPromises();
      expect(mockRenderActivityChart).not.toHaveBeenCalled();
      expect(mockRenderSummary).not.toHaveBeenCalled();
    },
  );

  it.each([true, false])("ignores a superseded Firefox consent result of %s", async (granted) => {
    mockUsesFirefoxDataCollectionConsent.mockReturnValue(true);
    initOnWatchPage();
    let completePermissionCheck;
    mockHasAuthenticationDataPermission.mockReturnValueOnce(
      new Promise((resolve) => (completePermissionCheck = resolve)),
    );
    const pendingRequest = requestAnalytics({ selection: { from: Date.UTC(2025, 0, 2), to: Date.UTC(2025, 0, 5) } });

    const { onRangePreset } = mockConfigurePanelCallbacks.mock.calls.at(-1)[0];
    onRangePreset(30);
    await flushPromises();
    completePermissionCheck(granted);
    await pendingRequest;

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get("rangeDays")).toBe("30");
    expect(analyticsState.sessionToken).toBe("token");
    expect(analyticsState.sessionActive).toBe(true);
  });

  it("does not render a previous account response after a new account requests the same range", async () => {
    let completeOldRequest;
    const response = await fetch();
    fetch.mockClear();
    fetch.mockReturnValueOnce(new Promise((resolve) => (completeOldRequest = resolve)));
    requestAnalytics();
    const signal = fetch.mock.calls[0][1].signal;
    updatePremiumSession({ token: "new-account-token", active: true, membershipTier: "premium" });
    expect(signal.aborted).toBe(true);
    await flushPromises();
    const renderCount = mockRenderSummary.mock.calls.length;
    completeOldRequest(response);
    await flushPromises();
    expect(mockRenderSummary).toHaveBeenCalledTimes(renderCount);
  });

  it("renders a current response when the sidebar returns during a delayed render", async () => {
    jest.useFakeTimers();
    try {
      mockEnsurePanel.mockReturnValue(null);
      requestAnalytics();
      await jest.advanceTimersByTimeAsync(0);
      expect(mockRenderSummary).not.toHaveBeenCalled();
      expect(jest.getTimerCount()).toBe(1);

      mockEnsurePanel.mockReturnValue({ querySelector: jest.fn() });
      await jest.advanceTimersByTimeAsync(200);
      expect(mockRenderActivityChart).toHaveBeenCalledTimes(1);
      expect(mockRenderSummary).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it.each(["teardown", "same video", "changed range"])(
    "ignores a delayed render after %s invalidates its request",
    async (invalidation) => {
      jest.useFakeTimers();
      try {
        mockEnsurePanel.mockReturnValue(null);
        requestAnalytics();
        await jest.advanceTimersByTimeAsync(0);
        expect(mockRenderSummary).not.toHaveBeenCalled();
        expect(jest.getTimerCount()).toBe(1);

        if (invalidation === "changed range") {
          analyticsState.currentRange = 30;
        } else {
          teardownPremiumAnalytics();
          analyticsState.currentVideoId = "video1234567";
        }
        if (invalidation !== "teardown") requestAnalytics();
        await jest.advanceTimersByTimeAsync(0);
        mockEnsurePanel.mockReturnValue({ querySelector: jest.fn() });
        mockEnsurePanel.mockClear();
        await jest.advanceTimersByTimeAsync(200);

        const currentRenders = invalidation === "teardown" ? 0 : 1;
        expect(mockEnsurePanel).toHaveBeenCalledTimes(currentRenders);
        expect(mockRenderActivityChart).toHaveBeenCalledTimes(currentRenders);
        expect(mockRenderSummary).toHaveBeenCalledTimes(currentRenders);
        expect(jest.getTimerCount()).toBe(0);
      } finally {
        jest.useRealTimers();
      }
    },
  );

  it("handles error responses gracefully", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: false,
        status: 403,
      }),
    );

    requestAnalytics();
    await flushPromises();

    expect(mockSetFooterMessage).toHaveBeenCalledWith(getMessage("premiumAnalytics_errorInactive"));
    expect(mockSetLoadingState).toHaveBeenCalledWith(true);
    expect(mockSetLoadingState).toHaveBeenCalledWith(false);
  });

  it("tears down listeners and disposes charts", () => {
    initPremiumAnalytics();
    teardownPremiumAnalytics();

    expect(mockDisposeActivityChart).toHaveBeenCalled();
    expect(mockDisposeMapChart).toHaveBeenCalled();
    expect(analyticsState.initialized).toBe(false);
  });

  it("finishes page cleanup when the invalidated extension event API throws", () => {
    mockGetVideoId.mockReturnValue(WATCH_VIDEO_ID);
    chrome.runtime.id = "extension-id";
    chrome.storage = {
      sync: { get: jest.fn((_keys, callback) => callback({})) },
      onChanged: { addListener: jest.fn(), removeListener: jest.fn() },
    };
    initPremiumAnalytics();
    const panel = document.createElement("section");
    panel.className = "ryd-premium-analytics";
    document.body.appendChild(panel);
    analyticsState.panelElement = panel;
    delete chrome.runtime.id;
    chrome.storage.onChanged.removeListener.mockImplementation(() => {
      throw new Error("Extension context invalidated.");
    });

    expect(() => teardownPremiumAnalytics()).not.toThrow();
    expect(panel.isConnected).toBe(false);
    expect(analyticsState.panelElement).toBeNull();
    expect(analyticsState.initialized).toBe(false);
    expect(panelMocks.cancelPanelRetry).toHaveBeenCalled();
    expect(mockDisposeActivityChart).toHaveBeenCalled();
    expect(mockDisposeMapChart).toHaveBeenCalled();

    mockEnsurePanel.mockClear();
    mockResizeActivityChart.mockClear();
    mockResizeMapChart.mockClear();
    document.dispatchEvent(new Event("yt-navigate-finish"));
    window.dispatchEvent(new Event("resize"));
    expect(mockEnsurePanel).not.toHaveBeenCalled();
    expect(mockResizeActivityChart).not.toHaveBeenCalled();
    expect(mockResizeMapChart).not.toHaveBeenCalled();
    expect(() => teardownPremiumAnalytics()).not.toThrow();
    expect(chrome.storage.onChanged.removeListener).toHaveBeenCalledTimes(1);
  });

  it("updates session state and triggers refresh", async () => {
    const initialFetchCalls = global.fetch.mock.calls.length;

    updatePremiumSession({ token: "new", active: true, membershipTier: "premium" });
    await flushPromises();

    expect(analyticsState.sessionToken).toBe("new");
    expect(global.fetch.mock.calls.length).toBeGreaterThan(initialFetchCalls);
    expect(mockSetLoadingState).toHaveBeenCalledWith(true);
    expect(mockSetTeaserSuppressed).toHaveBeenCalledWith(true, TEASER_SUPPRESSION_REASON_PREMIUM);

    updatePremiumSession({ token: null, active: false });
    expect(mockDisposeActivityChart).toHaveBeenCalled();
    expect(mockSetLoadingState).toHaveBeenCalledWith(false);
    expect(mockSetTeaserSuppressed).toHaveBeenCalledWith(false, TEASER_SUPPRESSION_REASON_PREMIUM);
  });

  it("avoids duplicate fetch when session details unchanged", async () => {
    const initialFetchCalls = global.fetch.mock.calls.length;

    updatePremiumSession({ token: analyticsState.sessionToken, active: true, membershipTier: "premium" });
    await flushPromises();

    expect(global.fetch.mock.calls.length).toBe(initialFetchCalls);
  });

  it.each(["supporter", "commenter"])("adds nothing to the watch page for active %s members", (membershipTier) => {
    document.body.innerHTML = '<div id="secondary"><div id="secondary-inner"></div></div>';
    const initialFetchCalls = global.fetch.mock.calls.length;

    try {
      updatePremiumSession({ token: "token", active: true, membershipTier });
      document.dispatchEvent(new Event("yt-navigate-finish"));

      expect(document.querySelector("#secondary-inner").childElementCount).toBe(0);
      expect(mockEnsurePanel).not.toHaveBeenCalled();
      expect(mockSetTeaserSuppressed).toHaveBeenCalledWith(true, TEASER_SUPPRESSION_REASON_PREMIUM);
      expect(global.fetch.mock.calls.length).toBe(initialFetchCalls);
    } finally {
      document.body.innerHTML = "";
    }
  });

  it("keeps the Premium panel away after a member drops below Premium", () => {
    mockGetVideoId.mockReturnValue(WATCH_VIDEO_ID);
    initPremiumAnalytics();
    updatePremiumSession({ token: "token", active: true, membershipTier: "premium" });
    mockEnsurePanel.mockClear();

    updatePremiumSession({ token: "token", active: true, membershipTier: "supporter" });
    document.dispatchEvent(new Event("yt-navigate-finish"));

    expect(mockEnsurePanel).not.toHaveBeenCalled();
    expect(panelMocks.cancelPanelRetry).toHaveBeenCalled();
    expect(analyticsState.initialized).toBe(false);
  });

  it("loads analytics when a member upgrades to Premium on the same video", async () => {
    mockGetVideoId.mockReturnValue(WATCH_VIDEO_ID);
    initPremiumAnalytics();
    updatePremiumSession({ token: "token", active: true, membershipTier: "supporter" });
    await flushPromises();
    const initialFetchCalls = global.fetch.mock.calls.length;

    updatePremiumSession({ token: "token", active: true, membershipTier: "premium" });
    initPremiumAnalytics();
    await flushPromises();

    expect(global.fetch.mock.calls.length).toBeGreaterThan(initialFetchCalls);
  });

  it("sends the selected range in days without explicit timestamps", async () => {
    analyticsState.currentRange = 30;

    requestAnalytics();

    await flushPromises();

    expect(mockLogFetchRequest).toHaveBeenCalled();
    const [, params] = mockLogFetchRequest.mock.calls.at(-1);
    expect(params.get("rangeDays")).toBe("30");
    expect(params.get("rangeAnchor")).toBe("first");
    expect(params.has("selectedRangeStartUtc")).toBe(false);
    expect(params.has("selectedRangeEndUtc")).toBe(false);
  });

  it("supports all-time range by passing zero days", async () => {
    analyticsState.currentRange = 0;

    requestAnalytics();

    await flushPromises();

    const [, params] = mockLogFetchRequest.mock.calls.at(-1);
    expect(params.get("rangeDays")).toBe("0");
    expect(params.get("rangeAnchor")).toBe("first");
  });

  it("includes the selected range anchor when requesting presets", async () => {
    analyticsState.currentRange = 90;
    analyticsState.rangeAnchor = "last";

    requestAnalytics();

    await flushPromises();

    const [, params] = mockLogFetchRequest.mock.calls.at(-1);
    expect(params.get("rangeDays")).toBe("90");
    expect(params.get("rangeAnchor")).toBe("last");
  });

  it("keeps the all-time preset anchored to the full history", async () => {
    analyticsState.currentRange = 0;
    analyticsState.rangeAnchor = "first";
    mockLogFetchRequest.mockClear();

    const longRangeResponse = {
      timeSeries: {
        points: [],
        totalRangeStartUtc: "2024-01-01T00:00:00Z",
        totalRangeEndUtc: "2024-12-31T00:00:00Z",
        selectedRangeStartUtc: "2024-01-01T00:00:00Z",
        selectedRangeEndUtc: "2024-12-31T00:00:00Z",
      },
      geo: { topLikes: [], topDislikes: [], countries: [], subdivisions: [] },
      summary: {
        totalLikes: 0,
        totalDislikes: 0,
        uniqueIps: 0,
        countriesRepresented: 0,
        peakLikes: { timestampUtc: "2024-01-01T00:00:00Z", count: 0 },
        peakDislikes: { timestampUtc: "2024-01-01T00:00:00Z", count: 0 },
      },
    };

    global.fetch.mockImplementationOnce(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(longRangeResponse),
      }),
    );

    requestAnalytics();
    await flushPromises();

    expect(analyticsState.currentRange).toBe(0);

    mockLogFetchRequest.mockClear();
    analyticsState.rangeAnchor = "last";

    requestAnalytics();
    await flushPromises();

    expect(analyticsState.currentRange).toBe(0);
    expect(mockLogFetchRequest).toHaveBeenCalled();
    const [, params] = mockLogFetchRequest.mock.calls.at(-1);
    expect(params.get("rangeDays")).toBe("0");
    expect(params.get("rangeAnchor")).toBe("last");
  });

  it("reuses existing session data when refreshing analytics", async () => {
    requestAnalytics();
    await flushPromises();
    const firstUrl = fetch.mock.calls[0][0];

    requestAnalytics();
    await flushPromises();

    const secondUrl = fetch.mock.calls[fetch.mock.calls.length - 1][0];
    expect(firstUrl).toBe(secondUrl);
  });

  it("restores a preset when a custom selection rounds to the same number of days", async () => {
    initPremiumAnalytics();
    const callbacks = mockConfigurePanelCallbacks.mock.calls.at(-1)[0];
    analyticsState.currentVideoId = "abcdefghijk";
    analyticsState.currentRange = 30;
    analyticsState.usingCustomRange = true;
    analyticsState.customSelection = { from: 10, to: 20 };
    analyticsState.selectionRange = { from: 10, to: 20 };
    fetch.mockClear();

    callbacks.onRangePreset(30);

    expect(analyticsState.usingCustomRange).toBe(false);
    expect(analyticsState.customSelection).toBeNull();
    expect(analyticsState.selectionRange).toEqual({ from: null, to: null });
    await flushPromises();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(new URL(fetch.mock.calls[0][0]).searchParams.has("selectedRangeStartUtc")).toBe(false);
  });

  it("defers chart zoom resets until preset data arrives", () => {
    initPremiumAnalytics();
    const callbacks = mockConfigurePanelCallbacks.mock.calls.at(-1)?.[0];
    expect(typeof callbacks?.onRangePreset).toBe("function");

    mockResetChartZoom.mockClear();
    analyticsState.currentRange = 30;

    callbacks.onRangePreset(7);

    expect(mockResetChartZoom).not.toHaveBeenCalled();
  });

  it("toggles chart expansion via callback", () => {
    initPremiumAnalytics();
    const callbacks = mockConfigurePanelCallbacks.mock.calls.at(-1)?.[0];
    const expand = callbacks.onChartExpand;

    analyticsState.latestCountries = [{ countryCode: "US", likes: 10, dislikes: 4 }];

    mockApplyChartExpansionState.mockClear();
    mockResizeActivityChart.mockClear();
    mockResizeMapChart.mockClear();
    mockRenderMap.mockClear();

    expand("activity");
    expect(analyticsState.expandedChart).toBe("activity");
    expect(mockApplyChartExpansionState).toHaveBeenCalled();
    expect(mockResizeActivityChart).toHaveBeenCalledTimes(1);
    expect(mockResizeMapChart).not.toHaveBeenCalled();
    expect(mockRenderMap).not.toHaveBeenCalled();

    mockApplyChartExpansionState.mockClear();
    expand("map");
    expect(analyticsState.expandedChart).toBe("map");
    expect(mockResizeMapChart).toHaveBeenCalledTimes(1);
    expect(mockResizeActivityChart).toHaveBeenCalledTimes(2);
    expect(mockRenderMap).toHaveBeenCalledTimes(1);

    mockRenderMap.mockClear();
    expand("map");
    expect(analyticsState.expandedChart).toBeNull();
    expect(mockRenderMap).toHaveBeenCalledTimes(1);

    mockRenderMap.mockClear();
    expand("lists");
    expect(analyticsState.expandedChart).toBe("lists");
    expect(mockRenderMap).not.toHaveBeenCalled();
  });

  it("re-renders map when switching modes", () => {
    initPremiumAnalytics();
    const callbacks = mockConfigurePanelCallbacks.mock.calls.at(-1)?.[0];
    const expand = callbacks.onChartExpand;
    const changeMode = callbacks.onModeChange;

    analyticsState.latestCountries = [{ countryCode: "US", likes: 10, dislikes: 4 }];
    analyticsState.currentMode = "ratio";

    expand("map");
    mockRenderMap.mockClear();

    ["likes", "dislikes", "ratio"].forEach((mode) => {
      expect(() => changeMode(mode)).not.toThrow();
      expect(analyticsState.currentMode).toBe(mode);
      expect(mockRenderMap).toHaveBeenCalledTimes(1);
      mockRenderMap.mockClear();
    });
  });

  it("aborts obsolete analytics immediately and debounces successive chart selections", async () => {
    jest.useFakeTimers();
    try {
      initOnWatchPage();
      const onSelection = mockRegisterZoomSelectionListener.mock.calls.at(-1)[0];
      mockSafeJson.mockResolvedValue({ error: "analytics_busy" });
      fetch.mockReturnValueOnce(new Promise(() => {})).mockResolvedValueOnce(rateLimitResponse());
      requestAnalytics();
      const signal = fetch.mock.calls[0][1].signal;

      const from = Date.UTC(2025, 0, 2);
      const to = Date.UTC(2025, 0, 5);
      onSelection({ from, to: Date.UTC(2025, 0, 4) });
      expect(signal.aborted).toBe(true);
      await jest.advanceTimersByTimeAsync(200);
      onSelection({ from, to });
      await jest.advanceTimersByTimeAsync(399);
      expect(fetch).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(1);

      expect(fetch).toHaveBeenCalledTimes(2);
      const { searchParams } = new URL(fetch.mock.calls[1][0]);
      expect(searchParams.get("selectedRangeStartUtc")).toBe(new Date(from).toISOString());
      expect(searchParams.get("selectedRangeEndUtc")).toBe(new Date(to).toISOString());
      await jest.advanceTimersByTimeAsync(1000);
      expect(fetch).toHaveBeenCalledTimes(3);
      expect(fetch.mock.calls[2][0]).toBe(fetch.mock.calls[1][0]);
    } finally {
      jest.useRealTimers();
    }
  });

  it.each(["preset", "video change", "teardown"])("drops a queued chart selection after %s", async (invalidation) => {
    jest.useFakeTimers();
    try {
      initOnWatchPage();
      const onSelection = mockRegisterZoomSelectionListener.mock.calls.at(-1)[0];
      onSelection({ from: Date.UTC(2025, 0, 2), to: Date.UTC(2025, 0, 5) });
      if (invalidation === "preset") {
        const { onRangePreset } = mockConfigurePanelCallbacks.mock.calls.at(-1)[0];
        onRangePreset(30);
      } else if (invalidation === "video change") {
        mockGetVideoId.mockReturnValue(WATCH_VIDEO_ID);
        document.dispatchEvent(new Event("yt-navigate-finish"));
      } else {
        teardownPremiumAnalytics();
      }
      await jest.advanceTimersByTimeAsync(400);

      if (invalidation === "teardown") {
        expect(fetch).not.toHaveBeenCalled();
      } else {
        expect(fetch).toHaveBeenCalledTimes(1);
        const url = new URL(fetch.mock.calls[0][0]);
        expect(url.searchParams.has("selectedRangeStartUtc")).toBe(false);
        if (invalidation === "video change") expect(url.pathname).toContain(WATCH_VIDEO_ID);
      }
    } finally {
      jest.useRealTimers();
    }
  });
});

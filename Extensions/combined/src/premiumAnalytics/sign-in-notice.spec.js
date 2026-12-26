/** @jest-environment jsdom */

jest.mock("../vote-data-request", () => ({ requestVoteData: jest.fn(() => new Promise(() => {})) }));
jest.mock("./map", () => ({
  renderMap: jest.fn(),
  resizeMapChart: jest.fn(),
  disposeMapChart: jest.fn(),
  refreshMapTheme: jest.fn(),
}));
jest.mock("./activity", () => ({
  resizeActivityChart: jest.fn(),
  disposeActivityChart: jest.fn(),
  registerZoomSelectionListener: jest.fn(),
  refreshActivityTheme: jest.fn(),
}));

import { initPremiumAnalytics, teardownPremiumAnalytics } from "./lifecycle";
import { hideSignInNotice, showSignInNotice } from "./sign-in-notice";
import english from "../../_locales/en/messages.json";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const notices = () => document.querySelectorAll(".ryd-analytics__sign-in");
const button = () => document.querySelector(".ryd-analytics__sign-in-button");
const secondary = '<div id="secondary"><div id="secondary-inner"></div></div>';
let settings;

function openVideo(videoId) {
  window.history.replaceState({}, "", `/watch?v=${videoId}`);
  document.dispatchEvent(new Event("yt-navigate-finish"));
}

beforeEach(() => {
  settings = {};
  global.fetch = jest.fn();
  global.chrome = {
    i18n: { getMessage: (key) => english[key]?.message ?? "" },
    runtime: { id: "extension-id", sendMessage: jest.fn() },
    storage: {
      sync: { get: (keys, callback) => callback(settings), set: jest.fn() },
      onChanged: { addListener: jest.fn(), removeListener: jest.fn() },
    },
  };
  document.body.innerHTML = secondary;
  window.history.replaceState({}, "", "/watch?v=abcdefghijk");
});

afterEach(() => {
  hideSignInNotice();
  teardownPremiumAnalytics();
  jest.useRealTimers();
  delete global.chrome;
  delete global.fetch;
});

test.each(["full", "raw", "hidden"])("offers one sign-in in the %s view without requesting analytics", (view) => {
  settings = { premiumAnalyticsView: view };
  initPremiumAnalytics();
  showSignInNotice();
  const panel = document.querySelector(".ryd-premium-analytics");
  expect(panel.dataset.view).toBe(view);
  expect(notices()).toHaveLength(1);
  expect(notices()[0].closest("[hidden]")).toBeNull();
  expect(notices()[0].closest("#ryd-analytics-details")).toBeNull();
  expect(notices()[0].textContent).toContain(english.signInEnded_message.message);
  expect(button().textContent).toBe(english.signInEnded_action.message);
  expect(fetch).not.toHaveBeenCalled();
});

test("stays when the video changes and returns when YouTube rebuilds the sidebar later", () => {
  jest.useFakeTimers();
  initPremiumAnalytics();
  showSignInNotice();
  openVideo("zyxwvutsrqp");
  expect(notices()).toHaveLength(1);

  document.body.innerHTML = "";
  openVideo("abcdefghijk");
  expect(notices()).toHaveLength(0);
  document.body.innerHTML = secondary;
  jest.advanceTimersByTime(1500);
  expect(notices()).toHaveLength(1);
});

test("starts the sign-in with one click and explains a failure next to the button", async () => {
  initPremiumAnalytics();
  showSignInNotice();
  let respond;
  chrome.runtime.sendMessage.mockImplementation((request, callback) => (respond = callback));
  button().click();
  expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({ message: "ryd_sign_in_again" }, expect.any(Function));
  expect(button().disabled).toBe(true);
  respond({ success: false, provider: "github", error: "github_authorization_denied" });
  await flush();
  expect(button().disabled).toBe(false);
  expect(notices()[0].querySelector("[role='status']").textContent).toBe(english.githubLoginDenied.message);

  button().click();
  respond({ success: false, provider: "patreon", error: "closed" });
  await flush();
  expect(notices()[0].querySelector("[role='status']").textContent).toBe(english.patreonLoginCompleteFailed.message);
});

test("leaves the panel intact when the sign-in is restored", () => {
  initPremiumAnalytics();
  showSignInNotice();
  hideSignInNotice();
  openVideo("zyxwvutsrqp");
  expect(notices()).toHaveLength(0);
  expect(document.querySelector(".ryd-premium-analytics").classList.contains("is-signed-out")).toBe(false);
});

/**
 * @jest-environment jsdom
 * @jest-environment-options {"url":"https://www.youtube.com/watch?v=AAAAAAAAAAA"}
 */

jest.mock("./patreon", () => ({ initPatreonFeatures: jest.fn() }));
jest.mock("./discussion", () => ({ initDiscussion: jest.fn() }));

import { runContentScript } from "./content-script-fixture";
import * as messages from "../_locales/en/messages.json";
import * as bar from "./bar";
import * as buttons from "./buttons";
import * as coreDataConsent from "./core-data-consent";
import * as dataConsentPrompt from "./data-consent-prompt";
import * as discussion from "./discussion";
import * as events from "./events";
import * as initializationCycle from "./initialization-cycle";
import * as patreon from "./patreon";
import * as privateBrowsing from "./private-browsing";
import * as state from "./state";
import * as utils from "./utils";
import * as voteDataRequest from "./vote-data-request";
import * as shortsControlReadiness from "../../common/shorts-control-readiness";

const dependencies = {
  "./src/bar": bar,
  "./src/buttons": buttons,
  "./src/core-data-consent": coreDataConsent,
  "./src/data-consent-prompt": dataConsentPrompt,
  "./src/discussion": discussion,
  "./src/events": events,
  "./src/initialization-cycle": initializationCycle,
  "./src/patreon": patreon,
  "./src/private-browsing": privateBrowsing,
  "./src/state": state,
  "./src/utils": utils,
  "./src/vote-data-request": voteDataRequest,
  "../common/shorts-control-readiness": shortsControlReadiness,
};
const archivedLine = "Real count from early 2022";
const innerTextDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "innerText");

const flush = () => jest.advanceTimersByTimeAsync(50);
const tooltipText = () => document.querySelector("#ryd-dislike-tooltip")?.textContent ?? "";
const dislikeText = () => document.querySelector("dislike-button-view-model").textContent;

beforeEach(() => {
  jest.useFakeTimers();
  Object.defineProperty(HTMLElement.prototype, "innerText", {
    configurable: true,
    get() {
      return this.textContent;
    },
    set(value) {
      this.textContent = value;
    },
  });
  const read = (_keys, callback) => {
    callback?.({});
    return Promise.resolve({});
  };
  const area = { get: read, set: () => Promise.resolve() };
  const changes = { addListener: () => undefined, removeListener: () => undefined };
  globalThis.chrome = {
    i18n: {
      getMessage: (key, values = []) =>
        (messages[key]?.message ?? "").replace(/\$(\d)/g, (_match, index) => values[index - 1]),
    },
    runtime: { getURL: (path) => path, onMessage: changes, sendMessage: () => undefined },
    storage: { local: area, sync: area, onChanged: changes },
  };
  jest
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockReturnValue({ x: 0, y: 0, top: 0, left: 0, bottom: 40, right: 100, width: 100, height: 40 });
  const append = document.head.appendChild.bind(document.head);
  jest.spyOn(document.head, "appendChild").mockImplementation((element) => {
    append(element);
    element.onload?.();
    return element;
  });
  document.body.innerHTML = `
    <ytd-watch-flexy video-id="AAAAAAAAAAA"><ytd-watch-metadata><div id="actions-inner">
      <div id="top-level-buttons-computed"><segmented-like-dislike-button-view-model><yt-smartimation>
        <like-button-view-model><button aria-pressed="false" aria-label="like this video along with 730 other people">
          <div class="ytSpecButtonShapeNextButtonTextContent">730</div></button></like-button-view-model>
        <dislike-button-view-model><button aria-pressed="false" aria-label="Dislike this video">
          <div class="ytSpecButtonShapeNextButtonTextContent"></div></button></dislike-button-view-model>
      </yt-smartimation></segmented-like-dislike-button-view-model></div>
    </div></ytd-watch-metadata></ytd-watch-flexy>`;
});

afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
  delete globalThis.chrome;
  delete globalThis.fetch;
  if (innerTextDescriptor) Object.defineProperty(HTMLElement.prototype, "innerText", innerTextDescriptor);
  else delete HTMLElement.prototype.innerText;
});

test("a failed next video never keeps the previous video's count from early 2022", async () => {
  globalThis.fetch = jest.fn(async (url) => {
    if (!String(url).includes("/votes")) return { ok: false, status: 404, json: async () => ({}) };
    if (String(url).includes("BBBBBBBBBBB")) throw new Error("offline");
    return { ok: true, json: async () => ({ likes: 730, dislikes: 31, archivedLikes: 9800, archivedDislikes: 120 }) };
  });
  void runContentScript(dependencies, window, document, setInterval, clearInterval, setTimeout, clearTimeout, false);
  await flush();
  expect(tooltipText()).toContain(archivedLine);

  document.dispatchEvent(new Event("yt-navigate-start"));
  await flush();
  expect(tooltipText()).not.toContain(archivedLine);

  window.history.pushState(null, "", "/watch?v=BBBBBBBBBBB");
  document.querySelector("ytd-watch-flexy").setAttribute("video-id", "BBBBBBBBBBB");
  document.dispatchEvent(new Event("yt-navigate-finish"));
  await flush();

  expect(dislikeText()).toContain(messages.textTempUnavailable.message);
  expect(tooltipText()).not.toContain(archivedLine);
});

describe("the count from early 2022", () => {
  const start = async () => {
    globalThis.fetch = jest.fn(async (url) => {
      if (!String(url).includes("/votes")) return { ok: false, status: 404, json: async () => ({}) };
      const archived = String(url).includes("AAAAAAAAAAA") ? { archivedLikes: 9800, archivedDislikes: 120 } : {};
      return { ok: true, json: async () => ({ likes: 730, dislikes: 31, ...archived }) };
    });
    void runContentScript(dependencies, window, document, setInterval, clearInterval, setTimeout, clearTimeout, false);
    await flush();
    expect(tooltipText()).toContain(archivedLine);
  };
  const navigate = async (videoId) => {
    document.dispatchEvent(new Event("yt-navigate-start"));
    window.history.pushState(null, "", videoId ? `/watch?v=${videoId}` : "/");
    if (videoId) document.querySelector("ytd-watch-flexy").setAttribute("video-id", videoId);
    document.dispatchEvent(new Event("yt-navigate-finish"));
    await jest.advanceTimersByTimeAsync(3000);
  };

  beforeEach(() => {
    window.history.replaceState(null, "", "/watch?v=AAAAAAAAAAA");
    Object.assign(state.storedData, { videoId: null, archivedCount: null });
  });

  test("stays in the tooltip when the bar is rebuilt or the buttons are replaced", async () => {
    await start();
    document.querySelector("[data-ryd-ratebar-wrapper]").remove();
    await jest.advanceTimersByTimeAsync(3000);
    expect(tooltipText()).toContain(archivedLine);

    const buttons = document.querySelector("#top-level-buttons-computed");
    const replacement = buttons.cloneNode(true);
    replacement.querySelector("[data-ryd-ratebar-wrapper]")?.remove();
    buttons.replaceWith(replacement);
    await jest.advanceTimersByTimeAsync(6000);
    expect(tooltipText()).toContain(archivedLine);
  });

  test("follows the video when moving to another one and back", async () => {
    await start();
    await navigate("BBBBBBBBBBB");
    expect(dislikeText()).toContain("31");
    expect(tooltipText()).not.toContain(archivedLine);
    await navigate("AAAAAAAAAAA");
    expect(tooltipText()).toContain(archivedLine);
  });

  test("returns with the video after a page without one", async () => {
    await start();
    await navigate(null);
    await navigate("AAAAAAAAAAA");
    expect(tooltipText()).toContain(archivedLine);
  });
});

test.each([
  ["cannot be reached", () => Promise.reject(new Error("offline"))],
  ["answers with an error", async () => ({ ok: false, status: 503, json: async () => ({}) })],
  ["answers with a trace ID", async () => ({ ok: true, json: async () => ({ traceId: "failed" }) })],
])("votes are still sent when the count request %s", async (_name, answer) => {
  window.history.replaceState(null, "", "/watch?v=CCCCCCCCCCC");
  document.querySelector("ytd-watch-flexy").setAttribute("video-id", "CCCCCCCCCCC");
  document.querySelector("dislike-button-view-model button").setAttribute("aria-pressed", "true");
  Object.assign(state.storedData, { likes: 730, dislikes: 31, videoId: "AAAAAAAAAAA", archivedCount: null });
  chrome.runtime.sendMessage = jest.fn();
  globalThis.fetch = jest.fn((url) =>
    String(url).includes("/votes") ? answer() : Promise.resolve({ ok: false, status: 404, json: async () => ({}) }),
  );
  void runContentScript(dependencies, window, document, setInterval, clearInterval, setTimeout, clearTimeout, false);
  await flush();
  expect(dislikeText()).toContain(messages.textTempUnavailable.message);

  for (const role of ["dislike", "like"]) document.querySelector(`${role}-button-view-model button`).click();
  const votes = chrome.runtime.sendMessage.mock.calls
    .map(([request]) => request)
    .filter((r) => r.message === "send_vote");
  expect(votes.map(({ videoId, vote }) => [videoId, vote])).toEqual([
    ["CCCCCCCCCCC", 0],
    ["CCCCCCCCCCC", 1],
  ]);
  expect(state.storedData).toMatchObject({ likes: 730, dislikes: 31, videoId: null });
  expect(dislikeText()).toContain(messages.textTempUnavailable.message);
});

test("a failed count is forgotten as soon as another video starts loading", async () => {
  window.history.replaceState(null, "", "/watch?v=DDDDDDDDDDD");
  document.querySelector("ytd-watch-flexy").setAttribute("video-id", "DDDDDDDDDDD");
  Object.assign(state.storedData, { videoId: null, failedVideoId: "CCCCCCCCCCC" });
  globalThis.fetch = jest.fn(() => new Promise(() => {}));
  void state.setInitialState();
  await flush();
  expect(state.storedData.failedVideoId).toBeNull();
});

test.each([
  ["dislike", "dislike", 0],
  ["dislike", "like", 1],
  ["like", "like", 0],
  ["like", "dislike", -1],
])(
  "a %s that YouTube shows only after the count failed is respected when clicking %s",
  async (shown, clicked, vote) => {
    const button = (role) => document.querySelector(`${role}-button-view-model button`);
    window.history.replaceState(null, "", "/watch?v=EEEEEEEEEEE");
    document.querySelector("ytd-watch-flexy").setAttribute("video-id", "EEEEEEEEEEE");
    for (const role of ["like", "dislike"]) button(role).setAttribute("aria-pressed", "false");
    chrome.runtime.sendMessage = jest.fn();
    globalThis.fetch = jest.fn(() => Promise.reject(new Error("offline")));
    events.addLikeDislikeEventListener();
    await state.setInitialState();

    button(shown).setAttribute("aria-pressed", "true");
    button(clicked).click();
    button(clicked).setAttribute("aria-pressed", String(vote !== 0));
    if (shown !== clicked) button(shown).setAttribute("aria-pressed", "false");
    button(clicked).click();
    const votes = chrome.runtime.sendMessage.mock.calls
      .map(([request]) => request)
      .filter((r) => r.message === "send_vote");
    const second = vote === 0 ? (clicked === "like" ? 1 : -1) : 0;
    expect(votes.map((request) => request.vote)).toEqual([vote, second]);
  },
);

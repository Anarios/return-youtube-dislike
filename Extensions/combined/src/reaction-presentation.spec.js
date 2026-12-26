/**
 * @jest-environment jsdom
 * @jest-environment-options {"url":"https://www.youtube.com/watch?v=abcdefghijk"}
 */

jest.mock("./bar", () => ({ createRateBar: jest.fn() }));

import { createRateBar } from "./bar";
import {
  ensureSyntheticShortsDislikeButton,
  getButtonControls,
  getLikeTextContainer,
  setSyntheticShortsDislikeEnabled,
  __RewireAPI__ as buttonsRewire,
} from "./buttons";
import { addLikeDislikeEventListener, storageChangeHandler, __RewireAPI__ as eventsRewire } from "./events";
import {
  clearRenderedVoteState,
  extConfig,
  isVideoDisliked,
  isVideoLiked,
  refreshReactionPresentation,
  restoreCurrentState,
  hasLoadedStateForVideo,
  hasMissingDislikeText,
  hasStaleDisabledText,
  setDislikes,
  setInitialState,
  setLikes,
  storedData,
  NEUTRAL_STATE,
  LIKED_STATE,
  DISLIKED_STATE,
  __RewireAPI__ as stateRewire,
} from "./state";

const { createRateBar: renderRateBar } = jest.requireActual("./bar");
const innerTextDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "innerText");

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "innerText", {
    configurable: true,
    get() {
      return this.textContent;
    },
    set(value) {
      this.textContent = value;
    },
  });
});

afterAll(() => {
  if (innerTextDescriptor) Object.defineProperty(HTMLElement.prototype, "innerText", innerTextDescriptor);
  else delete HTMLElement.prototype.innerText;
});

function mount({ nested = false, shorts = false, likes = 730 } = {}) {
  const count = nested ? `<span role="text">${likes}</span>` : String(likes);
  const pair = `
    <like-button-view-model><button aria-pressed="false" aria-label="like this video along with ${likes} other people">
      <div class="ytSpecButtonShapeNextIcon"><yt-icon><svg><path fill="currentColor"></path></svg></yt-icon></div>
      <div class="ytSpecButtonShapeNextButtonTextContent">${count}</div>
    </button></like-button-view-model>
    <dislike-button-view-model><button aria-pressed="false" aria-label="Dislike this video">
      <div class="ytSpecButtonShapeNextIcon"><svg><path fill="currentColor"></path></svg></div>
      <div class="ytSpecButtonShapeNextButtonTextContent"><span role="text">12</span></div>
    </button></dislike-button-view-model>`;
  document.body.innerHTML = shorts
    ? `<ytd-reel-video-renderer is-active video-id="abcdefghijk"><reel-action-bar-view-model>${pair}</reel-action-bar-view-model></ytd-reel-video-renderer>`
    : `<div id="top-level-buttons-computed"><segmented-like-dislike-button-view-model><yt-smartimation>${pair}</yt-smartimation></segmented-like-dislike-button-view-model></div>`;
  for (const element of document.body.querySelectorAll("*")) {
    element.getBoundingClientRect = () => ({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      bottom: 40,
      right: 100,
      width: 100,
      height: 40,
    });
  }
  history.replaceState({}, "", shorts ? "/shorts/abcdefghijk" : "/watch?v=abcdefghijk");
  Object.assign(storedData, { videoId: "abcdefghijk", likes, dislikes: 12, previousState: NEUTRAL_STATE });
  const controls = getButtonControls();
  expect(controls.ready).toBe(true);
  addLikeDislikeEventListener(controls.likeButton, controls.dislikeButton);
  return controls;
}

const flushMutations = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  Object.assign(extConfig, {
    numberDisplayReformatLikes: false,
    numberDisplayFormat: "standard",
    coloredThumbs: false,
    colorTheme: "classic",
    disableVoteSubmission: true,
    showTooltipPercentage: false,
    tooltipPercentageMode: "dash_like",
  });
});

afterEach(async () => {
  document.body.replaceChildren();
  await flushMutations();
});

test.each([false, true])("reformatting preserves YouTube's original text node (nested: %s)", (nested) => {
  mount({ nested });
  const container = getLikeTextContainer();
  const textNode = nested ? container.firstChild.firstChild : container.firstChild;
  expect(setLikes("731")).toBe(true);
  expect(textNode.isConnected).toBe(true);
  expect(textNode.data).toBe("731");
  textNode.data = "732";
  expect(container.textContent).toBe("732");
});

test("formats the updated native count after a click and later asynchronous native updates", async () => {
  const controls = mount({ likes: 1730 });
  const textNode = getLikeTextContainer().firstChild;
  extConfig.numberDisplayReformatLikes = true;
  refreshReactionPresentation();
  expect(textNode.data).toBe("1,730");
  controls.nativeLikeButton.addEventListener("click", () => {
    textNode.data = "1731";
    controls.nativeLikeButton.setAttribute("aria-label", "like this video along with 1731 other people");
    controls.nativeLikeButton.setAttribute("aria-pressed", "true");
  });
  controls.nativeLikeButton.click();
  await flushMutations();
  expect(textNode.isConnected).toBe(true);
  expect(textNode.data).toBe("1,731");
  controls.nativeLikeButton.setAttribute("aria-label", "like this video along with 1732 other people");
  await flushMutations();
  expect(textNode.data).toBe("1,732");
  textNode.data = "1732";
  await flushMutations();
  expect(textNode.data).toBe("1,732");
});

test("format changes apply immediately and disabling restores the latest native formatting", async () => {
  const controls = mount({ likes: 1730 });
  const node = getLikeTextContainer().firstChild;
  node.data = "1.7K";
  storageChangeHandler({ numberDisplayReformatLikes: { newValue: true } }, "sync");
  expect(node.data).toBe("1,730");
  controls.nativeLikeButton.setAttribute("aria-label", "1731 likes");
  node.data = "1.7K";
  await flushMutations();
  expect(node.data).toBe("1,731");
  storageChangeHandler({ numberDisplayFormat: { newValue: "compactLong" } }, "sync");
  expect(node.data).toBe("1.7 thousand");
  storageChangeHandler({ numberDisplayReformatLikes: { newValue: false } }, "sync");
  await flushMutations();
  expect(node.data).toBe("1.7K");
});

test("native count markup is untouched when reformatting is off", async () => {
  const controls = mount();
  const node = getLikeTextContainer().firstChild;
  controls.nativeLikeButton.setAttribute("aria-label", "731 likes");
  node.data = "731";
  await flushMutations();
  expect(getLikeTextContainer().firstChild).toBe(node);
  expect(node.data).toBe("731");
});

test("an initially liked video exposes its native state as soon as the bar is created", () => {
  const controls = mount();
  controls.nativeLikeButton.setAttribute("aria-pressed", "true");

  renderRateBar(storedData.likes, storedData.dislikes);

  expect(document.querySelector("#ryd-bar-container").getAttribute("data-ryd-liked")).toBe("true");
});

test("native like, unlike, and dislike transitions update the CSS hook without changing bar styling", async () => {
  const controls = mount();
  renderRateBar(storedData.likes, storedData.dislikes);
  const bar = document.querySelector("#ryd-bar-container");
  const barStyle = bar.getAttribute("style");
  const fillStyle = bar.querySelector("#ryd-bar").getAttribute("style");
  expect(bar.getAttribute("data-ryd-liked")).toBe("false");
  refreshReactionPresentation();
  createRateBar.mockClear();

  for (const [liked, disliked] of [
    [true, false],
    [false, false],
    [true, false],
    [false, true],
  ]) {
    controls.nativeLikeButton.setAttribute("aria-pressed", String(liked));
    controls.nativeDislikeButton.setAttribute("aria-pressed", String(disliked));
    await flushMutations();

    expect(bar.getAttribute("data-ryd-liked")).toBe(String(liked));
    expect(bar.getAttribute("style")).toBe(barStyle);
    expect(bar.querySelector("#ryd-bar").getAttribute("style")).toBe(fillStyle);
  }
  expect(storedData.likes).toBe(730);
  expect(createRateBar).not.toHaveBeenCalled();
});

test("a replaced native like button refreshes the bar's liked hook", async () => {
  const controls = mount();
  renderRateBar(storedData.likes, storedData.dislikes);
  const replacement = controls.nativeLikeButton.cloneNode(true);
  replacement.setAttribute("aria-pressed", "true");

  controls.nativeLikeButton.replaceWith(replacement);
  await flushMutations();

  expect(document.querySelector("#ryd-bar-container").getAttribute("data-ryd-liked")).toBe("true");
});

test("native active-class transitions refresh the bar's liked hook", async () => {
  const controls = mount();
  renderRateBar(storedData.likes, storedData.dislikes);
  const bar = document.querySelector("#ryd-bar-container");

  controls.likeButton.classList.add("style-default-active");
  await flushMutations();
  expect(bar.getAttribute("data-ryd-liked")).toBe("true");

  controls.likeButton.classList.remove("style-default-active");
  await flushMutations();
  expect(bar.getAttribute("data-ryd-liked")).toBe("false");
});

test("navigation on reused controls replaces the outgoing bar's liked state", async () => {
  const controls = mount();
  controls.nativeLikeButton.setAttribute("aria-pressed", "true");
  renderRateBar(storedData.likes, storedData.dislikes);
  const outgoingBar = document.querySelector("#ryd-bar-container");
  expect(outgoingBar.getAttribute("data-ryd-liked")).toBe("true");

  history.replaceState({}, "", "/watch?v=zyxwvutsrqp");
  Object.assign(storedData, { videoId: "zyxwvutsrqp", likes: 3591, dislikes: 1409 });
  controls.nativeLikeButton.setAttribute("aria-pressed", "false");
  renderRateBar(storedData.likes, storedData.dislikes);
  const destinationBar = document.querySelector("#ryd-bar-container");
  expect(destinationBar).not.toBe(outgoingBar);
  expect(destinationBar.getAttribute("data-ryd-liked")).toBe("false");

  controls.nativeLikeButton.setAttribute("aria-pressed", "true");
  await flushMutations();
  expect(destinationBar.getAttribute("data-ryd-liked")).toBe("true");
});

test("later native labels refresh stored likes and the rate bar when reformatting is off", async () => {
  const controls = mount();
  refreshReactionPresentation();
  createRateBar.mockClear();

  controls.nativeLikeButton.setAttribute("aria-label", "731 likes");
  await flushMutations();

  expect(storedData.likes).toBe(731);
  expect(createRateBar).toHaveBeenLastCalledWith(731, 12);
});

test("pressed-state mutations do not replace optimistic likes with an unchanged native label", async () => {
  const controls = mount();
  refreshReactionPresentation();
  storedData.likes = 731;
  createRateBar.mockClear();

  controls.nativeLikeButton.setAttribute("aria-pressed", "true");
  await flushMutations();

  expect(storedData.likes).toBe(731);
  expect(createRateBar).not.toHaveBeenCalled();
});

test("restored controls preserve optimistic likes through a pressed-state mutation", async () => {
  const controls = mount();
  expect(restoreCurrentState()).toBe(true);
  storedData.likes = 731;
  createRateBar.mockClear();

  controls.nativeLikeButton.setAttribute("aria-pressed", "true");
  await flushMutations();

  expect(storedData.likes).toBe(731);
  expect(createRateBar).not.toHaveBeenCalled();
});

test("a native label from the outgoing video cannot refresh destination likes", async () => {
  const controls = mount();
  refreshReactionPresentation();
  history.replaceState({}, "", "/watch?v=zyxwvutsrqp");
  Object.assign(storedData, { videoId: "zyxwvutsrqp", likes: 3591, dislikes: 1409 });
  createRateBar.mockClear();

  controls.nativeLikeButton.setAttribute("aria-pressed", "true");
  await flushMutations();
  expect(storedData.likes).toBe(3591);
  expect(createRateBar).not.toHaveBeenCalled();

  controls.nativeLikeButton.setAttribute("aria-label", "3592 likes");
  await flushMutations();
  expect(storedData.likes).toBe(3592);
  expect(createRateBar).toHaveBeenLastCalledWith(3592, 1409);
});

test("does not flatten native counters made of multiple text nodes", () => {
  mount();
  const container = getLikeTextContainer();
  container.innerHTML = "<span>7</span><span>3</span><span>0</span>";
  const original = container.innerHTML;
  expect(setLikes("731")).toBe(false);
  expect(container.innerHTML).toBe(original);
});

test("colors the native buttons, updates the theme, and removes only its own styling when disabled", async () => {
  const controls = mount();
  controls.nativeLikeButton.style.color = "purple";
  storageChangeHandler({ coloredThumbs: { newValue: true } }, "sync");
  expect(controls.nativeLikeButton.hasAttribute("data-ryd-thumb-color")).toBe(true);
  expect(controls.nativeLikeButton.style.getPropertyValue("--ryd-thumb-color")).toBe("lime");
  expect(controls.nativeDislikeButton.style.getPropertyValue("--ryd-thumb-color")).toBe("red");
  storageChangeHandler({ colorTheme: { newValue: "accessible" } }, "sync");
  expect(controls.nativeLikeButton.style.getPropertyValue("--ryd-thumb-color")).toBe("dodgerblue");
  expect(controls.nativeDislikeButton.style.getPropertyValue("--ryd-thumb-color")).toBe("gold");
  storageChangeHandler({ coloredThumbs: { newValue: false } }, "sync");
  await flushMutations();
  expect(controls.nativeLikeButton.hasAttribute("data-ryd-thumb-color")).toBe(false);
  expect(controls.nativeDislikeButton.hasAttribute("data-ryd-thumb-color")).toBe(false);
  expect(controls.nativeLikeButton.style.getPropertyValue("--ryd-thumb-color")).toBe("");
  expect(controls.nativeLikeButton.style.color).toBe("purple");
});

test("reapplies formatting and coloring when YouTube replaces native button children", async () => {
  const controls = mount();
  extConfig.numberDisplayReformatLikes = true;
  extConfig.coloredThumbs = true;
  const replacement = controls.nativeLikeButton.cloneNode(true);
  replacement.setAttribute("aria-label", "1731 likes");
  replacement.querySelector(".ytSpecButtonShapeNextButtonTextContent").textContent = "1.7K";
  controls.nativeLikeButton.replaceWith(replacement);
  await flushMutations();
  expect(replacement.hasAttribute("data-ryd-thumb-color")).toBe(true);
  expect(replacement.textContent.trim()).toBe("1,731");
});

test("Shorts only color pressed thumbs and restore native colors after toggling off", async () => {
  const controls = mount({ shorts: true });
  storageChangeHandler({ coloredThumbs: { newValue: true } }, "sync");
  expect(controls.nativeLikeButton.hasAttribute("data-ryd-thumb-color")).toBe(false);
  controls.nativeLikeButton.setAttribute("aria-pressed", "true");
  await flushMutations();
  expect(controls.nativeLikeButton.style.getPropertyValue("--ryd-thumb-color")).toBe("lime");
  controls.nativeLikeButton.setAttribute("aria-pressed", "false");
  controls.nativeDislikeButton.setAttribute("aria-pressed", "true");
  await flushMutations();
  expect(controls.nativeLikeButton.hasAttribute("data-ryd-thumb-color")).toBe(false);
  expect(controls.nativeDislikeButton.style.getPropertyValue("--ryd-thumb-color")).toBe("red");
});

function prependSpeedControl(host) {
  const speed = document.createElement("button");
  speed.textContent = "1x";
  host.prepend(speed);
  return speed;
}

test.each([false, true])("reaction state and thumb colors ignore prepended controls (Shorts: %s)", (shorts) => {
  const controls = mount({ shorts });
  const likeSpeed = prependSpeedControl(controls.likeButton);
  const dislikeSpeed = prependSpeedControl(controls.dislikeButton);
  extConfig.coloredThumbs = true;

  controls.nativeLikeButton.setAttribute("aria-pressed", "true");
  expect(isVideoLiked()).toBe(true);
  expect(isVideoDisliked()).toBe(false);
  refreshReactionPresentation();
  expect(controls.nativeLikeButton.style.getPropertyValue("--ryd-thumb-color")).toBe("lime");
  expect(likeSpeed.hasAttribute("data-ryd-thumb-color")).toBe(false);
  expect(dislikeSpeed.hasAttribute("data-ryd-thumb-color")).toBe(false);

  controls.nativeLikeButton.setAttribute("aria-pressed", "false");
  controls.nativeDislikeButton.setAttribute("aria-pressed", "true");
  expect(isVideoLiked()).toBe(false);
  expect(isVideoDisliked()).toBe(true);
  refreshReactionPresentation();
  expect(controls.nativeDislikeButton.style.getPropertyValue("--ryd-thumb-color")).toBe("red");
});

test.each([false, true])("delegated votes activate native reactions and ignore speed clicks (Shorts: %s)", (shorts) => {
  const controls = mount({ shorts });
  const speed = prependSpeedControl(controls.likeButton);
  speed.click();
  expect(storedData.previousState).toBe(NEUTRAL_STATE);
  expect(storedData.likes).toBe(730);

  controls.nativeLikeButton.click();
  expect(storedData.previousState).toBe(LIKED_STATE);
  expect(storedData.likes).toBe(731);
  speed.click();
  expect(storedData.previousState).toBe(LIKED_STATE);
  expect(storedData.likes).toBe(731);

  controls.nativeDislikeButton.click();
  expect(storedData.previousState).toBe(DISLIKED_STATE);
  expect(storedData.likes).toBe(730);
  expect(storedData.dislikes).toBe(13);
});

test("mobile boolean reaction labels still determine the current native vote", () => {
  const controls = mount();
  controls.buttons.classList.add("slim-video-action-bar-actions");
  controls.nativeLikeButton.removeAttribute("aria-pressed");
  controls.nativeDislikeButton.removeAttribute("aria-pressed");
  controls.nativeLikeButton.setAttribute("aria-label", "true");
  controls.nativeDislikeButton.setAttribute("aria-label", "false");
  buttonsRewire.__set__("isMobile", () => true);
  stateRewire.__set__("isMobile", () => true);
  try {
    expect(getButtonControls(controls.buttons).ready).toBe(true);
    expect(isVideoLiked()).toBe(true);
    expect(isVideoDisliked()).toBe(false);
    controls.nativeLikeButton.setAttribute("aria-label", "false");
    controls.nativeDislikeButton.setAttribute("aria-label", "true");
    expect(isVideoLiked()).toBe(false);
    expect(isVideoDisliked()).toBe(true);
  } finally {
    buttonsRewire.__ResetDependency__("isMobile");
    stateRewire.__ResetDependency__("isMobile");
  }
});

test("a count that a redrawn button no longer shows is missing until it is written again", () => {
  const controls = mount();
  setDislikes("13");
  expect(hasMissingDislikeText(controls)).toBe(false);
  for (const redrawn of ["", "Dislike"]) {
    controls.dislikeTextContainer.textContent = redrawn;
    expect(hasMissingDislikeText(controls)).toBe(true);
    setDislikes("13");
    expect(hasMissingDislikeText(controls)).toBe(false);
  }
});

test("a like count that arrives late on mobile marks the disabled text as stale", () => {
  const controls = mount();
  controls.buttons.classList.add("slim-video-action-bar-actions");
  const likeText = controls.likeButton.querySelector(".ytSpecButtonShapeNextButtonTextContent");
  likeText.classList.add("button-renderer-text");
  likeText.textContent = "Like";
  buttonsRewire.__set__("isMobile", () => true);
  stateRewire.__set__("isMobile", () => true);
  try {
    setDislikes("13");
    expect(controls.dislikeTextContainer.textContent).toBe("textLikesDisabled");
    expect(hasStaleDisabledText(controls)).toBe(false);

    likeText.textContent = "731";
    expect(hasStaleDisabledText(controls)).toBe(true);
    setDislikes("13");
    expect(controls.dislikeTextContainer.textContent).toBe("13");
    expect(hasStaleDisabledText(controls)).toBe(false);
  } finally {
    buttonsRewire.__ResetDependency__("isMobile");
    stateRewire.__ResetDependency__("isMobile");
  }
});

describe("dislike count accessible name", () => {
  test.each(["fr", "it"])("announces digit-free compact counts formatted in %s", async (locale) => {
    const { nativeDislikeButton } = mount();
    const count = new Intl.NumberFormat(locale, { notation: "compact", compactDisplay: "long" }).format(1000);
    expect(count).not.toMatch(/\p{N}/u);
    setDislikes(count);
    await flushMutations();
    expect(nativeDislikeButton.getAttribute("aria-label")).toBe(`Dislike this video, ${count}`);
    refreshReactionPresentation();
    await flushMutations();
    expect(nativeDislikeButton.getAttribute("aria-label")).toBe(`Dislike this video, ${count}`);
  });

  test.each(["12", "Dislike 12", "Retry in 30 seconds"])("does not treat native text %j as a count", async (text) => {
    const controls = mount();
    controls.dislikeTextContainer.textContent = text;
    refreshReactionPresentation();
    await flushMutations();
    expect(controls.nativeDislikeButton.getAttribute("aria-label")).toBe("Dislike this video");
  });

  test("adds the rendered count to the native label and follows later counts", async () => {
    const { nativeDislikeButton } = mount();
    setDislikes("1.2K");
    await flushMutations();
    expect(nativeDislikeButton.getAttribute("aria-label")).toBe("Dislike this video, 1.2K");
    setDislikes("1.3K");
    await flushMutations();
    expect(nativeDislikeButton.getAttribute("aria-label")).toBe("Dislike this video, 1.3K");
  });

  test("announces a count when its text container must be created", async () => {
    const controls = mount();
    controls.dislikeButton.querySelector(".ytSpecButtonShapeNextButtonTextContent").remove();
    setDislikes("12");
    await flushMutations();
    expect(getButtonControls().dislikeTextContainer.textContent).toBe("12");
    expect(controls.nativeDislikeButton.getAttribute("aria-label")).toBe("Dislike this video, 12");
  });

  test.each(["Remove dislike", "Dislike this video, undo your vote"])(
    "keeps the count when YouTube rewrites the label to %j",
    async (label) => {
      const { nativeDislikeButton } = mount();
      setDislikes("12");
      await flushMutations();
      nativeDislikeButton.setAttribute("aria-label", label);
      await flushMutations();
      expect(nativeDislikeButton.getAttribute("aria-label")).toBe(`${label}, 12`);
      setDislikes("13");
      await flushMutations();
      expect(nativeDislikeButton.getAttribute("aria-label")).toBe(`${label}, 13`);
    },
  );

  test("does not repeat the count on a cloned button", async () => {
    const { nativeDislikeButton } = mount();
    setDislikes("12");
    await flushMutations();
    const clone = nativeDislikeButton.cloneNode(true);
    nativeDislikeButton.replaceWith(clone);
    await flushMutations();
    expect(clone.getAttribute("aria-label")).toBe("Dislike this video, 12");
    setDislikes("13");
    await flushMutations();
    expect(clone.getAttribute("aria-label")).toBe("Dislike this video, 13");
  });

  test.each(["", "Dislike", "Disabled by owner", "Retry in 30 seconds"])(
    "restores the native label for the text %j",
    async (text) => {
      const controls = mount();
      setDislikes("12");
      await flushMutations();
      controls.dislikeTextContainer.textContent = text;
      await flushMutations();
      expect(controls.nativeDislikeButton.getAttribute("aria-label")).toBe("Dislike this video");
      expect(controls.nativeDislikeButton.hasAttribute("data-ryd-native-aria-label")).toBe(false);
      expect(controls.nativeDislikeButton.hasAttribute("data-ryd-dislike-count")).toBe(false);
    },
  );

  test("does not announce a disabled-count message even when its translation contains digits", async () => {
    const controls = mount();
    setDislikes("12");
    controls.likeButton.querySelector(".ytSpecButtonShapeNextButtonTextContent").textContent = "Like";
    const restore = stateRewire.__set__("localize", () => "Counts disabled by owner 123");
    try {
      setDislikes("13");
      await flushMutations();
      expect(controls.dislikeTextContainer.textContent).toBe("Counts disabled by owner 123");
      expect(controls.nativeDislikeButton.getAttribute("aria-label")).toBe("Dislike this video");
    } finally {
      restore();
    }
  });

  test.each([false, true])("clears the outgoing name immediately (controls replaced: %s)", async (replaced) => {
    const outgoing = mount();
    setDislikes("12");
    await flushMutations();
    const destination = replaced ? mount() : null;
    if (destination) setDislikes("34");
    clearRenderedVoteState(outgoing);
    expect(outgoing.dislikeTextContainer.textContent).toBe("");
    expect(outgoing.nativeDislikeButton.getAttribute("aria-label")).toBe("Dislike this video");
    expect(outgoing.nativeDislikeButton.hasAttribute("data-ryd-native-aria-label")).toBe(false);
    expect(outgoing.nativeDislikeButton.hasAttribute("data-ryd-dislike-count")).toBe(false);
    if (destination) expect(destination.nativeDislikeButton.getAttribute("aria-label")).toBe("Dislike this video, 34");
    await flushMutations();
    expect(outgoing.nativeDislikeButton.getAttribute("aria-label")).toBe("Dislike this video");
  });

  test("settles after one label write instead of retriggering its observer", async () => {
    const { nativeDislikeButton } = mount();
    const writes = [];
    const observer = new MutationObserver((records) => writes.push(...records));
    observer.observe(nativeDislikeButton, { attributes: true, attributeFilter: ["aria-label"] });
    setDislikes("12");
    await flushMutations();
    await flushMutations();
    observer.disconnect();
    expect(writes).toHaveLength(1);
  });

  // The smartimation observer watches every attribute, so any repeated write would loop forever.
  test.each(["12", "mille"])("writes no attributes at all when the count %j has not changed", async (count) => {
    const { nativeDislikeButton } = mount();
    setDislikes(count);
    await flushMutations();
    const writes = [];
    const observer = new MutationObserver((records) => writes.push(...records));
    observer.observe(nativeDislikeButton, { attributes: true });
    setDislikes(count);
    refreshReactionPresentation();
    await flushMutations();
    observer.disconnect();
    expect(writes.map((record) => record.attributeName)).toEqual([]);
  });

  test("does not invent a label when the button has none", async () => {
    const { nativeDislikeButton } = mount();
    nativeDislikeButton.removeAttribute("aria-label");
    setDislikes("12");
    await flushMutations();
    expect(nativeDislikeButton.hasAttribute("aria-label")).toBe(false);
  });

  test("announces the rendered count when YouTube supplies a label after hydration", async () => {
    const { nativeDislikeButton } = mount();
    nativeDislikeButton.removeAttribute("aria-label");
    setDislikes("12");
    await flushMutations();
    nativeDislikeButton.setAttribute("aria-label", "Dislike this video");
    await flushMutations();
    expect(nativeDislikeButton.getAttribute("aria-label")).toBe("Dislike this video, 12");
  });

  test.each(["false", "true"])("leaves mobile label %j alone when rendering a count", async (label) => {
    const controls = mount();
    controls.buttons.classList.add("slim-video-action-bar-actions");
    controls.likeButton.querySelector(".ytSpecButtonShapeNextButtonTextContent").classList.add("button-renderer-text");
    controls.nativeDislikeButton.setAttribute("aria-label", label);
    buttonsRewire.__set__("isMobile", () => true);
    stateRewire.__set__("isMobile", () => true);
    try {
      expect(setDislikes("13")).toBe(true);
      refreshReactionPresentation();
      await flushMutations();
      expect(controls.dislikeTextContainer.textContent).toBe("13");
      expect(controls.nativeDislikeButton.getAttribute("aria-label")).toBe(label);
    } finally {
      buttonsRewire.__ResetDependency__("isMobile");
      stateRewire.__ResetDependency__("isMobile");
    }
  });
});

test("synthetic Shorts Dislike clears the native Like without activating a prepended speed control", () => {
  const controls = mount({ shorts: true });
  const speed = prependSpeedControl(controls.likeButton);
  const speedClicked = jest.fn();
  speed.addEventListener("click", speedClicked);
  const nativeLikeClicked = jest.fn();
  controls.nativeLikeButton.addEventListener("click", nativeLikeClicked);
  controls.dislikeButton.remove();
  const dislike = ensureSyntheticShortsDislikeButton(controls.buttons, { isHydrated: true, isStable: true });
  setSyntheticShortsDislikeEnabled(true, dislike);
  addLikeDislikeEventListener(controls.likeButton, dislike);
  controls.nativeLikeButton.setAttribute("aria-pressed", "true");
  storedData.previousState = LIKED_STATE;

  dislike.querySelector("button").click();

  expect(nativeLikeClicked).toHaveBeenCalledTimes(1);
  expect(speedClicked).not.toHaveBeenCalled();
  expect(speed.hasAttribute("aria-pressed")).toBe(false);
  expect(controls.nativeLikeButton.getAttribute("aria-pressed")).toBe("false");
  expect(dislike.querySelector("button").getAttribute("aria-pressed")).toBe("true");
  expect(storedData).toMatchObject({ previousState: DISLIKED_STATE, likes: 729, dislikes: 13 });
});

describe("live tooltip preferences", () => {
  function mountTooltip({ enabled = false, mode = "dash_like", nested = false } = {}) {
    mount({ likes: 260 });
    storedData.dislikes = 4;
    extConfig.showTooltipPercentage = enabled;
    extConfig.tooltipPercentageMode = mode;
    createRateBar.mockImplementation(renderRateBar);
    renderRateBar(storedData.likes, storedData.dislikes);
    const bar = document.querySelector("#ryd-bar-container");
    bar.getBoundingClientRect = () => ({ top: 0, left: 0, right: 200, bottom: 2, width: 200, height: 2 });
    const tooltip = document.querySelector("#ryd-dislike-tooltip");
    if (nested) {
      const content = document.createElement("div");
      content.id = "tooltip";
      content.innerHTML = tooltip.innerHTML;
      tooltip.replaceChildren(content);
    }
    createRateBar.mockClear();
    return tooltip;
  }

  const tooltipText = (tooltip) => tooltip.textContent.replace(/\s+/g, " ").trim();

  test.each([
    ["dash_like", "260 / 4 - 98.5%"],
    ["dash_dislike", "260 / 4 - 1.5%"],
    ["both", "98.5% / 1.5%"],
    ["only_like", "98.5%"],
    ["only_dislike", "1.5%"],
  ])("updates an existing nested tooltip when sync mode changes to %s", (mode, expected) => {
    const tooltip = mountTooltip({ enabled: true, mode: mode === "dash_like" ? "both" : "dash_like", nested: true });
    const beforeCounts = { ...storedData };

    storageChangeHandler({ tooltipPercentageMode: { newValue: mode } }, "sync");

    expect(tooltipText(tooltip)).toBe(expected);
    expect(document.querySelector("#ryd-dislike-tooltip")).toBe(tooltip);
    expect(storedData).toEqual(beforeCounts);
  });

  test.each([true, false])("updates the existing tooltip when percentages become %s", (enabled) => {
    const tooltip = mountTooltip({ enabled: !enabled, mode: "only_dislike" });

    storageChangeHandler({ showTooltipPercentage: { newValue: enabled } }, "sync");

    expect(tooltipText(tooltip)).toBe(enabled ? "1.5%" : "260 / 4");
    expect(document.querySelector("#ryd-dislike-tooltip")).toBe(tooltip);
  });

  test("applies a combined preference event before repainting once", () => {
    const tooltip = mountTooltip();

    storageChangeHandler(
      { showTooltipPercentage: { newValue: true }, tooltipPercentageMode: { newValue: "only_dislike" } },
      "sync",
    );

    expect(tooltipText(tooltip)).toBe("1.5%");
    expect(createRateBar).toHaveBeenCalledTimes(1);
  });

  test("removing tooltip settings restores their existing defaults", () => {
    const tooltip = mountTooltip({ enabled: true, mode: "only_dislike" });

    storageChangeHandler(
      { showTooltipPercentage: { oldValue: true }, tooltipPercentageMode: { oldValue: "only_dislike" } },
      "sync",
    );
    expect(tooltipText(tooltip)).toBe("260 / 4");
    storageChangeHandler({ showTooltipPercentage: { newValue: true } }, "sync");
    expect(tooltipText(tooltip)).toBe("260 / 4 - 98.5%");
  });

  test.each(["local", "session", "managed", undefined])("ignores tooltip preferences outside sync (%s)", (area) => {
    const tooltip = mountTooltip();

    storageChangeHandler(
      { showTooltipPercentage: { newValue: true }, tooltipPercentageMode: { newValue: "only_dislike" } },
      area,
    );

    expect(tooltipText(tooltip)).toBe("260 / 4");
    expect(extConfig.showTooltipPercentage).toBe(false);
    expect(extConfig.tooltipPercentageMode).toBe("dash_like");
    expect(createRateBar).not.toHaveBeenCalled();
  });

  test.each(["/watch?v=zyxwvutsrqp", "/feed/subscriptions"])(
    "retains preferences without repainting outgoing cached counts on %s",
    (url) => {
      const tooltip = mountTooltip();
      history.replaceState({}, "", url);

      storageChangeHandler(
        { showTooltipPercentage: { newValue: true }, tooltipPercentageMode: { newValue: "only_dislike" } },
        "sync",
      );

      expect(extConfig.showTooltipPercentage).toBe(true);
      expect(extConfig.tooltipPercentageMode).toBe("only_dislike");
      expect(tooltipText(tooltip)).toBe("260 / 4");
      expect(createRateBar).not.toHaveBeenCalled();
    },
  );

  test("private tabs retain their existing isolation from normal tooltip preferences", () => {
    const tooltip = mountTooltip();
    const restore = eventsRewire.__set__("isPrivateBrowsingContext", () => true);
    try {
      storageChangeHandler(
        { showTooltipPercentage: { newValue: true }, tooltipPercentageMode: { newValue: "only_dislike" } },
        "sync",
      );
      expect(extConfig.showTooltipPercentage).toBe(false);
      expect(extConfig.tooltipPercentageMode).toBe("dash_like");
      expect(tooltipText(tooltip)).toBe("260 / 4");
      expect(createRateBar).not.toHaveBeenCalled();
    } finally {
      restore();
    }
  });
});

describe("live dislike number format", () => {
  test.each([
    ["compactShort", false, "1.3K", "11299"],
    ["compactLong", false, "1.3 thousand", "11299"],
    ["standard", false, "1,335", "11299"],
    ["compactShort", true, "1.3K", "11K"],
    ["compactLong", true, "1.3 thousand", "11 thousand"],
    ["standard", true, "1,335", "11,299"],
  ])("formats cached dislikes as %s with native Like reformatting=%s", (mode, reformatLikes, dislikes, likes) => {
    document.documentElement.lang = "en";
    const controls = mount({ likes: 11299 });
    const nativeLikeText = getLikeTextContainer().firstChild;
    storedData.dislikes = 1335;
    extConfig.numberDisplayReformatLikes = reformatLikes;
    extConfig.numberDisplayFormat = mode === "standard" ? "compactShort" : "standard";
    controls.dislikeTextContainer.innerText = mode === "standard" ? "1.3K" : "1,335";
    const readVotes = jest.fn();
    const restore = stateRewire.__set__("requestVoteData", readVotes);
    try {
      storageChangeHandler({ numberDisplayFormat: { newValue: mode } }, "sync");

      expect(controls.dislikeTextContainer.innerText).toBe(dislikes);
      expect(getLikeTextContainer().firstChild).toBe(nativeLikeText);
      expect(nativeLikeText.data).toBe(likes);
      expect(storedData.likes).toBe(11299);
      expect(storedData.dislikes).toBe(1335);
      expect(readVotes).not.toHaveBeenCalled();
    } finally {
      restore();
    }
  });

  test.each(["/watch?v=zyxwvutsrqp", "/feed/subscriptions"])(
    "does not format outgoing cached dislikes on %s",
    (url) => {
      const controls = mount({ likes: 11299 });
      storedData.dislikes = 1335;
      controls.dislikeTextContainer.innerText = "1,335";
      history.replaceState({}, "", url);
      createRateBar.mockClear();

      storageChangeHandler({ numberDisplayFormat: { newValue: "compactLong" } }, "sync");

      expect(extConfig.numberDisplayFormat).toBe("compactLong");
      expect(controls.dislikeTextContainer.innerText).toBe("1,335");
      expect(createRateBar).not.toHaveBeenCalled();
    },
  );
});

describe("compact mobile buttons", () => {
  const NO_LIKES_LABELS = ["like this video", "Dieses Video liken", "إبداء الإعجاب بهذا الفيديو"];
  const TWO_OTHERS_IN_ARABIC = "إبداء الإعجاب بهذا الفيديو إضافةً إلى شخصَين آخرَين";

  function mountCompact({ likeLabel = "like this video along with 730 other people", likes = 730, pressed } = {}) {
    const button = (role) => `
      <${role}-button-view-model><toggle-button-view-model><button-view-model>
        <button class="ytSpecButtonShapeNextHost ytSpecButtonShapeNextIconButton" aria-pressed="${pressed === role}">
          <div class="ytSpecButtonShapeNextIcon"></div>
        </button>
      </button-view-model></toggle-button-view-model></${role}-button-view-model>`;
    document.body.innerHTML = `<yt-compactify-video-action-bar-view-model>
      <div class="ytCompactifyVideoActionBarViewModelActionButtons">${button("like")}${button("dislike")}
        <button-view-model><button aria-label="Share"></button></button-view-model>
      </div></yt-compactify-video-action-bar-view-model>`;
    Object.assign(storedData, { videoId: "abcdefghijk", likes, dislikes: 12, previousState: NEUTRAL_STATE });
    const controls = getButtonControls();
    if (likeLabel !== null) controls.nativeLikeButton.setAttribute("aria-label", likeLabel);
    controls.nativeDislikeButton.setAttribute("aria-label", "Dislike this video");
    addLikeDislikeEventListener(controls.likeButton, controls.dislikeButton);
    return controls;
  }

  const countText = () => getButtonControls().dislikeTextContainer?.textContent;

  beforeEach(() => {
    history.replaceState({}, "", "/watch?v=abcdefghijk");
    buttonsRewire.__set__("isMobile", () => true);
    stateRewire.__set__("isMobile", () => true);
  });

  afterEach(() => {
    buttonsRewire.__ResetDependency__("isMobile");
    stateRewire.__ResetDependency__("isMobile");
    eventsRewire.__ResetDependency__("sendVote");
  });

  test.each(["like this video along with 730 other people", ...NO_LIKES_LABELS, TWO_OTHERS_IN_ARABIC])(
    "shows the count next to the icon when YouTube labels the like button %j",
    (likeLabel) => {
      const controls = mountCompact({ likeLabel });
      expect(controls.ready).toBe(true);
      expect(setDislikes("13")).toBe(true);
      expect(countText()).toBe("13");
      expect(controls.nativeDislikeButton.classList.contains("ytSpecButtonShapeNextIconButton")).toBe(false);
      expect(controls.nativeLikeButton.textContent.trim()).toBe("");
    },
  );

  test("adds only one count when it is rendered again", () => {
    const controls = mountCompact();
    setDislikes("13");
    setDislikes("14");
    expect(controls.nativeDislikeButton.textContent.trim()).toBe("14");
    expect(controls.nativeDislikeButton.querySelectorAll("[role='text']")).toHaveLength(1);
  });

  test("shows no text when the creator hides likes, and the count once a label arrives", () => {
    const controls = mountCompact({ likeLabel: null });
    setDislikes("13");
    expect(countText()).toBe("");
    expect(hasStaleDisabledText(getButtonControls())).toBe(false);

    controls.nativeLikeButton.setAttribute("aria-label", "like this video");
    expect(hasStaleDisabledText(getButtonControls())).toBe(true);
    setDislikes("13");
    expect(countText()).toBe("13");
    expect(hasStaleDisabledText(getButtonControls())).toBe(false);
  });

  test("shows no text when the count could not be loaded", () => {
    mountCompact();
    stateRewire.__get__("displayError")(new Error("offline"), "abcdefghijk");
    expect(countText()).toBe("");
  });

  test.each([
    ["like", LIKED_STATE, { likes: 729, dislikes: 12 }],
    ["dislike", DISLIKED_STATE, { likes: 730, dislikes: 11 }],
  ])("recognizes an existing %s and removes it", (role, state, counts) => {
    const controls = mountCompact({ pressed: role });
    const votes = [];
    eventsRewire.__set__("sendVote", (value) => votes.push(value));
    expect(restoreCurrentState()).toBe(true);
    expect(storedData.previousState).toBe(state);

    (role === "like" ? controls.nativeLikeButton : controls.nativeDislikeButton).click();
    expect(votes).toEqual([0]);
    expect(storedData).toMatchObject({ previousState: NEUTRAL_STATE, ...counts });
  });

  test("keeps finding the buttons when the selectors from the API do not list them", () => {
    const bundled = extConfig.selectors;
    extConfig.selectors = stateRewire.__get__("mergeConfig")(stateRewire.__get__("DEFAULT_SELECTORS"), {
      buttons: { regular: { mobile: [".slim-video-action-bar-actions"] } },
    });
    try {
      expect(mountCompact().ready).toBe(true);
    } finally {
      extConfig.selectors = bundled;
    }
  });
});

test.each([
  ["like", LIKED_STATE],
  ["dislike", DISLIKED_STATE],
])("a mobile repair keeps an existing %s that YouTube marks with aria-pressed", (role, state) => {
  const controls = mount();
  controls.buttons.classList.add("slim-video-action-bar-actions");
  (role === "like" ? controls.nativeLikeButton : controls.nativeDislikeButton).setAttribute("aria-pressed", "true");
  storedData.previousState = state;
  buttonsRewire.__set__("isMobile", () => true);
  stateRewire.__set__("isMobile", () => true);
  try {
    restoreCurrentState();
    expect(storedData.previousState).toBe(state);
  } finally {
    buttonsRewire.__ResetDependency__("isMobile");
    stateRewire.__ResetDependency__("isMobile");
  }
});

test.each([
  ["like", "cannot be loaded", 1],
  ["like", "is still loading", 1],
  ["dislike", "cannot be loaded", -1],
  ["dislike", "is still loading", -1],
])("a %s on a Short is right after visiting one whose count %s", async (role, outcome, value) => {
  const votes = [];
  const openShort = async (videoId, answer) => {
    mount({ shorts: true });
    history.replaceState({}, "", `/shorts/${videoId}`);
    document.querySelector("ytd-reel-video-renderer").setAttribute("video-id", videoId);
    document.querySelector("dislike-button-view-model").remove();
    const bar = document.querySelector("reel-action-bar-view-model");
    const dislike = ensureSyntheticShortsDislikeButton(bar, { isHydrated: true, isStable: true });
    setSyntheticShortsDislikeEnabled(true, dislike);
    addLikeDislikeEventListener(getButtonControls().likeButton, dislike);
    Object.assign(storedData, cached);
    stateRewire.__set__("requestVoteData", answer);
    if (hasLoadedStateForVideo(videoId)) restoreCurrentState();
    else await Promise.race([setInitialState(), flushMutations()]);
    cached = { ...storedData };
  };
  const click = () => {
    const { nativeLikeButton, nativeDislikeButton } = getButtonControls();
    if (role === "like") nativeLikeButton.setAttribute("aria-pressed", "true");
    (role === "like" ? nativeLikeButton : nativeDislikeButton).click();
    cached = { ...storedData };
  };
  const loaded = async () => ({ likes: 730, dislikes: 12 });
  const failed = () => (outcome === "is still loading" ? new Promise(() => {}) : Promise.reject(new Error("offline")));
  let cached = { videoId: null, failedVideoId: null, likes: 0, dislikes: 0, previousState: NEUTRAL_STATE };
  eventsRewire.__set__("sendVote", (vote) => votes.push([location.pathname, vote]));
  try {
    await openShort("AAAAAAAAAAA", loaded);
    await openShort("BBBBBBBBBBB", failed);
    if (outcome === "is still loading")
      storedData.previousState = cached.previousState = role === "like" ? LIKED_STATE : DISLIKED_STATE;
    else click();
    await openShort("AAAAAAAAAAA", loaded);
    click();
    expect(votes.at(-1)).toEqual(["/shorts/AAAAAAAAAAA", value]);
  } finally {
    stateRewire.__ResetDependency__("requestVoteData");
    eventsRewire.__ResetDependency__("sendVote");
  }
});

/** @jest-environment jsdom */

const fs = require("fs");
const path = require("path");

jest.mock("./buttons", () => ({
  getButtons: jest.fn(),
  getDislikeButton: jest.fn(),
  getLikeButton: jest.fn(),
}));

jest.mock("./state", () => ({
  extConfig: {
    coloredBar: false,
    rateBar: null,
    selectors: {
      rateBar: {
        actions: ["#actions"],
        actionsInner: ["#actions-inner"],
        mobileActionBar: ["ytm-slim-video-action-bar-renderer"],
        topRow: ["#top-row"],
      },
    },
    showTooltipPercentage: false,
    tooltipPercentageMode: "dash_like",
  },
  isLikesDisabled: jest.fn(() => false),
  isMobile: jest.fn(() => false),
  isNewDesign: jest.fn(() => true),
  isRoundedDesign: jest.fn(() => true),
  isShorts: jest.fn(() => false),
  isVideoLiked: jest.fn(() => false),
  storedData: { archivedCount: null },
}));

jest.mock("./utils", () => ({
  getColorFromTheme: jest.fn(() => "red"),
  getElementWidth: jest.fn(() => 96),
  getVideoId: jest.fn(() => "BBBBBBBBBBB"),
  isInViewport: jest.fn(() => true),
  localize: (key, substitutions) =>
    require("../_locales/en/messages.json")[key].message.replace(
      /\$(\d)/g,
      (_match, index) => substitutions[index - 1],
    ),
  querySelector: jest.fn((selectors, element) => {
    const scope = element ?? globalThis.document;
    for (const selector of Array.isArray(selectors) ? selectors : [selectors]) {
      const match = scope?.querySelector(selector);
      if (match) return match;
    }
    return undefined;
  }),
}));

const { getButtons, getDislikeButton, getLikeButton } = require("./buttons");
const { createRateBar, hasUsableRateBar } = require("./bar");
const {
  extConfig,
  isLikesDisabled,
  isMobile,
  isNewDesign,
  isRoundedDesign,
  isShorts,
  isVideoLiked,
  storedData,
} = require("./state");
const { getVideoId, isInViewport } = require("./utils");

describe("rate-bar stylesheet contrast", () => {
  test("uses the same high-contrast negative track recipe as the userscript", () => {
    const stylesheet = fs.readFileSync(path.join(__dirname, "../content-style.css"), "utf8");
    const rule = stylesheet.match(/#ryd-bar-container\s*{([^}]*)}/)?.[1] ?? "";

    expect(rule).toContain("background: #737373");
    expect(rule).toContain("var(--yt-sys-color-baseline--text-primary, var(--yt-spec-text-primary, #f1f1f1)) 55%");
    expect(rule).toContain(
      "var(--yt-sys-color-baseline--base-background, var(--yt-spec-base-background, #0f0f0f)) 45%",
    );
    expect(rule).not.toContain("--yt-spec-icon-disabled");
  });

  test("fills the positive share with YouTube's current text color before the legacy name", () => {
    const stylesheet = fs.readFileSync(path.join(__dirname, "../content-style.css"), "utf8");
    const rule = stylesheet.match(/#ryd-bar\s*{([^}]*)}/)?.[1] ?? "";

    expect(rule).toContain(
      "background: var(--yt-sys-color-baseline--text-primary, var(--yt-spec-text-primary, #f1f1f1))",
    );
  });

  test("anchors the bar without overriding YouTube's responsive action-row layout", () => {
    const stylesheet = fs.readFileSync(path.join(__dirname, "../content-style.css"), "utf8");
    const rule = stylesheet.match(/\.ryd-tooltip-new-design\s*{([^}]*)}/)?.[1] ?? "";

    expect(rule).toContain("position: absolute");
    expect(rule).toContain("inset-inline-start: 0");
  });
});

function watchTree(videoId) {
  return `
    <ytd-watch-flexy video-id="${videoId}">
      <div id="top-row" data-watch-row="${videoId}">
        <div id="actions-inner" data-watch-actions-inner="${videoId}" style="width: 999px">
          <div id="actions" data-watch-actions="${videoId}">
            <div id="top-level-buttons-computed" data-watch-buttons="${videoId}">
              <like-button-view-model><button style="width: 96px"></button></like-button-view-model>
              <dislike-button-view-model><button style="width: 96px"></button></dislike-button-view-model>
            </div>
          </div>
        </div>
      </div>
    </ytd-watch-flexy>`;
}

describe("rate-bar visual ownership", () => {
  beforeEach(() => {
    document.body.innerHTML = `${watchTree("AAAAAAAAAAA")}${watchTree("BBBBBBBBBBB")}`;
    isLikesDisabled.mockReturnValue(false);
    isMobile.mockReturnValue(false);
    isNewDesign.mockReturnValue(true);
    isRoundedDesign.mockReturnValue(true);
    isShorts.mockReturnValue(false);
    isVideoLiked.mockReturnValue(false);
    getVideoId.mockReturnValue("BBBBBBBBBBB");
    const buttons = document.querySelector('[data-watch-buttons="BBBBBBBBBBB"]');
    getButtons.mockReturnValue(buttons);
    getLikeButton.mockReturnValue(buttons.querySelector("like-button-view-model"));
    getDislikeButton.mockReturnValue(buttons.querySelector("dislike-button-view-model"));
  });

  test.each([false, true])("initializes the custom CSS hook from the native liked state: %s", (liked) => {
    isVideoLiked.mockReturnValue(liked);

    createRateBar(80, 20);

    expect(getButtons().querySelector("#ryd-bar-container").getAttribute("data-ryd-liked")).toBe(String(liked));
  });

  test("refreshes the liked hook when reusing or recreating the bar", () => {
    isInViewport.mockReturnValue(true);
    createRateBar(80, 20);
    const originalBar = getButtons().querySelector("#ryd-bar-container");
    isVideoLiked.mockReturnValue(true);

    createRateBar(81, 20);

    expect(getButtons().querySelector("#ryd-bar-container")).toBe(originalBar);
    expect(originalBar.getAttribute("data-ryd-liked")).toBe("true");

    originalBar.closest(".ryd-tooltip").remove();
    createRateBar(81, 20);
    const recreatedBar = getButtons().querySelector("#ryd-bar-container");
    expect(recreatedBar).not.toBe(originalBar);
    expect(recreatedBar.getAttribute("data-ryd-liked")).toBe("true");
  });

  test("mutates only the selected current watch tree when stale duplicate IDs come first", () => {
    const currentButtons = document.querySelector('[data-watch-buttons="BBBBBBBBBBB"]');
    expect(currentButtons.closest("#top-row")).toBe(document.querySelector('[data-watch-row="BBBBBBBBBBB"]'));
    expect(isNewDesign()).toBe(true);
    createRateBar(100, 25);

    const staleRow = document.querySelector('[data-watch-row="AAAAAAAAAAA"]');
    const staleActionsInner = document.querySelector('[data-watch-actions-inner="AAAAAAAAAAA"]');
    const staleActions = document.querySelector('[data-watch-actions="AAAAAAAAAAA"]');
    const currentRow = document.querySelector('[data-watch-row="BBBBBBBBBBB"]');
    const currentActionsInner = document.querySelector('[data-watch-actions-inner="BBBBBBBBBBB"]');
    const currentActions = document.querySelector('[data-watch-actions="BBBBBBBBBBB"]');

    expect(staleRow.style.borderBottom).toBe("");
    expect(staleRow.style.paddingBottom).toBe("");
    expect(staleActionsInner.style.width).toBe("999px");
    expect(staleActions.style.flexDirection).toBe("");
    expect(currentRow.style.paddingBottom).toBe("10px");
    expect(currentActionsInner.style.width).toBe("999px");
    expect(currentActions.style.flexDirection).toBe("");
    expect(
      document.querySelector('[data-watch-buttons="BBBBBBBBBBB"] > .ryd-tooltip').getAttribute("data-ryd-video-id"),
    ).toBe("BBBBBBBBBBB");
    expect(document.querySelector('[data-watch-buttons="AAAAAAAAAAA"] > .ryd-tooltip')).toBeNull();
  });

  test("refreshes an existing bar and tooltip when the same action host is reused for another video", () => {
    const currentButtons = document.querySelector('[data-watch-buttons="BBBBBBBBBBB"]');
    currentButtons.querySelector("like-button-view-model").style.width = "96px";
    currentButtons.querySelector("dislike-button-view-model").style.width = "96px";

    createRateBar(80, 20);
    createRateBar(20, 80);

    const normalizedTooltip = currentButtons
      .querySelector("#ryd-dislike-tooltip")
      .textContent.replace(/\s+/g, " ")
      .trim();
    expect(normalizedTooltip).toBe("20 / 80");
    expect(currentButtons.querySelector("#ryd-bar").style.width).toBe("20%");
    expect(currentButtons.querySelectorAll(".ryd-tooltip")).toHaveLength(1);
  });

  describe("count from early 2022", () => {
    const tooltipLines = () =>
      [...document.querySelectorAll("#ryd-dislike-tooltip .ryd-tooltip-lines > div")].map((line) =>
        line.textContent.replace(/\s+/g, " ").trim(),
      );
    const secondLine = `Real count from early 2022: ${(9800).toLocaleString()} likes, 120 dislikes`;
    const now = `${(12400).toLocaleString()} / 310`;
    const likeShare = `${(97.6).toLocaleString()}%`;
    const dislikeShare = `${(2.4).toLocaleString()}%`;

    beforeEach(() => {
      for (const selector of ["like-button-view-model", "dislike-button-view-model"])
        document.querySelector(`[data-watch-buttons="BBBBBBBBBBB"] ${selector}`).style.width = "96px";
      storedData.archivedCount = { likes: 9800, dislikes: 120, videoId: "BBBBBBBBBBB" };
    });

    afterEach(() => {
      storedData.archivedCount = null;
      Object.assign(extConfig, { showTooltipPercentage: false, tooltipPercentageMode: "dash_like" });
    });

    test.each([
      [false, "dash_like", now],
      [true, "dash_like", `${now} - ${likeShare}`],
      [true, "dash_dislike", `${now} - ${dislikeShare}`],
      [true, "both", `${likeShare} / ${dislikeShare}`],
      [true, "only_like", likeShare],
      [true, "only_dislike", dislikeShare],
    ])("is a second line below the estimate (percentage %s, mode %s)", (showTooltipPercentage, mode, firstLine) => {
      Object.assign(extConfig, { showTooltipPercentage, tooltipPercentageMode: mode });

      createRateBar(12400, 310);

      expect(tooltipLines()).toEqual([`${firstLine} (estimate)`, secondLine]);
      expect(document.querySelector("#ryd-dislike-tooltip").getAttribute("position")).toBe("bottom");
    });

    test("is not drawn for another video", () => {
      storedData.archivedCount.videoId = "AAAAAAAAAAA";

      createRateBar(12400, 310);

      expect(tooltipLines()).toEqual([]);
      expect(document.querySelector("#ryd-dislike-tooltip").textContent.trim()).toBe(now.replaceAll(" ", "\u00a0"));
    });

    test("disappears from a reused bar when the next video has none, and returns", () => {
      isInViewport.mockReturnValue(true);
      createRateBar(12400, 310);
      const wrapper = document.querySelector(".ryd-tooltip");
      storedData.archivedCount = null;
      createRateBar(12400, 310);

      const tooltip = document.querySelector("#ryd-dislike-tooltip");
      expect(wrapper.isConnected).toBe(true);
      expect(tooltip.innerHTML).toBe(`${(12400).toLocaleString()}&nbsp;/&nbsp;310`);
      expect(tooltip.getAttribute("position")).toBe("top");

      storedData.archivedCount = { likes: 0, dislikes: 0, videoId: "BBBBBBBBBBB" };
      createRateBar(12400, 310);
      expect(tooltipLines()[1]).toBe("Real count from early 2022: 0 likes, 0 dislikes");
      expect(tooltip.getAttribute("position")).toBe("bottom");
    });
  });

  test("replaces a stale owned bar when reused controls keep the same compact dislike text", () => {
    const currentButtons = document.querySelector('[data-watch-buttons="BBBBBBBBBBB"]');
    currentButtons.querySelector("like-button-view-model").style.width = "96px";
    currentButtons.querySelector("dislike-button-view-model").style.width = "96px";
    const dislikeText = document.createElement("span");
    dislikeText.id = "text";
    currentButtons.querySelector("dislike-button-view-model button").appendChild(dislikeText);
    dislikeText.textContent = "1.4K";

    createRateBar(8_599, 1_401);
    const staleWrapper = currentButtons.querySelector("[data-ryd-ratebar-wrapper]");
    expect(staleWrapper.getAttribute("data-ryd-video-id")).toBe("BBBBBBBBBBB");
    expect(currentButtons.querySelector("#ryd-bar").style.width).toBe("85.99%");

    getVideoId.mockReturnValue("AAAAAAAAAAA");
    isVideoLiked.mockReturnValue(true);
    expect(hasUsableRateBar(currentButtons)).toBe(false);
    createRateBar(3_591, 1_409);

    const currentWrapper = currentButtons.querySelector("[data-ryd-ratebar-wrapper]");
    expect(dislikeText.textContent).toBe("1.4K");
    expect(staleWrapper.isConnected).toBe(false);
    expect(currentWrapper).not.toBe(staleWrapper);
    expect(currentWrapper.getAttribute("data-ryd-video-id")).toBe("AAAAAAAAAAA");
    expect(currentWrapper.querySelector("#ryd-bar-container").getAttribute("data-ryd-liked")).toBe("true");
    expect(currentButtons.querySelector("#ryd-bar").style.width).toBe("71.82%");
    expect(hasUsableRateBar(currentButtons)).toBe(true);
  });

  test.each([null, "AAAAAAAAAAA"])("rejects a rate bar whose video ownership is %s", (ownerVideoId) => {
    const currentButtons = document.querySelector('[data-watch-buttons="BBBBBBBBBBB"]');
    createRateBar(80, 20);
    const wrapper = currentButtons.querySelector("[data-ryd-ratebar-wrapper]");

    if (ownerVideoId === null) wrapper.removeAttribute("data-ryd-video-id");
    else wrapper.setAttribute("data-ryd-video-id", ownerVideoId);

    expect(hasUsableRateBar(currentButtons, "BBBBBBBBBBB")).toBe(false);
  });

  test.each([
    [".ryd-tooltip", "display: none"],
    [".ryd-tooltip", "visibility: hidden"],
    ["#ryd-bar-container", "opacity: 0"],
  ])("accepts a rate bar that a page style hides: %s { %s }", (selector, declaration) => {
    const style = document.createElement("style");
    style.textContent = `${selector} { ${declaration} !important; }`;
    document.body.append(style);

    createRateBar(80, 20);

    expect(getButtons().querySelectorAll("#ryd-bar-container")).toHaveLength(1);
    expect(hasUsableRateBar()).toBe(true);
  });

  test("still rebuilds a visible rate bar that is hidden later", () => {
    createRateBar(80, 20);
    expect(hasUsableRateBar()).toBe(true);

    getButtons().querySelector(".ryd-tooltip").style.display = "none";

    expect(hasUsableRateBar()).toBe(false);
  });

  test("skips rate-bar rendering on mobile when no mobile bar exists", () => {
    isMobile.mockReturnValue(true);

    expect(() => createRateBar(100, 25)).not.toThrow();
    expect(document.querySelector(".ryd-tooltip")).toBeNull();
    expect(document.querySelector("#ryd-bar-container")).toBeNull();
  });

  test.each([
    ["hidden wrapper", (wrapper) => (wrapper.hidden = true)],
    ["collapsed wrapper", (wrapper) => (wrapper.style.width = "0px")],
    ["missing fill", (wrapper) => wrapper.querySelector("#ryd-bar").remove()],
    ["stripped wrapper class", (wrapper) => wrapper.classList.remove("ryd-tooltip")],
  ])("replaces a connected but unusable rate bar: %s", (_name, corrupt) => {
    const currentButtons = document.querySelector('[data-watch-buttons="BBBBBBBBBBB"]');
    createRateBar(80, 20);
    const corruptedWrapper = currentButtons.querySelector("[data-ryd-ratebar-wrapper]");

    corrupt(corruptedWrapper);
    expect(corruptedWrapper.isConnected).toBe(true);
    expect(hasUsableRateBar(currentButtons)).toBe(false);

    createRateBar(20, 80);

    expect(corruptedWrapper.isConnected).toBe(false);
    expect(currentButtons.querySelectorAll(".ryd-tooltip")).toHaveLength(1);
    expect(currentButtons.querySelector("#ryd-bar").style.width).toBe("20%");
    expect(hasUsableRateBar(currentButtons)).toBe(true);
  });
});

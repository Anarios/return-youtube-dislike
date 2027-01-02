/** @jest-environment jsdom */
const fs = require("fs");
const path = require("path");
jest.mock("./src/discussion/popup", () => ({ initDiscussionPopup: jest.fn() }));
jest.mock("./src/account-data-consent", () => ({ fetchWithAccountConsent: (...args) => fetch(...args) }));

const { spyOnPageReplace } = require("./src/test-utils/page-replace");
const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));
const cachedUser = { fullName: "Test User", imageUrl: "https://example.org/avatar", membershipTier: "none" };
const verificationResponse = (data, status = 200) => ({ ok: status >= 200 && status < 300, json: async () => data });

describe("popup account consent lifecycle", () => {
  let readCachedSession;
  let removeConsent;
  let addConsent;
  let consent;

  beforeEach(async () => {
    jest.resetModules();
    const permissionRemovedListeners = new Set();
    const permissionAddedListeners = new Set();
    consent = true;
    document.documentElement.innerHTML = fs.readFileSync(path.join(__dirname, "popup.html"), "utf8");
    global.chrome = {
      i18n: { getMessage: (key) => (key === "legendSettings" ? "Settings" : "") },
      runtime: {
        getManifest: () => require("./manifest-firefox.json"),
        getURL: (path) => `moz-extension://fixture/${path}`,
        sendMessage: jest.fn(),
      },
      extension: { getViews: jest.fn(() => []) },
      tabs: { create: jest.fn().mockResolvedValue({ id: 9 }) },
      permissions: {
        getAll: jest.fn(() =>
          Promise.resolve({ data_collection: consent ? ["authenticationInfo", "personallyIdentifyingInfo"] : [] }),
        ),
        contains: jest.fn().mockResolvedValue(true),
        request: jest.fn(() => Promise.resolve(consent)),
        onAdded: {
          addListener: (listener) => {
            permissionAddedListeners.add(listener);
            addConsent = (categories) =>
              [...permissionAddedListeners].forEach((listener) => listener({ data_collection: categories }));
          },
          removeListener: (listener) => permissionAddedListeners.delete(listener),
        },
        onRemoved: {
          addListener: (listener) => {
            permissionRemovedListeners.add(listener);
            removeConsent = (categories = ["authenticationInfo"]) =>
              [...permissionRemovedListeners].forEach((listener) => listener({ data_collection: categories }));
          },
          removeListener: (listener) => permissionRemovedListeners.delete(listener),
        },
      },
      identity: { getRedirectURL: jest.fn() },
      storage: {
        sync: {
          get: jest.fn((keys, callback) => {
            if (keys.includes("patreonUser")) readCachedSession = callback;
          }),
          set: jest.fn(),
          remove: jest.fn(),
        },
        onChanged: { addListener: jest.fn() },
      },
    };
    global.browser = global.chrome;
    global.fetch = jest.fn();
    require("./popup");
    await flushPromises();
    chrome.runtime.sendMessage.mockClear();
  });

  afterEach(() => {
    window.location.hash = "";
    jest.restoreAllMocks();
    delete global.chrome;
    delete global.browser;
    delete global.fetch;
  });

  test.each(["patreon-login-btn", "github-login-btn"])(
    "focuses the selected %s after the asynchronous account view becomes visible",
    async (buttonId) => {
      window.location.hash = `#${buttonId}`;
      const button = document.getElementById(buttonId);
      const focus = jest.spyOn(button, "focus").mockImplementation(() => {
        expect(document.getElementById("patreon-logged-out").style.display).toBe("block");
      });
      expect(document.getElementById("patreon-logged-out").style.display).toBe("none");
      await readCachedSession({});
      expect(focus).toHaveBeenCalledTimes(1);
    },
  );

  test("the Settings disclosure keeps its accessible state in sync when opened, closed and reopened", () => {
    const toggle = document.getElementById("advancedToggle");
    const settings = document.getElementById("advancedSettings");
    const accessibleName = toggle.getAttribute("aria-label");
    expect(accessibleName).toBe("Settings");
    expect(toggle.tagName).toBe("BUTTON");
    expect(toggle.type).toBe("button");
    expect(toggle.getAttribute("aria-controls")).toBe(settings.id);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(settings.hasAttribute("inert")).toBe(true);

    for (const expanded of [true, false, true]) {
      toggle.click();
      expect(toggle.getAttribute("aria-expanded")).toBe(String(expanded));
      expect(settings.inert).toBe(!expanded);
      expect(settings.style.pointerEvents).toBe(expanded ? "auto" : "none");
      expect(settings.style.opacity).toBe(expanded ? "1" : "0");
      expect(toggle.getAttribute("aria-label")).toBe(accessibleName);
      expect(toggle.getAttribute("aria-controls")).toBe(settings.id);
    }
  });

  test("the RYD comments switch saves its choice and follows synced changes", () => {
    const toggle = document.getElementById("hide_ryd_comments");
    expect(toggle.checked).toBe(false);
    toggle.click();
    expect(chrome.storage.sync.set).toHaveBeenCalledWith({ hideRydComments: true });
    const notify = (newValue) =>
      chrome.storage.onChanged.addListener.mock.calls.forEach(([listener]) =>
        listener({ hideRydComments: { newValue } }, "sync"),
      );
    notify(false);
    expect(toggle.checked).toBe(false);
    notify(true);
    expect(toggle.checked).toBe(true);
  });

  test("opens the popup without a global consent wall", () => {
    expect(document.getElementById("patreon-section")).not.toBeNull();
    expect(document.querySelector("#ryd-consent-prompt, iframe")).toBeNull();
    expect(chrome.permissions.request).not.toHaveBeenCalled();
    expect(chrome.tabs.create).not.toHaveBeenCalled();
  });

  test.each([
    ["github_not_configured", "githubLoginUnavailable"],
    ["github_unavailable", "githubLoginUnavailable"],
    ["not_contributor", "githubLoginNotContributor"],
    ["github_redirect_rejected", "githubLoginBrowserUnavailable"],
    ["github_invalid_state", "githubLoginExpired"],
    ["github_pkce_required", "githubLoginUpdateRequired"],
    ["github_rate_limited", "githubLoginRateLimited"],
    ["github_authorization_denied", "githubLoginDenied"],
    ["unexpected", "githubLoginCompleteFailed"],
  ])("shows the actionable GitHub message for %s", async (error, key) => {
    const messages = require("./_locales/en/messages.json");
    chrome.i18n.getMessage = (name) => messages[name]?.message || "";
    const alert = jest.spyOn(window, "alert").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});
    chrome.runtime.sendMessage.mockImplementation((request, callback) => callback({ success: false, error }));
    document.getElementById("github-login-btn").click();
    await flushPromises();
    expect(alert).toHaveBeenCalledWith(messages[key].message);
  });

  function revoke() {
    consent = false;
    removeConsent();
  }

  function expectLoggedOut() {
    expect(document.getElementById("patreon-logged-in").style.display).toBe("none");
    expect(document.getElementById("patreon-user-avatar").hasAttribute("src")).toBe(false);
  }

  function expectMembershipOffers(visible) {
    const offers = document.querySelectorAll("#patreon-logged-out .memberships-link, #paid-features-why");
    expect([...offers].map(({ hidden }) => hidden)).toEqual([!visible, !visible]);
  }

  function expectSignInEnded() {
    expect(document.getElementById("patreon-logged-out").style.display).toBe("none");
    expect(document.getElementById("patreon-user-name").textContent).toBe(cachedUser.fullName);
    expect(document.getElementById("sign-in-ended").hidden).toBe(false);
    expect(document.getElementById("patreon-tier").hidden).toBe(true);
    expect(document.getElementById("membership-refresh").hidden).toBe(true);
    expect(document.getElementById("membership-join").hidden).toBe(true);
  }

  function expectPremiumVisibilityLabel(hasPremiumAnalytics) {
    const messages = require("./_locales/en/messages.json");
    const messageKey = hasPremiumAnalytics ? "hidePremiumAnalytics" : "hidePremiumTeaser";
    const label = document.getElementById("hide_premium_teaser").closest("label");
    expect(label.querySelector(".switchLabel").textContent).toBe(messages[messageKey].message);
    expect(label.dataset.hover).toBe(messages[`${messageKey}Hover`].message);
  }

  function localizeMembershipLabels() {
    const messages = require("./_locales/en/messages.json");
    chrome.i18n.getMessage = (key) => messages[key]?.message || "";
  }

  test.each([
    ["premium", true, true],
    ["supporter", true, false],
    ["commenter", true, false],
    ["none", true, false],
    ["premium", false, false],
    ["premium", undefined, false],
    ["premium", "true", false],
  ])(
    "uses the matching visibility label for cached %s membership with active=%s",
    async (membershipTier, active, premium) => {
      localizeMembershipLabels();
      fetch.mockReturnValue(new Promise(() => {}));
      await readCachedSession({
        patreonUser: { ...cachedUser, membershipTier, hasActiveMembership: active },
        patreonSessionToken: "test-token",
      });
      expectPremiumVisibilityLabel(premium);
    },
  );

  test.each([
    ["supporter", true, { valid: true, membershipTier: "premium" }, true],
    ["premium", true, { valid: true, membershipTier: "supporter" }, false],
    ["premium", false, { valid: true, membershipTier: "premium" }, true],
    ["premium", true, { valid: false, failureReason: "membershipinactive", membershipTier: "premium" }, false],
  ])(
    "updates the visibility label after verifying cached %s membership with active=%s",
    async (membershipTier, active, verification, premium) => {
      localizeMembershipLabels();
      fetch.mockResolvedValue(verificationResponse(verification));
      chrome.runtime.sendMessage.mockImplementation((request, callback) => callback?.({ success: true }));
      document.getElementById("hide_premium_teaser").click();
      expect(chrome.storage.sync.set).toHaveBeenCalledWith({ hidePremiumTeaser: true });
      await readCachedSession({
        patreonUser: { ...cachedUser, membershipTier, hasActiveMembership: active },
        patreonSessionToken: "test-token",
      });
      await flushPromises();
      expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(
        {
          message: "patreon_membership_verified",
          sessionToken: "test-token",
          active: verification.valid,
          membershipTier: verification.membershipTier,
        },
        expect.any(Function),
      );
      expect(chrome.storage.sync.set).toHaveBeenCalledTimes(1);
      await readCachedSession({
        patreonUser: {
          ...cachedUser,
          membershipTier: verification.membershipTier,
          hasActiveMembership: verification.valid,
        },
        patreonSessionToken: "test-token",
      });
      expectPremiumVisibilityLabel(premium);
      expect(document.getElementById("hide_premium_teaser").checked).toBe(true);
    },
  );

  test.each([
    ["invalid", "patreon_session_invalid"],
    ["unverifiable", "patreon_session_invalid"],
    ["expired", "patreon_session_expired"],
    ["legacyformat", "patreon_session_expired"],
  ])("asks the background to handle verification reason %s", async (failureReason, message) => {
    fetch.mockResolvedValue(verificationResponse({ valid: false, failureReason }));
    chrome.runtime.sendMessage.mockImplementation((request, callback) => callback?.({ success: true }));

    await readCachedSession({ patreonUser: cachedUser, patreonSessionToken: "test-token" });
    await flushPromises();

    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(
      { message, sessionToken: "test-token" },
      expect.any(Function),
    );
    expect(chrome.storage.sync.remove).not.toHaveBeenCalled();
    await readCachedSession({
      patreonAuthenticated: false,
      patreonUser: cachedUser,
      patreonSessionToken: "test-token",
    });
    expectSignInEnded();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test.each([
    { valid: true, membershipTier: "premium" },
    { valid: false, failureReason: "membershipinactive" },
    { valid: false, failureReason: "invalid" },
    { valid: false, failureReason: "unverifiable" },
  ])("rereads the latest account after stale verification %j", async (verification) => {
    fetch.mockResolvedValueOnce(verificationResponse(verification));
    chrome.runtime.sendMessage.mockImplementation((request, callback) => callback?.({ success: true }));

    await readCachedSession({ patreonUser: cachedUser, patreonSessionToken: "old-token" });
    await flushPromises();
    await readCachedSession({ patreonUser: { ...cachedUser, fullName: "New User" }, patreonSessionToken: "new-token" });
    await flushPromises();

    expect(document.getElementById("patreon-user-name").textContent).toBe("New User");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(chrome.runtime.sendMessage).toHaveBeenCalledTimes(1);
    expect(chrome.storage.sync.set).not.toHaveBeenCalled();
    expect(chrome.storage.sync.remove).not.toHaveBeenCalled();
  });

  test.each([401, 429, 500, 503])("keeps the account when verification returns HTTP %s", async (status) => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    fetch.mockResolvedValue(verificationResponse({ valid: false, failureReason: "invalid" }, status));

    await readCachedSession({ patreonUser: cachedUser, patreonSessionToken: "test-token" });
    await flushPromises();

    expect(document.getElementById("patreon-user-name").textContent).toBe(cachedUser.fullName);
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    expect(chrome.storage.sync.remove).not.toHaveBeenCalled();
  });

  test.each([{ failureReason: "unverifiable" }, { valid: false }, { valid: false, failureReason: "unknown" }])(
    "keeps the account when verification returns unrecognized data %j",
    async (data) => {
      jest.spyOn(console, "warn").mockImplementation(() => {});
      fetch.mockResolvedValue(verificationResponse(data));

      await readCachedSession({ patreonUser: cachedUser, patreonSessionToken: "test-token" });
      await flushPromises();

      expect(document.getElementById("patreon-user-name").textContent).toBe(cachedUser.fullName);
      expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
      expect(chrome.storage.sync.remove).not.toHaveBeenCalled();
    },
  );

  test("rechecks an ended sign-in and restores the account when it is valid again", async () => {
    const saved = { patreonAuthenticated: false, patreonUser: cachedUser, patreonSessionToken: "test-token" };
    let finishVerify;
    fetch.mockReturnValue(new Promise((resolve) => (finishVerify = resolve)));
    chrome.runtime.sendMessage.mockImplementation((request, callback) => callback?.({ success: true }));

    await readCachedSession(saved);
    await flushPromises();
    expectSignInEnded();
    expect(fetch).toHaveBeenCalledTimes(1);

    finishVerify(verificationResponse({ valid: true, membershipTier: "premium" }));
    await flushPromises();
    expectSignInEnded();
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(
      { message: "patreon_membership_verified", sessionToken: "test-token", active: true, membershipTier: "premium" },
      expect.any(Function),
    );

    await readCachedSession({ ...saved, patreonAuthenticated: true });
    expect(document.getElementById("patreon-user-name").textContent).toBe(cachedUser.fullName);
    expect(document.getElementById("sign-in-ended").hidden).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test("keeps offering the sign-in when verification returns HTTP 503", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    fetch.mockResolvedValue(verificationResponse({ valid: false, failureReason: "invalid" }, 503));

    await readCachedSession({
      patreonAuthenticated: false,
      patreonUser: cachedUser,
      patreonSessionToken: "test-token",
    });
    await flushPromises();

    expectSignInEnded();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    expect(chrome.storage.sync.remove).not.toHaveBeenCalled();
  });

  test("an open account page follows a sign-out and an ended sign-in from another browser", async () => {
    fetch.mockReturnValue(new Promise(() => {}));
    const account = { patreonAuthenticated: true, patreonUser: cachedUser, patreonSessionToken: "test-token" };
    const notify = (changes, area) =>
      chrome.storage.onChanged.addListener.mock.calls.forEach(([listener]) => listener(changes, area));
    await readCachedSession(account);
    expect(document.getElementById("patreon-logged-in").style.display).toBe("block");

    notify({ patreonAuthenticated: { oldValue: true, newValue: false } }, "sync");
    await readCachedSession({ ...account, patreonAuthenticated: false });
    expectSignInEnded();

    notify({ patreonUser: { oldValue: cachedUser } }, "sync");
    await readCachedSession({});
    expectLoggedOut();
    expect(document.getElementById("patreon-logged-out").style.display).toBe("block");
    expect(fetch).toHaveBeenCalledTimes(1);

    const reads = chrome.storage.sync.get.mock.calls.length;
    notify({ colorTheme: { newValue: "neon" } }, "sync");
    notify({ patreonUser: { newValue: cachedUser } }, "local");
    expect(chrome.storage.sync.get).toHaveBeenCalledTimes(reads);
  });

  test("lets a member with an ended sign-in log out", async () => {
    fetch.mockReturnValue(new Promise(() => {}));
    await readCachedSession({
      patreonAuthenticated: false,
      patreonUser: cachedUser,
      patreonSessionToken: "test-token",
    });

    expectSignInEnded();
    document.getElementById("patreon-logout-btn").click();
    expectLoggedOut();
    expect(chrome.storage.sync.remove).toHaveBeenCalledWith([
      "patreonAuthenticated",
      "patreonUser",
      "patreonSessionToken",
    ]);
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({ message: "patreon_logout" });
  });

  test("keeps the raw-count visibility label for logged-out users", async () => {
    localizeMembershipLabels();
    await readCachedSession({});
    expectPremiumVisibilityLabel(false);
  });

  test.each([
    [undefined, "patreon_oauth_login"],
    ["github", "github_oauth_login"],
  ])("signs in again with the provider %s in one click", async (authProvider, message) => {
    fetch.mockReturnValue(new Promise(() => {}));
    const user = { ...cachedUser, authProvider };
    await readCachedSession({ patreonAuthenticated: false, patreonUser: user, patreonSessionToken: "test-token" });
    chrome.runtime.sendMessage.mockImplementation((request, callback) => callback({ success: true, user }));
    document.getElementById("sign-in-again-btn").click();
    await flushPromises();
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({ message }, expect.any(Function));
    expect(document.getElementById("sign-in-ended").hidden).toBe(true);
  });

  test.each([
    ["none", false, undefined, true, true],
    ["supporter", true, undefined, true, false],
    ["commenter", true, undefined, true, false],
    ["premium", true, undefined, false, false],
    ["premium", true, "github", false, false],
  ])(
    "for %s with active=%s and provider=%s offers a membership check=%s and a join link=%s",
    async (membershipTier, hasActiveMembership, authProvider, canRefresh, canJoin) => {
      fetch.mockReturnValue(new Promise(() => {}));
      const user = { ...cachedUser, membershipTier, hasActiveMembership, authProvider };
      await readCachedSession({ patreonAuthenticated: true, patreonUser: user, patreonSessionToken: "test-token" });
      expect(document.getElementById("membership-refresh").hidden).toBe(!canRefresh);
      expect(document.getElementById("membership-join").hidden).toBe(!canJoin);
      expect(document.getElementById("sign-in-ended").hidden).toBe(true);
    },
  );

  test("checks the membership again without signing out and shows the new tier", async () => {
    localizeMembershipLabels();
    fetch.mockReturnValue(new Promise(() => {}));
    const user = { ...cachedUser, membershipTier: "commenter", hasActiveMembership: true };
    await readCachedSession({ patreonAuthenticated: true, patreonUser: user, patreonSessionToken: "test-token" });
    chrome.runtime.sendMessage.mockImplementation((request, callback) =>
      callback({ success: true, user: { ...user, membershipTier: "premium" } }),
    );
    document.getElementById("membership-refresh-btn").click();
    await flushPromises();
    expect(chrome.runtime.sendMessage.mock.calls.map(([request]) => request)).toEqual([
      { message: "patreon_oauth_login" },
    ]);
    expect(chrome.storage.sync.remove).not.toHaveBeenCalled();
    expect(document.getElementById("patreon-tier").textContent).toBe("Premium Supporter");
    expect(document.getElementById("membership-refresh").hidden).toBe(true);
  });

  test.each([
    [false, "sign-in-again-btn"],
    [true, "membership-refresh-btn"],
  ])("a page link focuses the matching account action with authenticated=%s", async (patreonAuthenticated, id) => {
    window.location.hash = "#sign-in-again";
    fetch.mockReturnValue(new Promise(() => {}));
    const focus = jest.spyOn(document.getElementById(id), "focus");
    await readCachedSession({ patreonAuthenticated, patreonUser: cachedUser, patreonSessionToken: "test-token" });
    expect(focus).toHaveBeenCalledTimes(1);
  });

  test.each(["patreon-login-btn", "github-login-btn"])(
    "updates the visibility label after %s and restores it on logout",
    async (button) => {
      localizeMembershipLabels();
      chrome.runtime.sendMessage.mockImplementation((request, callback) =>
        callback?.({ success: true, user: { ...cachedUser, membershipTier: "premium", hasActiveMembership: true } }),
      );
      document.getElementById(button).click();
      await flushPromises();
      expectPremiumVisibilityLabel(true);
      document.getElementById("patreon-logout-btn").click();
      expectPremiumVisibilityLabel(false);
    },
  );

  test.each([[], undefined])(
    "retains cached startup sessions without verifying or displaying account data: %j",
    async (granted) => {
      chrome.permissions.getAll.mockResolvedValue({ permissions: ["identity"], data_collection: granted });
      readCachedSession({ patreonUser: cachedUser, patreonSessionToken: "test-token" });
      await flushPromises();
      expect(fetch).not.toHaveBeenCalled();
      expect(chrome.storage.sync.remove).not.toHaveBeenCalled();
      expect(chrome.storage.sync.set).not.toHaveBeenCalled();
      expectLoggedOut();
    },
  );

  test("keeps the saved session when personally identifying information is absent", async () => {
    chrome.permissions.getAll.mockResolvedValue({ data_collection: ["authenticationInfo"] });
    readCachedSession({ patreonUser: cachedUser, patreonSessionToken: "test-token" });
    await flushPromises();
    expect(fetch).not.toHaveBeenCalled();
    expect(chrome.storage.sync.remove).not.toHaveBeenCalled();
    expectLoggedOut();
    expectMembershipOffers(false);
  });

  test("offers memberships when no account is saved", async () => {
    await readCachedSession({});
    expectLoggedOut();
    expectMembershipOffers(true);
  });

  test("hides account features on PII revocation without deleting the saved session", async () => {
    fetch.mockReturnValue(new Promise(() => {}));
    readCachedSession({ patreonUser: cachedUser, patreonSessionToken: "test-token" });
    await flushPromises();
    expect(document.getElementById("patreon-logged-in").style.display).toBe("block");
    chrome.permissions.getAll.mockResolvedValue({ data_collection: ["authenticationInfo"] });
    removeConsent(["personallyIdentifyingInfo"]);
    await flushPromises();
    expect(chrome.storage.sync.remove).not.toHaveBeenCalled();
    expectLoggedOut();
    expectMembershipOffers(false);
  });

  test("clears saved account data on authenticationInfo revocation", () => {
    removeConsent(["authenticationInfo"]);
    expect(chrome.storage.sync.remove).toHaveBeenCalledWith([
      "patreonAuthenticated",
      "patreonUser",
      "patreonSessionToken",
    ]);
    expectLoggedOut();
  });

  test("restores the saved account view when PII is granted again", async () => {
    const saved = { patreonUser: cachedUser, patreonSessionToken: "test-token" };
    chrome.permissions.getAll.mockResolvedValue({ data_collection: ["authenticationInfo"] });
    readCachedSession(saved);
    await flushPromises();
    expectLoggedOut();
    fetch.mockReturnValue(new Promise(() => {}));
    chrome.permissions.getAll.mockResolvedValue({
      data_collection: ["authenticationInfo", "personallyIdentifyingInfo"],
    });
    const readsBeforeGrant = chrome.storage.sync.get.mock.calls.length;
    addConsent(["personallyIdentifyingInfo"]);
    expect(chrome.storage.sync.get.mock.calls.length).toBe(readsBeforeGrant + 1);
    readCachedSession(saved);
    await flushPromises();
    expect(document.getElementById("patreon-logged-in").style.display).toBe("block");
    expect(chrome.storage.sync.remove).not.toHaveBeenCalled();
  });

  test.each(["patreon-login-btn", "github-login-btn"])(
    "does not start %s when Firefox denies authentication consent",
    async (button) => {
      consent = false;
      jest.spyOn(window, "alert").mockImplementation(() => {});
      document.getElementById(button).click();
      expect(chrome.permissions.request).toHaveBeenCalledWith({
        data_collection: ["authenticationInfo", "personallyIdentifyingInfo"],
      });
      await flushPromises();
      expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  test.each(["patreon-login-btn", "github-login-btn"])(
    "does not start %s after a request succeeds without a recorded grant",
    async (button) => {
      chrome.permissions.getAll.mockResolvedValue({ permissions: ["identity"], data_collection: [] });
      jest.spyOn(window, "alert").mockImplementation(() => {});
      document.getElementById(button).click();
      await flushPromises();
      expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  test.each(["patreon", "github"])(
    "a page opened for %s sign-in shows the counts card only after signing in",
    async (provider) => {
      const button = `${provider}-login-btn`;
      jest.resetModules();
      window.location.hash = button;
      document.documentElement.innerHTML = fs.readFileSync(path.join(__dirname, "popup.html"), "utf8");
      require("./popup");
      await flushPromises();
      const card = document.getElementById("ryd-counts-consent");
      expect(card.hidden).toBe(true);
      expect(document.body.classList.contains("ryd-counts-consent-open")).toBe(false);

      chrome.runtime.sendMessage.mockImplementation((request, callback) => {
        if (request.message === `${provider}_oauth_login`) callback({ success: true, user: cachedUser });
      });
      document.getElementById(button).click();
      await flushPromises();
      await flushPromises();
      expect(document.getElementById("patreon-logged-in").style.display).toBe("block");
      expect(card.hidden).toBe(false);
    },
  );

  test.each(["patreon", "github"])("continues %s sign-in when the grant emits onAdded", async (provider) => {
    chrome.permissions.request.mockImplementation(() => {
      addConsent(["authenticationInfo", "personallyIdentifyingInfo"]);
      return Promise.resolve(true);
    });
    document.getElementById(`${provider}-login-btn`).click();
    await flushPromises();
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(
      { message: `${provider}_oauth_login` },
      expect.any(Function),
    );
  });

  test.each(["patreon-login-btn", "github-login-btn"])(
    "moves missing %s consent out of the toolbar before requesting permission",
    async (button) => {
      consent = false;
      chrome.extension.getViews.mockReturnValue([window]);
      const close = jest.spyOn(window, "close").mockImplementation(() => {});
      let opened;
      chrome.tabs.create.mockImplementation(() => new Promise((resolve) => (opened = resolve)));
      document.getElementById(button).click();
      document.getElementById(button).click();
      await flushPromises();
      expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
      expect(chrome.tabs.create).toHaveBeenCalledWith({
        url: `moz-extension://fixture/popup.html#${button}`,
        active: true,
      });
      expect(chrome.permissions.request).not.toHaveBeenCalled();
      expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
      expect(close).not.toHaveBeenCalled();
      opened({ id: 9 });
      await flushPromises();
      expect(close).toHaveBeenCalledTimes(1);
    },
  );

  test.each([
    ["patreon", true, null],
    ["patreon", false, null],
    ["github", true, null],
    ["github", false, null],
    ["patreon", false, "sign-in-again"],
  ])("%s sign-in names the data first when Firefox would not ask, toolbar %s", async (provider, toolbar, page) => {
    window.history.replaceState(null, "", page ? `/#${page}` : "/");
    chrome.tabs.update = jest.fn(async () => ({}));
    const replacePage = spyOnPageReplace();
    const saved = {};
    chrome.storage.local = {
      ...chrome.storage.local,
      get: jest.fn(async () => ({ ...saved })),
      set: jest.fn(async (values) => Object.assign(saved, values)),
    };
    chrome.permissions.getAll.mockResolvedValue({ permissions: ["identity"] });
    chrome.permissions.request.mockResolvedValue(true);
    chrome.extension.getViews.mockReturnValue(toolbar ? [window] : []);
    const close = jest.spyOn(window, "close").mockImplementation(() => {});
    await require("./src/core-data-consent").hasFeaturePermission("account");
    document.getElementById(`${provider}-login-btn`).click();
    await flushPromises();
    const url = `moz-extension://fixture/consent.html?feature=account&return=${page ?? `${provider}-login-btn`}`;
    expect(chrome.tabs.create.mock.calls).toEqual(toolbar ? [[{ url, active: true }]] : []);
    expect(replacePage.mock.calls).toEqual(toolbar ? [] : [[url]]);
    expect(chrome.tabs.update).not.toHaveBeenCalled();
    window.history.replaceState(null, "", "/");
    expect(chrome.permissions.request).not.toHaveBeenCalled();
    expect(chrome.storage.local.set).not.toHaveBeenCalled();
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(toolbar ? 1 : 0);

    saved.rydUnlistedDataGrants = ["authenticationInfo", "personallyIdentifyingInfo"];
    document.getElementById(`${provider}-login-btn`).click();
    await flushPromises();
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(
      { message: `${provider}_oauth_login` },
      expect.any(Function),
    );
  });

  test.each(["patreon", "github"])("keeps already-granted %s toolbar login in the existing flow", async (provider) => {
    chrome.extension.getViews.mockReturnValue([window]);
    document.getElementById(`${provider}-login-btn`).click();
    await flushPromises();
    expect(chrome.tabs.create).not.toHaveBeenCalled();
    expect(chrome.permissions.request).not.toHaveBeenCalled();
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith(
      { message: `${provider}_oauth_login` },
      expect.any(Function),
    );
  });

  test("failed consent-tab opening leaves the toolbar open and can be retried", async () => {
    consent = false;
    chrome.extension.getViews.mockReturnValue([window]);
    chrome.tabs.create.mockRejectedValueOnce(new Error("Tab could not open"));
    const close = jest.spyOn(window, "close").mockImplementation(() => {});
    const alert = jest.spyOn(window, "alert").mockImplementation(() => {});
    document.getElementById("github-login-btn").click();
    await flushPromises();
    expect(alert).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
    document.getElementById("github-login-btn").click();
    await flushPromises();
    expect(chrome.tabs.create).toHaveBeenCalledTimes(2);
    expect(close).toHaveBeenCalledTimes(1);
    expect(chrome.permissions.request).not.toHaveBeenCalled();
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
  });

  test.each(["revocation", "logout"])(
    "does not open a consent tab after %s during its permission query",
    async (event) => {
      chrome.extension.getViews.mockReturnValue([window]);
      let resolvePermission;
      chrome.permissions.getAll.mockImplementationOnce(() => new Promise((resolve) => (resolvePermission = resolve)));
      document.getElementById("patreon-login-btn").click();
      if (event === "revocation") revoke();
      else document.getElementById("patreon-logout-btn").click();
      chrome.runtime.sendMessage.mockClear();
      resolvePermission({ data_collection: [] });
      await flushPromises();
      expect(chrome.tabs.create).not.toHaveBeenCalled();
      expect(chrome.permissions.request).not.toHaveBeenCalled();
      expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    },
  );

  test("does not verify or show a cached session whose storage read completes after revocation", async () => {
    revoke();
    readCachedSession({ patreonUser: cachedUser, patreonSessionToken: "test-token" });
    await flushPromises();
    expect(fetch).not.toHaveBeenCalled();
    expectLoggedOut();
  });

  test("does not restore an account when authentication consent is removed during the final account-permission query", async () => {
    let resolvePermission;
    fetch.mockResolvedValue({
      ok: true,
      json: async () => {
        chrome.permissions.getAll.mockImplementationOnce(() => new Promise((resolve) => (resolvePermission = resolve)));
        return { valid: true, membershipTier: "premium" };
      },
    });
    readCachedSession({ patreonUser: cachedUser, patreonSessionToken: "test-token" });
    await flushPromises();
    expect(typeof resolvePermission).toBe("function");

    revoke();
    resolvePermission({ data_collection: ["authenticationInfo", "personallyIdentifyingInfo"] });
    await flushPromises();

    expect(chrome.storage.sync.set).not.toHaveBeenCalled();
    expect(chrome.storage.sync.remove).toHaveBeenCalledWith([
      "patreonAuthenticated",
      "patreonUser",
      "patreonSessionToken",
    ]);
    expectLoggedOut();
  });

  test.each(["revocation", "logout"])(
    "does not restore an account or avatar from verification after %s",
    async (event) => {
      let resolveVerify;
      fetch.mockReturnValue(new Promise((resolve) => (resolveVerify = resolve)));
      readCachedSession({ patreonUser: cachedUser, patreonSessionToken: "test-token" });
      await flushPromises();
      expect(fetch).toHaveBeenCalledTimes(1);
      if (event === "revocation") revoke();
      else document.getElementById("patreon-logout-btn").click();
      resolveVerify(verificationResponse({ valid: true, membershipTier: "premium" }));
      await flushPromises();
      expect(chrome.storage.sync.set).not.toHaveBeenCalled();
      expectLoggedOut();
    },
  );

  test.each(["patreon-login-btn", "github-login-btn"])(
    "ignores a successful %s callback after revocation",
    async (button) => {
      let loginComplete;
      chrome.runtime.sendMessage.mockImplementation((request, callback) => (loginComplete = callback));
      document.getElementById(button).click();
      await flushPromises();
      expect(typeof loginComplete).toBe("function");
      revoke();
      loginComplete({ success: true, user: cachedUser });
      await flushPromises();
      expectLoggedOut();
    },
  );
});

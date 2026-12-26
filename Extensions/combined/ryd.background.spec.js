jest.mock("../common/vote-client", () => ({ createVoteClient: jest.fn() }));
jest.mock("./src/core-data-consent", () => ({
  ...jest.requireActual("./src/core-data-consent"),
  hasFeaturePermission: jest.fn(),
  fetchWithFeatureConsent: (feature, input, options, fetchImpl = fetch) => fetchImpl(input, options),
  fetchWithCoreConsent: (...args) => fetch(...args),
  coreConsentError: () => new Error("Data consent required"),
}));

const normalSender = { id: "extension-id", tab: { id: 1, incognito: false, windowId: 1 } };
const popupSender = { ...normalSender, url: "moz-extension://fixture/popup.html" };
const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));
const emitStorageChange = (...change) =>
  chrome.storage.onChanged.addListener.mock.calls.forEach(([listener]) => listener(...change));
const startData = () => {
  const loginUrl = fetch.mock.calls.filter(([url]) => url.includes("/github/login?")).at(-1)?.[0];
  const params = new URLSearchParams({
    state: "test",
    redirect_uri: "https://extension.example/callback",
    code_challenge: loginUrl ? new URL(loginUrl).searchParams.get("codeChallenge") : "unused",
    code_challenge_method: "S256",
  });
  return {
    authUrl: `https://github.com/login/oauth/authorize?${params}`,
    state: "test",
    redirectUri: "https://extension.example/callback",
  };
};
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => (resolve = done));
  return { promise, resolve };
};

describe("background account consent lifecycle", () => {
  let messageListener;
  let removeConsent;
  let addConsent;
  let consent;
  let originalCrypto;

  beforeEach(() => {
    jest.resetModules();
    const permissionRemovedListeners = new Set();
    const permissionAddedListeners = new Set();
    addConsent = (...categories) =>
      [...permissionAddedListeners].forEach((listener) => listener({ data_collection: categories }));
    const messageListeners = new Set();
    messageListener = (...args) => {
      for (const listener of [...messageListeners]) listener(...args);
    };
    consent = true;
    require("./src/core-data-consent").hasFeaturePermission.mockImplementation(async (feature) => {
      const granted = (await chrome.permissions.getAll()).data_collection;
      return require("./src/core-data-consent").FEATURE_DATA_PERMISSIONS[feature]?.every((value) =>
        granted?.includes(value),
      );
    });
    originalCrypto = Object.getOwnPropertyDescriptor(globalThis, "crypto");
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: {
        getRandomValues: (bytes) => bytes.fill(1),
        subtle: {
          digest: async (algorithm, bytes) => require("node:crypto").createHash("sha256").update(bytes).digest(),
        },
      },
    });
    require("../common/vote-client").createVoteClient.mockReturnValue({
      ensureRegistered: jest.fn().mockResolvedValue({}),
      getRegisteredUser: jest.fn().mockResolvedValue(null),
      submitVote: jest.fn().mockResolvedValue(true),
    });
    global.__RYD_LIVE_TEST_BUILD__ = false;
    global.chrome = {
      runtime: {
        id: "extension-id",
        getURL: (path) => "moz-extension://fixture/" + path,
        getManifest: () => require("./manifest-firefox.json"),
        onMessage: {
          addListener: (listener) => messageListeners.add(listener),
          removeListener: (listener) => messageListeners.delete(listener),
        },
        onInstalled: { addListener: jest.fn() },
      },
      permissions: {
        getAll: jest.fn(() =>
          Promise.resolve({
            data_collection: consent
              ? ["browsingActivity", "authenticationInfo", "personallyIdentifyingInfo", "websiteActivity"]
              : [],
          }),
        ),
        contains: jest.fn().mockResolvedValue(true),
        onAdded: {
          addListener: (listener) => permissionAddedListeners.add(listener),
          removeListener: (listener) => permissionAddedListeners.delete(listener),
        },
        onRemoved: {
          addListener: (listener) => {
            permissionRemovedListeners.add(listener);
            removeConsent = (category = "authenticationInfo") =>
              [...permissionRemovedListeners].forEach((listener) => listener({ data_collection: [category] }));
          },
          removeListener: (listener) => permissionRemovedListeners.delete(listener),
        },
      },
      identity: {
        getRedirectURL: () => "https://extension.example/callback",
        launchWebAuthFlow: jest.fn(() => Promise.resolve("https://extension.example/callback?code=test&state=test")),
      },
      browserAction: { openPopup: jest.fn().mockResolvedValue(undefined), setIcon: jest.fn(), setTitle: jest.fn() },
      i18n: { getMessage: (key) => key },
      storage: {
        sync: {
          get: jest.fn((keys, callback) => {
            if (Array.isArray(keys) && keys.includes("patreonUser")) callback({});
          }),
          set: jest.fn((data, callback) => callback?.()),
          remove: jest.fn((keys, callback) => callback?.()),
        },
        onChanged: { addListener: jest.fn() },
      },
      tabs: {
        get: jest.fn(async () => ({
          id: 9,
          url: "moz-extension://fixture/consent.html?feature=voteOptIn",
          incognito: false,
          windowId: 4,
        })),
        create: jest.fn(async () => ({ id: 9 })),
        reload: jest.fn(async () => {}),
        update: jest.fn(async () => ({ id: 9 })),
        query: jest.fn((query, callback) =>
          callback([{ id: 1, url: "https://www.youtube.com/watch?v=video123456", incognito: false }]),
        ),
        sendMessage: jest.fn(),
      },
      windows: { update: jest.fn().mockResolvedValue({}) },
    };
    global.browser = global.chrome;
    global.fetch = jest.fn();
    jest.spyOn(console, "error").mockImplementation(() => {});
    require("./ryd.background");
  });

  afterEach(() => {
    if (originalCrypto) Object.defineProperty(globalThis, "crypto", originalCrypto);
    else delete globalThis.crypto;
    jest.restoreAllMocks();
    delete global.chrome;
    delete global.browser;
    delete global.fetch;
    delete global.__RYD_LIVE_TEST_BUILD__;
  });

  function revoke() {
    consent = false;
    removeConsent();
  }

  test.each(["patreon_oauth_login", "github_oauth_login"])(
    "%s shows Premium/raw counts after saving the account without changing its display mode",
    async (message) => {
      const stored = { hidePremiumTeaser: true, premiumAnalyticsView: "hidden" };
      const user = { fullName: "Test", hasActiveMembership: true, membershipTier: "premium" };
      chrome.storage.sync.set.mockImplementation((data, callback) => {
        Object.assign(stored, data);
        callback?.();
      });
      fetch.mockResolvedValueOnce({ ok: true, json: async () => startData() }).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, user, sessionToken: "test-token" }),
      });
      const response = jest.fn(() => {
        expect(stored.hidePremiumTeaser).toBe(false);
      });

      messageListener({ message }, normalSender, response);
      await flushPromises();

      expect(response).toHaveBeenCalledWith({ success: true, user });
      expect(chrome.storage.sync.set).toHaveBeenNthCalledWith(
        1,
        { patreonAuthenticated: true, patreonUser: user, patreonSessionToken: "test-token" },
        expect.any(Function),
      );
      expect(chrome.storage.sync.set).toHaveBeenNthCalledWith(2, { hidePremiumTeaser: false }, expect.any(Function));
      expect(stored.premiumAnalyticsView).toBe("hidden");
    },
  );

  test.each(["patreon_oauth_login", "github_oauth_login"])(
    "%s leaves the visibility preference unchanged if OAuth is cancelled or fails",
    async (message) => {
      fetch.mockResolvedValueOnce({ ok: true, json: async () => startData() });
      chrome.identity.launchWebAuthFlow.mockRejectedValue(new Error("User cancelled"));
      const response = jest.fn();
      messageListener({ message }, normalSender, response);
      await flushPromises();
      expect(response).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
      expect(chrome.storage.sync.set).not.toHaveBeenCalled();
    },
  );

  test.each(["patreon_oauth_login", "github_oauth_login"])(
    "%s leaves visibility unchanged if saving the account fails",
    async (message) => {
      chrome.storage.sync.set.mockImplementation((data, callback) => {
        chrome.runtime.lastError = { message: "Storage unavailable" };
        callback();
        delete chrome.runtime.lastError;
      });
      fetch.mockResolvedValueOnce({ ok: true, json: async () => startData() }).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, user: { fullName: "Test" }, sessionToken: "test-token" }),
      });
      const response = jest.fn();
      messageListener({ message }, normalSender, response);
      await flushPromises();
      expect(response).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
      expect(chrome.storage.sync.set).toHaveBeenCalledTimes(1);
      expect(chrome.storage.sync.set).not.toHaveBeenCalledWith(
        expect.objectContaining({ hidePremiumTeaser: false }),
        expect.any(Function),
      );
    },
  );

  test.each(["patreon_oauth_login", "github_oauth_login"])(
    "%s and logout broadcast only to parsed YouTube hostnames",
    async (message) => {
      const youtubeUrls = [
        "https://youtube.com/watch?v=test",
        "https://www.youtube.com/watch?v=test",
        "https://m.youtube.com/watch?v=test",
        "https://music.youtube.com/",
        "https://studio.youtube.com/",
        "https://nested.subdomain.youtube.com/",
        "https://WWW.YOUTUBE.COM/watch?v=test",
        "http://www.youtube.com/watch?v=test",
        "https://www.youtube.com:8443/watch?v=test",
      ];
      const otherUrls = [
        undefined,
        null,
        "",
        "not a URL",
        "youtube.com/watch?v=test",
        "//www.youtube.com/watch?v=test",
        "https://[youtube.com/",
        "https://youtube.com:invalid/",
        "https://example.com/",
        "https://notyoutube.com/",
        "https://youtube.com.example.com/",
        "https://www.youtube.com.example.com/",
        "https://youtube.com@example.com/",
        "https://example.com/youtube.com/watch",
        "https://example.com/?ref=youtube.com",
        "https://example.com/#youtube.com",
        "https://returnyoutubedislikeapi.com/?ref=youtube.com",
        "about:blank#youtube.com",
        "data:text/plain,youtube.com",
        "blob:https://www.youtube.com/test",
      ];
      const youtubeTabs = youtubeUrls.map((url, id) => ({ id, url, incognito: false }));
      const otherTabs = otherUrls.map((url, index) => ({ id: youtubeTabs.length + index, url }));
      chrome.tabs.query.mockImplementation((query, callback) => callback([...otherTabs, ...youtubeTabs]));
      const user = { fullName: "Test" };
      fetch.mockResolvedValueOnce({ ok: true, json: async () => startData() }).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, user, sessionToken: "test-token" }),
      });
      const response = jest.fn();
      const statusMessages = () =>
        chrome.tabs.sendMessage.mock.calls.filter(([, payload]) => payload.message === "patreon_status_changed");

      messageListener({ message }, normalSender, response);
      await flushPromises();

      expect(response).toHaveBeenCalledWith({ success: true, user });
      expect(statusMessages()).toEqual(
        youtubeTabs.map(({ id }) => [
          id,
          { message: "patreon_status_changed", authenticated: true, user, sessionToken: "test-token" },
          expect.any(Function),
        ]),
      );

      chrome.tabs.sendMessage.mockClear();
      messageListener({ message: "patreon_logout" }, normalSender, jest.fn());
      await flushPromises();

      expect(statusMessages()).toEqual(
        youtubeTabs.map(({ id }) => [
          id,
          { message: "patreon_status_changed", authenticated: false, user: null, sessionToken: null },
          expect.any(Function),
        ]),
      );
    },
  );

  test.each(["logout", "revocation"])(
    "discards an authenticated broadcast when its tab query completes after %s",
    async (event) => {
      let completeQuery;
      chrome.tabs.query.mockImplementationOnce((query, callback) => {
        completeQuery = callback;
      });
      fetch.mockResolvedValueOnce({ ok: true, json: async () => startData() }).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, user: { fullName: "Test" }, sessionToken: "test-token" }),
      });
      messageListener({ message: "patreon_oauth_login" }, normalSender, jest.fn());
      await flushPromises();
      expect(completeQuery).toEqual(expect.any(Function));

      if (event === "revocation") revoke();
      else messageListener({ message: "patreon_logout" }, normalSender, jest.fn());
      await flushPromises();
      const callsBeforeCompletion = chrome.tabs.sendMessage.mock.calls.slice();

      completeQuery([{ id: 1, url: "https://www.youtube.com/watch?v=test", incognito: false }]);

      expect(chrome.tabs.sendMessage.mock.calls).toEqual(callsBeforeCompletion);
      expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(
        1,
        { message: "patreon_status_changed", authenticated: false, user: null, sessionToken: null },
        expect.any(Function),
      );
    },
  );

  test("does not register a voter when the background starts", async () => {
    await flushPromises();
    const voteClient = require("../common/vote-client").createVoteClient.mock.results[0].value;
    expect(voteClient.ensureRegistered).not.toHaveBeenCalled();
    expect(voteClient.submitVote).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(chrome.storage.sync.set).not.toHaveBeenCalled();
  });

  test.each([
    "send_vote",
    "register",
    "patreon_oauth_login",
    "github_oauth_login",
    "patreon_logout",
    "ryd_discussion",
    "set_state",
    "send_links",
    "ryd_open_tab",
    "ryd_open_consent",
  ])("private %s is rejected before shared work", async (message) => {
    const response = jest.fn();
    messageListener(
      {
        message,
        videoId: "abcdefghijk",
        vote: -1,
        videoIds: Array(20).fill("abcdefghijk"),
        url: "https://example.org/",
      },
      { ...normalSender, tab: { id: 2, incognito: true }, url: "moz-extension://fixture/consent.html" },
      response,
    );
    await flushPromises();
    expect(response).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        granted: false,
        error: expect.objectContaining({ code: "private_browsing" }),
      }),
    );
    const client = require("../common/vote-client").createVoteClient.mock.results[0].value;
    expect(client.ensureRegistered).not.toHaveBeenCalled();
    expect(client.getRegisteredUser).not.toHaveBeenCalled();
    expect(client.submitVote).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(chrome.storage.sync.set).not.toHaveBeenCalled();
    expect(chrome.storage.sync.remove).not.toHaveBeenCalled();
    expect(chrome.tabs.create).not.toHaveBeenCalled();
    expect(chrome.identity.launchWebAuthFlow).not.toHaveBeenCalled();
  });

  test("private tabs can read consent but receive no account broadcasts", async () => {
    chrome.tabs.query.mockImplementation((query, callback) =>
      callback([
        { id: 1, url: "https://www.youtube.com/watch?v=test", incognito: false },
        { id: 2, url: "https://www.youtube.com/watch?v=test", incognito: true },
      ]),
    );
    const response = jest.fn();
    const otherFeature = jest.fn();
    const privateSender = { id: "extension-id", tab: { incognito: true } };
    messageListener({ message: "ryd_has_feature_consent", feature: "counts" }, privateSender, response);
    messageListener({ message: "ryd_has_feature_consent", feature: "voting" }, privateSender, otherFeature);
    messageListener({ message: "patreon_logout" }, normalSender, jest.fn());
    await flushPromises();
    expect(response).toHaveBeenCalledWith({ granted: true });
    expect(otherFeature).toHaveBeenCalledWith(
      expect.objectContaining({ granted: false, error: expect.objectContaining({ code: "private_browsing" }) }),
    );
    const recipients = chrome.tabs.sendMessage.mock.calls
      .filter(([, payload]) => payload.message === "patreon_status_changed")
      .map(([id]) => id);
    expect(recipients).toEqual([1]);
  });

  test.each([-1, 0, 1])("submits vote %s through the client that registers on demand", async (vote) => {
    const response = jest.fn();
    messageListener(
      { message: "send_vote", videoId: "video123456", vote, playbackPosition: 95 },
      normalSender,
      response,
    );
    await flushPromises();
    const voteClient = require("../common/vote-client").createVoteClient.mock.results[0].value;
    expect(voteClient.submitVote).toHaveBeenCalledWith("video123456", vote, { playbackPosition: 95 });
    expect(response).toHaveBeenCalledWith({ success: true });
  });

  test("creates the vote client with this build's version and browser kind", () => {
    expect(require("../common/vote-client").createVoteClient).toHaveBeenCalledWith(
      expect.objectContaining({
        clientDetails: { clientVersion: require("./manifest-firefox.json").version, clientKind: "firefox" },
      }),
    );
  });

  test("the disable switch stops YouTube votes on Firefox even with the permission granted", async () => {
    const storageListener = emitStorageChange;
    storageListener({ disableVoteSubmission: { oldValue: false, newValue: true } }, "sync");
    const response = jest.fn();
    messageListener({ message: "send_vote", videoId: "video123456", vote: -1 }, normalSender, response);
    await flushPromises();
    const clients = require("../common/vote-client").createVoteClient.mock.results.map(({ value }) => value);
    expect(clients.flatMap((client) => client.submitVote.mock.calls)).toEqual([]);
    expect(response).toHaveBeenCalledWith({ success: false, error: "Vote submission is disabled." });
  });

  test.each([true, false])(
    "a waiting vote is not sent once vote sharing is switched off (Firefox: %s)",
    async (firefox) => {
      if (!firefox) chrome.runtime.getManifest = () => ({ manifest_version: 3, version: "4.1.0" });
      const { fetchImpl } = require("../common/vote-client").createVoteClient.mock.calls[0][0];
      const request = (path) => fetchImpl(`https://api.example${path}`, { method: "POST" });
      global.fetch = jest.fn(async () => new Response("true"));

      await request("/interact/vote");
      expect(fetch).toHaveBeenCalledTimes(1);

      const waitingVote = firefox ? request("/interact/vote") : null;
      emitStorageChange({ disableVoteSubmission: { oldValue: false, newValue: true } }, "sync");
      if (waitingVote) await expect(waitingVote).rejects.toThrow("Vote submission is disabled.");
      for (const path of ["/interact/vote", "/interact/confirmVote"]) {
        await expect(request(path)).rejects.toThrow("Vote submission is disabled.");
      }
      expect(fetch).toHaveBeenCalledTimes(1);

      await request("/puzzle/registration?userId=voter");
      expect(fetch).toHaveBeenCalledTimes(2);
    },
  );

  test("a switch saved before startup stops YouTube votes and shows the paused icon", async () => {
    chrome.storage.sync.get.mockImplementation((keys, callback) => callback({ disableVoteSubmission: true }));
    require("./ryd.background").__get__("initializeDisableVoteSubmission")();
    const response = jest.fn();
    messageListener({ message: "send_vote", videoId: "video123456", vote: 1 }, normalSender, response);
    await flushPromises();
    const clients = require("../common/vote-client").createVoteClient.mock.results.map(({ value }) => value);
    expect(clients.flatMap((client) => client.submitVote.mock.calls)).toEqual([]);
    expect(response).toHaveBeenCalledWith({ success: false, error: "Vote submission is disabled." });
    expect(chrome.storage.sync.set).not.toHaveBeenCalledWith({ disableVoteSubmission: false });
    expect(chrome.browserAction.setIcon).toHaveBeenLastCalledWith({ path: "/icons/icon_hold128.png" });
  });

  test("on Chrome and Safari only the switch decides YouTube votes and the toolbar icon", async () => {
    require("./src/core-data-consent").hasFeaturePermission.mockImplementation(
      jest.requireActual("./src/core-data-consent").hasFeaturePermission,
    );
    chrome.runtime.getManifest = () => ({ manifest_version: 3, version: "4.1.0" });
    chrome.action = { setIcon: jest.fn(), setTitle: jest.fn() };
    consent = false;
    const storageListener = emitStorageChange;
    const submitted = () =>
      require("../common/vote-client").createVoteClient.mock.results.flatMap(
        ({ value }) => value.submitVote.mock.calls,
      );
    const vote = async () => {
      const response = jest.fn();
      messageListener({ message: "send_vote", videoId: "video123456", vote: 1 }, normalSender, response);
      await flushPromises();
      return response.mock.calls[0][0];
    };
    storageListener({ disableVoteSubmission: { oldValue: false, newValue: true } }, "sync");
    await flushPromises();
    expect(chrome.action.setIcon).toHaveBeenLastCalledWith({ path: "/icons/icon_hold128.png" });
    expect(chrome.action.setTitle).toHaveBeenLastCalledWith({ title: "extensionName\nvote_not_counted" });
    expect(await vote()).toEqual({ success: false, error: "Vote submission is disabled." });
    expect(submitted()).toEqual([]);
    storageListener({ disableVoteSubmission: { oldValue: true, newValue: false } }, "sync");
    await flushPromises();
    expect(chrome.action.setIcon).toHaveBeenLastCalledWith({ path: "/icons/icon128.png" });
    expect(chrome.action.setTitle).toHaveBeenLastCalledWith({ title: "extensionName" });
    expect(await vote()).toEqual({ success: true });
    expect(submitted()).toEqual([["video123456", 1, { playbackPosition: undefined }]]);
  });

  test("revoke then regrant drops an old solved or queued vote while a fresh click can proceed", async () => {
    const background = require("./ryd.background");
    const createClient = require("../common/vote-client").createVoteClient;
    createClient.mockImplementation(jest.requireActual("../common/vote-client").createVoteClient);
    background.__Rewire__("currentVoteClient", null);
    chrome.storage.sync.get.mockImplementation((keys, callback) =>
      callback({ userId: "synthetic-voter", registrationConfirmed: true }),
    );
    const digest = deferred();
    globalThis.crypto.subtle.digest = jest
      .fn()
      .mockReturnValueOnce(digest.promise)
      .mockResolvedValue(new Uint8Array(64).buffer);
    const puzzle = { challenge: Buffer.alloc(16).toString("base64"), difficulty: 0 };
    fetch
      .mockResolvedValueOnce({ status: 200, json: async () => puzzle })
      .mockResolvedValueOnce({ status: 200, json: async () => puzzle })
      .mockResolvedValueOnce({ status: 200, json: async () => true });
    const oldResponse = jest.fn();
    const queuedResponse = jest.fn();
    messageListener({ message: "send_vote", videoId: "video123456", vote: -1 }, normalSender, oldResponse);
    messageListener({ message: "send_vote", videoId: "video123456", vote: 1 }, normalSender, queuedResponse);
    await flushPromises();
    expect(globalThis.crypto.subtle.digest).toHaveBeenCalledTimes(1);
    removeConsent("websiteActivity");
    const freshResponse = jest.fn();
    messageListener({ message: "send_vote", videoId: "video123457", vote: -1 }, normalSender, freshResponse);
    await flushPromises();
    digest.resolve(new Uint8Array(64).buffer);
    await flushPromises();
    expect(oldResponse).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    expect(queuedResponse).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    expect(freshResponse).toHaveBeenCalledWith({ success: true });
    const confirmations = fetch.mock.calls.filter(([input]) => input.endsWith("/interact/confirmVote"));
    expect(confirmations).toHaveLength(1);
    expect(JSON.parse(confirmations[0][1].body).videoId).toBe("video123457");
    background.__ResetDependency__("currentVoteClient");
  });

  test.each(["websiteActivity", "browsingActivity"])(
    "%s revocation during a pending vote query rejects the old click after regrant",
    async (category) => {
      const permission = deferred();
      require("./src/core-data-consent").hasFeaturePermission.mockReturnValueOnce(permission.promise);
      const response = jest.fn();
      messageListener({ message: "send_vote", videoId: "video123456", vote: -1 }, normalSender, response);
      removeConsent(category);
      permission.resolve(true);
      await flushPromises();
      expect(require("../common/vote-client").createVoteClient.mock.results[0].value.submitVote).not.toHaveBeenCalled();
      expect(response).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    },
  );

  test("website activity without browsing permission cannot dispatch a video vote", async () => {
    chrome.permissions.getAll.mockResolvedValue({ data_collection: ["websiteActivity", "websiteContent"] });
    const response = jest.fn();
    messageListener({ message: "send_vote", videoId: "video123456", vote: -1 }, normalSender, response);
    await flushPromises();
    expect(require("../common/vote-client").createVoteClient.mock.results[0].value.submitVote).not.toHaveBeenCalled();
    expect(response).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
  });

  test("count activation opens the existing toolbar popup without creating a tab or requesting permission", async () => {
    const response = jest.fn();
    messageListener(
      { message: "ryd_open_consent_popup" },
      { ...normalSender, frameId: 0, url: "https://www.youtube.com/watch?v=video123456" },
      response,
    );
    await flushPromises();
    expect(chrome.browserAction.openPopup).toHaveBeenCalledWith({ windowId: 1 });
    expect(chrome.tabs.create).not.toHaveBeenCalled();
    expect(response).toHaveBeenCalledWith({ success: true });
  });

  test("an older Firefox rejecting popup activation returns the toolbar fallback without a tab", async () => {
    chrome.browserAction.openPopup.mockRejectedValue(new Error("User gesture required"));
    const response = jest.fn();
    messageListener(
      { message: "ryd_open_consent_popup" },
      { ...normalSender, frameId: 0, url: "https://www.youtube.com/watch?v=video123456" },
      response,
    );
    await flushPromises();
    expect(response).toHaveBeenCalledWith({ success: false });
    expect(chrome.tabs.create).not.toHaveBeenCalled();
  });

  test.each([
    { ...normalSender, frameId: 1, url: "https://www.youtube.com/watch?v=video123456" },
    { ...normalSender, frameId: 0, url: "https://youtube.com.example.org/watch?v=video123456" },
    { ...normalSender, frameId: 0, url: "https://www.youtube.com/", id: "other-extension" },
    { ...normalSender, frameId: 0, url: "https://www.youtube.com/", tab: { id: 2, incognito: true } },
  ])("rejects an untrusted or private count-popup launcher: %j", async (sender) => {
    const response = jest.fn();
    messageListener({ message: "ryd_open_consent_popup" }, sender, response);
    await flushPromises();
    expect(chrome.browserAction.openPopup).not.toHaveBeenCalled();
    expect(chrome.tabs.create).not.toHaveBeenCalled();
    expect(response).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
  });

  describe("switch-off intent from the popup vote card", () => {
    const popupUrl = "moz-extension://fixture/popup.html?rydContext=popup-view";
    const popupSender = { id: "extension-id", url: popupUrl };
    let grants;
    const switchWrites = () =>
      chrome.storage.sync.set.mock.calls.filter(([values]) => Object.hasOwn(values, "disableVoteSubmission"));
    const sendIntent = async (sender = popupSender, request = { message: "ryd_vote_switch_on_grant" }) => {
      const response = jest.fn();
      messageListener(request, sender, response);
      await flushPromises();
      return response.mock.calls[0]?.[0];
    };
    const grantVoting = async () => {
      grants.push("websiteActivity", "websiteContent");
      addConsent("websiteActivity", "websiteContent");
      await flushPromises();
    };

    beforeEach(() => {
      grants = ["browsingActivity"];
      chrome.permissions.getAll.mockImplementation(async () => ({ data_collection: [...grants] }));
      chrome.extension = {
        getViews: () => [{ location: { href: popupUrl }, browser: { extension: { inIncognitoContext: false } } }],
      };
    });

    test("a fresh grant turns the switch off exactly once", async () => {
      expect(await sendIntent()).toEqual({ success: true });
      expect(switchWrites()).toEqual([]);
      await grantVoting();
      expect(switchWrites()).toEqual([[{ disableVoteSubmission: false }]]);
      addConsent("websiteActivity");
      await flushPromises();
      expect(switchWrites()).toHaveLength(1);
    });

    test("the popup page opened in a tab is accepted", async () => {
      const tabSender = {
        id: "extension-id",
        tab: { id: 3, incognito: false },
        url: "moz-extension://fixture/popup.html",
      };
      expect(await sendIntent(tabSender)).toEqual({ success: true });
      await grantVoting();
      expect(switchWrites()).toEqual([[{ disableVoteSubmission: false }]]);
    });

    test("a grant without an intent never writes the switch", async () => {
      await grantVoting();
      expect(switchWrites()).toEqual([]);
    });

    test("an expired intent is ignored", async () => {
      const now = jest.spyOn(Date, "now").mockReturnValue(1000000);
      await sendIntent();
      now.mockReturnValue(1000000 + 120001);
      await grantVoting();
      expect(switchWrites()).toEqual([]);
      now.mockReturnValue(1000000);
      addConsent("websiteActivity");
      await flushPromises();
      expect(switchWrites()).toEqual([]);
    });

    test("an intent still fresh at the time limit is applied", async () => {
      const now = jest.spyOn(Date, "now").mockReturnValue(1000000);
      await sendIntent();
      now.mockReturnValue(1000000 + 120000);
      await grantVoting();
      expect(switchWrites()).toEqual([[{ disableVoteSubmission: false }]]);
    });

    test("a grant that does not complete voting keeps the intent for the completing grant", async () => {
      await sendIntent();
      grants.push("websiteContent");
      addConsent("websiteContent");
      await flushPromises();
      expect(switchWrites()).toEqual([]);
      grants.push("websiteActivity");
      addConsent("websiteActivity");
      await flushPromises();
      expect(switchWrites()).toEqual([[{ disableVoteSubmission: false }]]);
    });

    test.each([
      { ...normalSender, frameId: 0, url: "https://www.youtube.com/watch?v=video123456" },
      { id: "other-extension", url: popupUrl },
      { id: "extension-id", tab: { id: 3, incognito: false }, url: "moz-extension://fixture/consent.html" },
      { id: "extension-id", tab: { id: 3, incognito: false }, url: "moz-extension://other/popup.html" },
      { id: "extension-id", tab: { id: 3, incognito: false }, url: "https://example.org/popup.html" },
      { id: "extension-id", tab: { id: 3, incognito: true }, url: "moz-extension://fixture/popup.html" },
      { id: "extension-id", url: "moz-extension://fixture/popup.html" },
      { id: "extension-id", tab: { id: 3, incognito: false }, url: "not a URL" },
    ])("an untrusted sender cannot record an intent: %j", async (sender) => {
      expect(await sendIntent(sender)).toEqual(expect.objectContaining({ success: false }));
      await grantVoting();
      expect(switchWrites()).toEqual([]);
    });

    test("a withdrawn intent is not applied to a later grant", async () => {
      await sendIntent();
      expect(await sendIntent(popupSender, { message: "ryd_vote_switch_on_grant", withdraw: true })).toEqual({
        success: true,
      });
      await grantVoting();
      expect(switchWrites()).toEqual([]);
    });

    test("an untrusted sender cannot withdraw an intent", async () => {
      await sendIntent();
      const contentScript = { id: "extension-id", tab: { id: 2, incognito: false }, url: "https://www.youtube.com/" };
      const response = await sendIntent(contentScript, { message: "ryd_vote_switch_on_grant", withdraw: true });
      expect(response).toEqual({ success: false });
      await grantVoting();
      expect(switchWrites()).toEqual([[{ disableVoteSubmission: false }]]);
    });

    test("changing the switch by hand clears the intent", async () => {
      await sendIntent();
      const storageListener = emitStorageChange;
      storageListener({ disableVoteSubmission: { oldValue: true, newValue: false } }, "sync");
      await grantVoting();
      expect(switchWrites()).toEqual([]);
    });

    test.each(["websiteActivity", "browsingActivity"])("removing %s clears the intent", async (category) => {
      await sendIntent();
      removeConsent(category);
      await grantVoting();
      expect(switchWrites()).toEqual([]);
    });

    test("Chrome and Safari ignore the intent", async () => {
      chrome.runtime.getManifest = () => ({ manifest_version: 3, version: "4.1.0" });
      expect(await sendIntent()).toEqual({ success: false });
    });
  });

  test("private pages receive only count-grant changes without account or voting categories", () => {
    chrome.tabs.query.mockImplementation((query, callback) => callback([{ id: 2, incognito: true }]));
    removeConsent("browsingActivity");
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(
      2,
      { message: "ryd_data_permissions_changed", added: [], removed: ["browsingActivity"] },
      expect.any(Function),
    );
    chrome.tabs.sendMessage.mockClear();
    removeConsent("personallyIdentifyingInfo");
    expect(chrome.tabs.sendMessage).not.toHaveBeenCalled();
  });

  test.each(["send_vote", "patreon_oauth_login", "github_oauth_login"])(
    "%s cannot send data before its feature grant",
    async (message) => {
      require("./src/core-data-consent").hasFeaturePermission.mockResolvedValue(false);
      const response = jest.fn();
      messageListener({ message, videoId: "video123456", vote: -1 }, normalSender, response);
      await flushPromises();
      const client = require("../common/vote-client").createVoteClient.mock.results[0].value;
      expect(client.ensureRegistered).not.toHaveBeenCalled();
      expect(client.submitVote).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
      expect(response).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    },
  );

  test.each(["set_state", "send_links", "register"])("removed handler %s performs no operation", async (message) => {
    const response = jest.fn();
    messageListener(
      { message, videoIds: Array(20).fill("video123456"), videoId: "video123456" },
      normalSender,
      response,
    );
    await flushPromises();
    expect(response).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    const client = require("../common/vote-client").createVoteClient.mock.results[0].value;
    expect(client.getRegisteredUser).not.toHaveBeenCalled();
    expect(client.ensureRegistered).not.toHaveBeenCalled();
  });

  test.each([
    { url: "https://www.youtube.com/watch?v=video123456", frameId: 0 },
    { url: "https://m.youtube.com/", frameId: 0 },
  ])("approved launcher reuses the consent tab and focuses its window (%j)", async (context) => {
    const response = jest.fn();
    const sender = { ...normalSender, ...context };
    messageListener({ message: "ryd_open_consent", feature: "voteOptIn" }, sender, response);
    messageListener({ message: "ryd_open_consent", feature: "voteOptIn" }, sender, response);
    await flushPromises();
    messageListener({ message: "ryd_open_consent", feature: "voteOptIn" }, sender, response);
    await flushPromises();
    expect(response).toHaveBeenCalledWith({ success: true });
    expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
    expect(chrome.tabs.reload).not.toHaveBeenCalled();
    expect(chrome.tabs.update).toHaveBeenCalledWith(9, { active: true });
    expect(chrome.windows.update).toHaveBeenCalledWith(4, { focused: true });
  });

  test.each([
    { id: "other-extension" },
    { frameId: 1 },
    { frameId: undefined },
    { tab: undefined },
    { tab: { id: 2, incognito: true } },
    { tab: { id: 2 } },
    { url: "https://example.com/" },
    { url: "https://youtube.com.example.com/" },
    { url: "https://youtube.com@example.com/" },
    { url: "http://youtube.com/" },
    { url: "blob:https://www.youtube.com/test" },
    { url: "not a URL" },
    { url: "moz-extension://fixture/consent.html" },
    { url: "moz-extension://fixture/consent.html?feature=voteOptIn" },
    { url: "moz-extension://fixture/popup.html?rydContext=test" },
    { url: "moz-extension://fixture/popup.html", tab: undefined },
    { url: "moz-extension://other/popup.html" },
  ])("rejects unrelated consent launchers (%j)", async (override) => {
    const response = jest.fn();
    messageListener(
      { message: "ryd_open_consent" },
      { ...normalSender, url: "https://www.youtube.com/watch?v=video123456", frameId: 0, ...override },
      response,
    );
    await flushPromises();
    expect(response).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    expect(chrome.tabs.create).not.toHaveBeenCalled();
    expect(chrome.tabs.reload).not.toHaveBeenCalled();
  });

  test("reopens the consent page when the previous tab navigates away", async () => {
    const sender = { ...normalSender, url: "https://www.youtube.com/watch?v=video123456", frameId: 0 };
    messageListener({ message: "ryd_open_consent" }, sender, jest.fn());
    await flushPromises();
    chrome.tabs.get.mockResolvedValue({ id: 9, url: "https://example.org/" });
    messageListener({ message: "ryd_open_consent" }, sender, jest.fn());
    await flushPromises();
    expect(chrome.tabs.create).toHaveBeenCalledTimes(2);
    expect(chrome.tabs.reload).not.toHaveBeenCalled();
  });

  test("a pending browser prompt is preserved when a different feature requests the tab", async () => {
    const sender = { ...normalSender, url: "https://www.youtube.com/watch?v=video123456", frameId: 0 };
    messageListener({ message: "ryd_open_consent" }, sender, jest.fn());
    await flushPromises();
    messageListener(
      { message: "ryd_consent_prompt_state", pending: true },
      {
        ...normalSender,
        tab: { id: 9, incognito: false },
        url: "moz-extension://fixture/consent.html?feature=voteOptIn",
      },
      jest.fn(),
    );
    messageListener({ message: "ryd_open_consent", feature: "account" }, sender, jest.fn());
    await flushPromises();
    expect(chrome.tabs.update).toHaveBeenCalledWith(9, { active: true });
    expect(chrome.tabs.update).not.toHaveBeenCalledWith(9, expect.objectContaining({ url: expect.any(String) }));
    expect(chrome.tabs.reload).not.toHaveBeenCalled();
  });

  test.each(["voteOptIn", "reactions"])(
    "a comment reaction request for %s opens the vote sharing page from YouTube",
    async (feature) => {
      const sender = { ...normalSender, url: "https://www.youtube.com/watch?v=video123456", frameId: 0 };
      const response = jest.fn();
      messageListener({ message: "ryd_open_consent", feature }, sender, response);
      await flushPromises();
      expect(chrome.tabs.create).toHaveBeenCalledWith({
        url: "moz-extension://fixture/consent.html?feature=voteOptIn",
        windowId: 1,
      });
      expect(response).toHaveBeenCalledWith({ success: true });
    },
  );

  test("a different feature updates an idle consent tab without reloading it", async () => {
    const sender = { ...normalSender, url: "https://www.youtube.com/watch?v=video123456", frameId: 0 };
    messageListener({ message: "ryd_open_consent" }, sender, jest.fn());
    await flushPromises();
    messageListener({ message: "ryd_open_consent", feature: "account" }, sender, jest.fn());
    await flushPromises();
    expect(chrome.tabs.update).toHaveBeenCalledWith(9, {
      url: "moz-extension://fixture/consent.html?feature=account",
    });
    expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
    expect(chrome.tabs.reload).not.toHaveBeenCalled();
  });

  test.each([
    "https://example.org/",
    "javascript:alert(1)",
    "https://www.patreon.com/other",
    "https://www.patreon.com/join/returnyoutubedislike/checkout?rid=8008649&redirect=unexpected",
  ])("generic tab handler rejects URL outside the fixed allowlist: %s", async (url) => {
    const response = jest.fn();
    messageListener({ message: "ryd_open_tab", url }, normalSender, response);
    expect(response).toHaveBeenCalledWith({ success: false, error: "invalid_url" });
    expect(chrome.tabs.create).not.toHaveBeenCalled();
  });

  test("Firefox-only consent handlers do not open pages in Chrome", async () => {
    chrome.runtime.getManifest = () => ({ manifest_version: 3 });
    const response = jest.fn();
    messageListener({ message: "ryd_open_consent" }, normalSender, response);
    expect(response).toHaveBeenCalledWith({ success: false });
    expect(chrome.tabs.create).not.toHaveBeenCalled();
  });

  test.each(["patreon_oauth_login", "github_oauth_login"])(
    "%s sends nothing when consent is denied",
    async (message) => {
      consent = false;
      const response = jest.fn();
      messageListener({ message }, normalSender, response);
      await flushPromises();
      expect(fetch).not.toHaveBeenCalled();
      expect(chrome.identity.launchWebAuthFlow).not.toHaveBeenCalled();
      expect(response).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    },
  );

  test.each(["patreon_oauth_login", "github_oauth_login"])(
    "%s sends nothing when Firefox does not expose built-in data consent",
    async (message) => {
      chrome.permissions.getAll.mockResolvedValue({ permissions: ["identity"], origins: [] });
      const response = jest.fn();
      messageListener({ message }, normalSender, response);
      await flushPromises();
      expect(fetch).not.toHaveBeenCalled();
      expect(chrome.identity.launchWebAuthFlow).not.toHaveBeenCalled();
      expect(response).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    },
  );

  test.each(["patreon_oauth_login", "github_oauth_login"])(
    "%s does not open OAuth after consent is revoked during startup",
    async (message) => {
      const start = deferred();
      fetch.mockReturnValueOnce(start.promise);
      messageListener({ message }, normalSender, jest.fn());
      await flushPromises();
      revoke();
      start.resolve({ ok: true, json: async () => startData() });
      await flushPromises();
      expect(chrome.identity.launchWebAuthFlow).not.toHaveBeenCalled();
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );

  test.each(["patreon_oauth_login", "github_oauth_login"])(
    "%s does not exchange an OAuth code after logout",
    async (message) => {
      const oauth = deferred();
      fetch.mockResolvedValue({ ok: true, json: async () => startData() });
      chrome.identity.launchWebAuthFlow.mockReturnValue(oauth.promise);
      messageListener({ message }, normalSender, jest.fn());
      await flushPromises();
      messageListener({ message: "patreon_logout" }, normalSender, jest.fn());
      oauth.resolve("https://extension.example/callback?code=test&state=test");
      await flushPromises();
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(chrome.storage.sync.set).not.toHaveBeenCalled();
    },
  );

  test.each(["patreon_oauth_login", "github_oauth_login"])(
    "%s discards an exchange result arriving after revocation",
    async (message) => {
      const exchange = deferred();
      fetch.mockResolvedValueOnce({ ok: true, json: async () => startData() }).mockReturnValueOnce(exchange.promise);
      const response = jest.fn();
      messageListener({ message }, normalSender, response);
      await flushPromises();
      expect(fetch).toHaveBeenCalledTimes(2);
      revoke();
      exchange.resolve({
        ok: true,
        json: async () => ({ success: true, user: { fullName: "Test" }, sessionToken: "test-token" }),
      });
      await flushPromises();
      expect(chrome.storage.sync.set).not.toHaveBeenCalled();
      expect(response).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    },
  );

  test.each([
    ["patreon_oauth_login", "logout"],
    ["patreon_oauth_login", "revocation"],
    ["github_oauth_login", "logout"],
    ["github_oauth_login", "revocation"],
  ])(
    "clears a pending %s session after %s without changing visibility if its save completes later",
    async (message, event) => {
      let saved;
      const stored = { hidePremiumTeaser: true };
      chrome.storage.sync.set.mockImplementation((data, callback) => {
        saved = () => {
          Object.assign(stored, data);
          callback();
        };
      });
      chrome.storage.sync.remove.mockImplementation((keys, callback) => {
        for (const key of keys) delete stored[key];
        callback();
      });
      fetch.mockResolvedValueOnce({ ok: true, json: async () => startData() }).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, user: { fullName: "Test" }, sessionToken: "test-token" }),
      });
      const response = jest.fn();
      messageListener({ message }, normalSender, response);
      await flushPromises();
      if (event === "revocation") revoke();
      else messageListener({ message: "patreon_logout" }, normalSender, jest.fn());
      await flushPromises();
      expect(chrome.storage.sync.remove).not.toHaveBeenCalled();
      saved();
      await flushPromises();
      expect(stored).toEqual({ hidePremiumTeaser: true });
      expect(chrome.storage.sync.set).toHaveBeenCalledTimes(1);
      expect(chrome.storage.sync.remove).toHaveBeenCalledTimes(1);
      expect(
        chrome.tabs.sendMessage.mock.calls
          .filter(([, message]) => message.message === "patreon_status_changed")
          .every(([, message]) => message.authenticated === false),
      ).toBe(true);
      expect(
        chrome.tabs.sendMessage.mock.calls
          .filter(([, message]) => message.message === "ryd_discussion_event" && message.type === "session")
          .every(([, message]) => message.data.authenticated === false),
      ).toBe(true);
      expect(response).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    },
  );

  test("keeps the new account when an old save finishes after logout and a new sign-in", async () => {
    let completeOldSave;
    const stored = {};
    chrome.storage.sync.set
      .mockImplementationOnce((data, callback) => {
        completeOldSave = () => {
          Object.assign(stored, data);
          callback();
        };
      })
      .mockImplementation((data, callback) => {
        Object.assign(stored, data);
        callback();
      });
    chrome.storage.sync.remove.mockImplementation((keys, callback) => {
      for (const key of keys) delete stored[key];
      callback();
    });
    const start = { ok: true, json: async () => startData() };
    fetch
      .mockResolvedValueOnce(start)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, user: { fullName: "Old" }, sessionToken: "old-token" }),
      })
      .mockResolvedValueOnce(start)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, user: { fullName: "New" }, sessionToken: "new-token" }),
      });
    messageListener({ message: "patreon_oauth_login" }, normalSender, jest.fn());
    await flushPromises();
    messageListener({ message: "patreon_logout" }, normalSender, jest.fn());
    const newResponse = jest.fn();
    messageListener({ message: "github_oauth_login" }, normalSender, newResponse);
    await flushPromises();
    completeOldSave();
    await flushPromises();
    expect(stored.patreonSessionToken).toBe("new-token");
    expect(stored.patreonUser.fullName).toBe("New");
    expect(newResponse).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });

  test.each([true, false])("suspends a rejected account and restores it when active=%s is verified", async (active) => {
    const user = { fullName: "Old", membershipTier: "supporter" };
    const stored = {
      patreonAuthenticated: true,
      patreonUser: user,
      patreonSessionToken: "old-token",
      hidePremiumTeaser: true,
    };
    chrome.storage.sync.get.mockImplementation((keys, callback) => callback(stored));
    chrome.storage.sync.set.mockImplementation((data, callback) => {
      Object.assign(stored, data);
      callback();
    });

    const response = jest.fn();
    messageListener({ message: "patreon_session_invalid", sessionToken: "old-token" }, popupSender, response);
    await flushPromises();

    expect(stored).toEqual({
      patreonAuthenticated: false,
      patreonUser: user,
      patreonSessionToken: "old-token",
      hidePremiumTeaser: true,
    });
    expect(response).toHaveBeenCalledWith({ success: true });
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(1, endedStatus, expect.any(Function));

    messageListener({ message: "patreon_session_invalid", sessionToken: "old-token" }, popupSender, jest.fn());
    await flushPromises();
    expect(chrome.storage.sync.set).toHaveBeenCalledTimes(1);

    messageListener(
      { message: "patreon_membership_verified", sessionToken: "old-token", active, membershipTier: "premium" },
      popupSender,
      response,
    );
    await flushPromises();

    const restoredUser = { ...user, membershipTier: "premium", hasActiveMembership: active };
    expect(stored).toEqual({
      patreonAuthenticated: true,
      patreonUser: restoredUser,
      patreonSessionToken: "old-token",
      hidePremiumTeaser: true,
    });
    expect(chrome.storage.sync.remove).not.toHaveBeenCalled();
    expect(chrome.tabs.sendMessage).toHaveBeenLastCalledWith(
      1,
      { message: "patreon_status_changed", authenticated: true, user: restoredUser, sessionToken: "old-token" },
      expect.any(Function),
    );
  });

  test("remembers an expired member for one-click sign-in and keeps the visibility preference", async () => {
    const stored = {
      patreonAuthenticated: true,
      patreonUser: { fullName: "Expired", membershipTier: "premium", hasActiveMembership: true },
      patreonSessionToken: "expired-token",
      hidePremiumTeaser: true,
    };
    const saved = { ...stored };
    chrome.storage.sync.get.mockImplementation((keys, callback) => callback(stored));
    chrome.storage.sync.set.mockImplementation((data, callback) => {
      Object.assign(stored, data);
      callback();
    });

    const response = jest.fn();
    messageListener({ message: "patreon_session_expired", sessionToken: "expired-token" }, popupSender, response);
    await flushPromises();

    expect(stored).toEqual({ ...saved, patreonAuthenticated: false });
    expect(chrome.storage.sync.remove).not.toHaveBeenCalled();
    expect(response).toHaveBeenCalledWith({ success: true });
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(1, endedStatus, expect.any(Function));
  });

  const endedStatus = {
    message: "patreon_status_changed",
    authenticated: false,
    user: null,
    sessionToken: null,
    signInEnded: true,
  };

  function statusBroadcasts() {
    return chrome.tabs.sendMessage.mock.calls
      .map(([, message]) => message)
      .filter(({ message }) => message === "patreon_status_changed");
  }

  function storeAccount(account) {
    const stored = { ...account };
    chrome.storage.sync.get.mockImplementation((keys, callback) => callback(stored));
    chrome.storage.sync.set.mockImplementation((data, callback) => {
      Object.assign(stored, data);
      callback?.();
    });
    return stored;
  }

  const youTubeSender = { ...normalSender, frameId: 0, url: "https://www.youtube.com/watch?v=video123456" };
  const member = { fullName: "Member", membershipTier: "premium", hasActiveMembership: true };

  test.each([
    ["premium", true],
    ["commenter", true],
    ["none", false],
  ])("a YouTube page can report a rejected %s session, which ends only that sign-in", async (tier, active) => {
    const user = { ...member, membershipTier: tier, hasActiveMembership: active };
    const stored = storeAccount({ patreonAuthenticated: true, patreonUser: user, patreonSessionToken: "old-token" });
    const response = jest.fn();
    messageListener({ message: "patreon_session_rejected", sessionToken: "old-token" }, youTubeSender, response);
    await flushPromises();

    expect(response).toHaveBeenCalledWith({ success: true });
    expect(stored).toEqual({ patreonAuthenticated: false, patreonUser: user, patreonSessionToken: "old-token" });
    expect(statusBroadcasts()).toEqual([endedStatus]);

    messageListener({ message: "patreon_session_rejected", sessionToken: "old-token" }, youTubeSender, jest.fn());
    await flushPromises();
    expect(chrome.storage.sync.set).toHaveBeenCalledTimes(1);
    expect(statusBroadcasts()).toEqual([endedStatus, endedStatus]);
  });

  test("a page holding an outdated token receives the current account instead of ending it", async () => {
    const stored = storeAccount({
      patreonAuthenticated: true,
      patreonUser: member,
      patreonSessionToken: "new-token",
    });
    messageListener({ message: "patreon_session_rejected", sessionToken: "old-token" }, youTubeSender, jest.fn());
    await flushPromises();
    expect(stored.patreonAuthenticated).toBe(true);
    expect(statusBroadcasts()).toEqual([
      { message: "patreon_status_changed", authenticated: true, user: member, sessionToken: "new-token" },
    ]);
  });

  test.each(["patreon_session_rejected", "ryd_sign_in_again"])(
    "%s ignores senders outside YouTube",
    async (message) => {
      storeAccount({ patreonAuthenticated: true, patreonUser: member, patreonSessionToken: "old-token" });
      const response = jest.fn();
      for (const sender of [
        { ...youTubeSender, url: "https://example.org/" },
        { ...youTubeSender, id: "other-extension" },
        { ...youTubeSender, frameId: 2 },
      ])
        messageListener({ message, sessionToken: "old-token" }, sender, response);
      await flushPromises();
      expect(response.mock.calls.map(([result]) => result.success)).toEqual([false, false, false]);
      expect(chrome.storage.sync.set).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  test.each([
    [undefined, "/api/auth/oauth/login?", "patreon"],
    ["github", "/api/auth/github/login?", "github"],
  ])("signing in again from a page uses the member's own provider: %s", async (authProvider, loginPath, provider) => {
    const user = { ...member, authProvider };
    const stored = storeAccount({ patreonAuthenticated: false, patreonUser: user, patreonSessionToken: "old-token" });
    fetch.mockResolvedValueOnce({ ok: true, json: async () => startData() }).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, user, sessionToken: "new-token" }),
    });
    const response = jest.fn();
    messageListener({ message: "ryd_sign_in_again" }, youTubeSender, response);
    await flushPromises();

    expect(fetch.mock.calls[0][0]).toContain(loginPath);
    expect(response).toHaveBeenCalledWith({ success: true, error: undefined, provider });
    expect(stored).toMatchObject({ patreonAuthenticated: true, patreonSessionToken: "new-token" });
    expect(chrome.tabs.create).not.toHaveBeenCalled();
  });

  test("signing in again opens the account page when the browser cannot start the sign-in", async () => {
    storeAccount({ patreonAuthenticated: false, patreonUser: member, patreonSessionToken: "old-token" });
    chrome.tabs.create.mockImplementation((options, callback) => callback({ id: 9 }));
    delete chrome.identity;
    const response = jest.fn();
    messageListener({ message: "ryd_sign_in_again" }, youTubeSender, response);
    await flushPromises();
    expect(chrome.tabs.create).toHaveBeenCalledWith(
      { url: "moz-extension://fixture/popup.html#sign-in-again", active: true },
      expect.any(Function),
    );
    expect(response).toHaveBeenCalledWith({ success: true });
    expect(fetch).not.toHaveBeenCalled();
  });

  test.each([
    ["without a membership", undefined, { membershipTier: "none", hasActiveMembership: false }],
    ["as a Commenter", undefined, { membershipTier: "commenter", hasActiveMembership: true }],
    ["again as the same Premium member", member, member],
  ])("signing in %s keeps the raw counts hidden", async (name, previousUser, user) => {
    const stored = storeAccount({ hidePremiumTeaser: true, patreonUser: previousUser });
    fetch.mockResolvedValueOnce({ ok: true, json: async () => startData() }).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, user, sessionToken: "new-token" }),
    });
    messageListener({ message: "patreon_oauth_login" }, popupSender, jest.fn());
    await flushPromises();
    expect(stored).toMatchObject({ patreonSessionToken: "new-token", hidePremiumTeaser: true });
  });

  test("ignores a session invalidation from a non-popup sender", async () => {
    const response = jest.fn();
    messageListener({ message: "patreon_session_invalid", sessionToken: "old-token" }, normalSender, response);
    await flushPromises();

    expect(response).toHaveBeenCalledWith({ success: false });
    expect(chrome.storage.sync.remove).not.toHaveBeenCalled();
  });

  test.each([
    ["rejected", { message: "patreon_session_invalid" }],
    ["expired", { message: "patreon_session_expired" }],
    ["valid", { message: "patreon_membership_verified", active: true, membershipTier: "premium" }],
    ["inactive", { message: "patreon_membership_verified", active: false, membershipTier: null }],
  ])("compares a stale %s result after a newer sign-in finishes saving", async (outcome, request) => {
    const stored = { patreonSessionToken: "old-token" };
    let finishSave;
    chrome.storage.sync.get.mockImplementation((keys, callback) => callback(stored));
    chrome.storage.sync.set
      .mockImplementationOnce((data, callback) => {
        finishSave = () => {
          Object.assign(stored, data);
          callback();
        };
      })
      .mockImplementation((data, callback) => {
        Object.assign(stored, data);
        callback();
      });
    const user = { fullName: "New" };
    fetch.mockResolvedValueOnce({ ok: true, json: async () => startData() }).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, user, sessionToken: "new-token" }),
    });

    messageListener({ message: "patreon_oauth_login" }, normalSender, jest.fn());
    await flushPromises();
    const response = jest.fn();
    messageListener({ ...request, sessionToken: "old-token" }, popupSender, response);
    await flushPromises();
    expect(response).not.toHaveBeenCalled();

    finishSave();
    await flushPromises();

    expect(response).toHaveBeenCalledWith({ success: true });
    expect(stored).toMatchObject({ patreonUser: user, patreonSessionToken: "new-token" });
    expect(chrome.storage.sync.set).toHaveBeenCalledTimes(1);
    expect(chrome.storage.sync.remove).not.toHaveBeenCalled();
    expect(chrome.tabs.sendMessage).toHaveBeenCalledTimes(1);
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(
      1,
      { message: "patreon_status_changed", authenticated: true, user, sessionToken: "new-token" },
      expect.any(Function),
    );
  });

  test.each([
    [true, "premium", "premium"],
    [false, null, "supporter"],
  ])("merges active=%s and tier=%s into current account metadata", async (active, membershipTier, expectedTier) => {
    const user = {
      fullName: "Current",
      imageUrl: "https://example.org/current",
      membershipTier: "supporter",
      hasActiveMembership: true,
    };
    const stored = { patreonAuthenticated: true, patreonSessionToken: "current-token", patreonUser: user };
    chrome.storage.sync.get.mockImplementation((keys, callback) => callback(stored));
    chrome.storage.sync.set.mockImplementation((data, callback) => {
      Object.assign(stored, data);
      callback();
    });
    const request = { message: "patreon_membership_verified", sessionToken: "current-token", active, membershipTier };
    const response = jest.fn();

    messageListener(request, popupSender, response);
    await flushPromises();

    expect(response).toHaveBeenCalledWith({ success: true });
    expect(stored.patreonUser).toEqual({ ...user, membershipTier: expectedTier, hasActiveMembership: active });

    messageListener(request, popupSender, jest.fn());
    await flushPromises();
    expect(chrome.storage.sync.set).toHaveBeenCalledTimes(1);
    expect(
      chrome.tabs.sendMessage.mock.calls.filter(([, event]) => event.message === "patreon_status_changed"),
    ).toEqual([
      [
        1,
        {
          message: "patreon_status_changed",
          authenticated: true,
          user: stored.patreonUser,
          sessionToken: "current-token",
        },
        expect.any(Function),
      ],
    ]);
  });

  test("ends the sign-in after a discussion 401 and rechecks once when the popup verifies the account", async () => {
    const stored = {
      patreonAuthenticated: true,
      patreonSessionToken: "current-token",
      patreonUser: { fullName: "Current", membershipTier: "supporter", hasActiveMembership: true },
    };
    chrome.storage.sync.get.mockImplementation((keys, callback) => callback({ ...stored }));
    chrome.storage.sync.set.mockImplementation((data, callback) => {
      const changes = Object.fromEntries(
        Object.entries(data).map(([key, newValue]) => [key, { oldValue: stored[key], newValue }]),
      );
      Object.assign(stored, data);
      callback?.();
      for (const [listener] of chrome.storage.onChanged.addListener.mock.calls) listener(changes, "sync");
    });
    chrome.tabs.sendMessage.mockImplementation((id, message, callback) => callback?.());
    const approved = deferred();
    const me = jest
      .fn()
      .mockResolvedValueOnce(Response.json({ code: "authentication_required" }, { status: 401 }))
      .mockReturnValueOnce(approved.promise);
    fetch.mockImplementation((url) => {
      if (new URL(url).pathname === "/api/discussion/me") return me();
      throw new Error("Unexpected network request");
    });
    const requestSession = () =>
      new Promise((resolve) =>
        messageListener({ message: "ryd_discussion", operation: "session" }, popupSender, resolve),
      );
    const completeVerification = () =>
      new Promise((resolve) =>
        messageListener(
          {
            message: "patreon_membership_verified",
            sessionToken: "current-token",
            active: true,
            membershipTier: "supporter",
          },
          popupSender,
          resolve,
        ),
      );
    expect(await requestSession()).toMatchObject({ ok: true, data: { authenticated: false, signInEnded: true } });
    await flushPromises();
    expect(stored.patreonAuthenticated).toBe(false);
    expect(await requestSession()).toMatchObject({ ok: true, data: { authenticated: false, signInEnded: true } });
    expect(me).toHaveBeenCalledTimes(1);
    expect(statusBroadcasts()).toEqual([endedStatus]);

    expect(await completeVerification()).toEqual({ success: true });
    await flushPromises();
    expect(me).toHaveBeenCalledTimes(2);
    const session = requestSession();
    approved.resolve(Response.json({ authenticated: true, membershipTier: "supporter" }));
    expect(await session).toMatchObject({ ok: true, data: { authenticated: true } });

    expect(await completeVerification()).toEqual({ success: true });
    await flushPromises();
    expect(me).toHaveBeenCalledTimes(2);
    expect(stored.patreonAuthenticated).toBe(true);
    expect(statusBroadcasts()).toHaveLength(2);
  });

  test("does not interrupt an in-flight sign-in or broadcast a delayed sign-out over it", async () => {
    const exchange = deferred();
    const user = { fullName: "New" };
    fetch.mockResolvedValueOnce({ ok: true, json: async () => startData() }).mockReturnValueOnce(exchange.promise);
    chrome.storage.sync.get.mockImplementation((keys, callback) => callback({ patreonSessionToken: "old-token" }));
    const tabs = [{ id: 1, url: "https://www.youtube.com/watch?v=video123456", incognito: false }];
    let finishSignOutBroadcast;
    chrome.tabs.query.mockImplementationOnce((query, callback) => {
      finishSignOutBroadcast = () => callback(tabs);
    });

    const loginResponse = jest.fn();
    messageListener({ message: "patreon_oauth_login" }, normalSender, loginResponse);
    await flushPromises();
    const invalidationResponse = jest.fn();
    messageListener(
      { message: "patreon_session_invalid", sessionToken: "old-token" },
      popupSender,
      invalidationResponse,
    );
    await flushPromises();
    expect(invalidationResponse).toHaveBeenCalledWith({ success: true });
    expect(chrome.storage.sync.set).toHaveBeenCalledWith({ patreonAuthenticated: false }, expect.any(Function));

    exchange.resolve({ ok: true, json: async () => ({ success: true, user, sessionToken: "new-token" }) });
    await flushPromises();
    finishSignOutBroadcast();

    expect(loginResponse).toHaveBeenCalledWith({ success: true, user });
    expect(chrome.tabs.sendMessage).toHaveBeenCalledTimes(1);
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(
      1,
      { message: "patreon_status_changed", authenticated: true, user, sessionToken: "new-token" },
      expect.any(Function),
    );
  });

  test("drops in-progress and queued verification results after Firefox account consent is revoked and regranted", async () => {
    const stored = { patreonAuthenticated: true, patreonUser: { fullName: "Old" }, patreonSessionToken: "old-token" };
    let finishRead;
    const accountRead = jest.fn((callback) => (finishRead = () => callback(stored)));
    chrome.storage.sync.get.mockImplementation((keys, callback) => {
      if (keys.includes("patreonUser")) accountRead(callback);
      else callback({});
    });
    const expired = jest.fn();
    messageListener({ message: "patreon_session_expired", sessionToken: "old-token" }, popupSender, expired);
    await flushPromises();
    expect(accountRead).toHaveBeenCalledTimes(1);

    const verified = jest.fn();
    messageListener(
      { message: "patreon_membership_verified", sessionToken: "old-token", active: true, membershipTier: "premium" },
      popupSender,
      verified,
    );
    consent = false;
    removeConsent("personallyIdentifyingInfo");
    consent = true;
    addConsent("personallyIdentifyingInfo");
    finishRead();
    await flushPromises();

    expect(expired).toHaveBeenCalledWith({ success: true });
    expect(verified).toHaveBeenCalledWith({ success: true });
    expect(accountRead).toHaveBeenCalledTimes(1);
    expect(chrome.storage.sync.remove).not.toHaveBeenCalled();
    expect(chrome.storage.sync.set).not.toHaveBeenCalled();
    expect(chrome.tabs.sendMessage.mock.calls.some(([, message]) => message.message === "patreon_status_changed")).toBe(
      false,
    );
  });

  test("a pending suspension recovery cannot sign a tab back in after explicit logout", async () => {
    const stored = {
      patreonAuthenticated: false,
      patreonUser: { fullName: "Old" },
      patreonSessionToken: "old-token",
    };
    let finishRestore;
    chrome.storage.sync.get.mockImplementation((keys, callback) => callback(stored));
    chrome.storage.sync.set.mockImplementationOnce((data, callback) => {
      finishRestore = () => {
        Object.assign(stored, data);
        callback();
      };
    });
    chrome.storage.sync.remove.mockImplementation((keys, callback) => {
      for (const key of keys) delete stored[key];
      callback();
    });

    messageListener(
      { message: "patreon_membership_verified", sessionToken: "old-token", active: true, membershipTier: "premium" },
      popupSender,
      jest.fn(),
    );
    await flushPromises();
    messageListener({ message: "patreon_logout" }, popupSender, jest.fn());
    finishRestore();
    await flushPromises();

    expect(stored).toEqual({});
    const broadcasts = chrome.tabs.sendMessage.mock.calls
      .map(([, message]) => message)
      .filter((message) => message.message === "patreon_status_changed");
    expect(broadcasts).toEqual([
      { message: "patreon_status_changed", authenticated: false, user: null, sessionToken: null },
    ]);
  });
});

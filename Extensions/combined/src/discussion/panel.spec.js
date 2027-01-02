/** @jest-environment jsdom */

import { readFileSync } from "fs";
import { join } from "path";
import { SIGNED_OUT, createDiscussionPanel } from "./panel";
import { discussionText } from "./localize";
import english from "../../_locales/en/messages.json";

const otherSession = {
  authenticated: true,
  canPost: true,
  isModerator: false,
  profile: { id: "55555555-5555-4555-8555-555555555555", nickname: "Other writer" },
};

function identityForm(root, kind) {
  if (kind === "root") return root.querySelector(".ryd-discussion-composer form");
  root.querySelector(`[data-action='${kind === "edit" ? "edit" : "reply"}']`).click();
  return root.querySelector(".ryd-discussion-inline-editor form");
}

function typeIdentityDraft(form, text) {
  const input = form.querySelector("textarea");
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

test.each(["root", "reply", "edit"])("identity change discards the previous account's %s draft", async (kind) => {
  const root = await mount({ session });
  typeIdentityDraft(identityForm(root, kind), "Private draft for first account");
  panel.setSession(otherSession);
  await flush();
  expect(root.querySelector(".ryd-discussion-composer textarea").value).toBe("");
  expect(root.querySelector("[data-action='edit']")).toBeNull();
  panel.setSession(session);
  await flush();
  expect(identityForm(root, kind).querySelector("textarea").value).toBe(kind === "edit" ? "First comment" : "");
});

test("logout prevents a root draft returning after signing in again", async () => {
  const root = await mount({ session });
  typeIdentityDraft(identityForm(root, "root"), "First account draft");
  panel.setSession({ authenticated: false, canPost: false, profile: null });
  await flush();
  panel.setSession(session);
  await flush();
  expect(identityForm(root, "root").querySelector("textarea").value).toBe("");
});

test("same-account refresh preserves a failed submission's retry ID", async () => {
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: jest
      .fn()
      .mockReturnValueOnce("44444444-4444-4444-8444-444444444444")
      .mockReturnValue("66666666-6666-4666-8666-666666666666"),
  });
  const root = await mount({ session });
  request.mockRejectedValueOnce({ code: "unavailable" });
  submit(identityForm(root, "root"), "Retry my own draft");
  await flush();
  panel.setSession({ ...session });
  await flush();
  request.mockResolvedValueOnce(comment({ text: "Retry my own draft" }));
  identityForm(root, "root").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await flush();
  const creates = request.mock.calls.filter(([operation]) => operation === "createComment");
  expect(creates).toHaveLength(2);
  expect(creates[1][1].requestId).toBe(creates[0][1].requestId);
});

test.each(["root", "reply", "edit"])("same-account refresh preserves its %s draft", async (kind) => {
  const root = await mount({ session });
  typeIdentityDraft(identityForm(root, kind), "Keep my own draft");
  panel.setSession({ ...session, profile: { ...session.profile } });
  await flush();
  expect(identityForm(root, kind).querySelector("textarea").value).toBe("Keep my own draft");
});

test.each(["root", "reply", "edit"])("old %s completion cannot clear a draft after A to B to A", async (kind) => {
  const root = await mount({ session });
  let finish;
  const operation = kind === "edit" ? "editComment" : "createComment";
  request.mockImplementation((name) => {
    if (name === operation)
      return new Promise((resolve) => {
        finish = resolve;
      });
    return Promise.resolve({ items: [comment()], nextCursor: null });
  });
  submit(identityForm(root, kind), "Old pending submission");
  panel.setSession(otherSession);
  await flush();
  panel.setSession(session);
  await flush();
  typeIdentityDraft(identityForm(root, kind), "New draft after returning");
  finish(comment({ ...(kind === "reply" ? { id: REPLY, parentId: ROOT } : {}), text: "Old pending submission" }));
  await flush();
  panel.setSession({ ...session });
  await flush();
  expect(identityForm(root, kind).querySelector("textarea").value).toBe("New draft after returning");
});

const VIDEO = "abcdefghijk";
const ROOT = "11111111-1111-1111-1111-111111111111";
const REPLY = "22222222-2222-2222-2222-222222222222";
const PROFILE = "33333333-3333-3333-3333-333333333333";
const session = {
  authenticated: true,
  canPost: true,
  isModerator: false,
  profile: { id: PROFILE, nickname: "Writer" },
};
const flush = async () => {
  for (let i = 0; i < 15; i++) await Promise.resolve();
};
let panel;
let request;

function comment(overrides = {}) {
  return {
    id: ROOT,
    videoId: VIDEO,
    parentId: null,
    replyToId: null,
    author: { id: PROFILE, nickname: "Writer" },
    text: "First comment",
    createdAt: "2026-09-01T12:00:00Z",
    editedAt: null,
    deleted: false,
    hidden: false,
    likes: 2,
    dislikes: 1,
    myReaction: 0,
    replyCount: 0,
    canEdit: true,
    canDelete: true,
    ...overrides,
  };
}

async function mount(options = {}, comments = [comment()]) {
  request = jest.fn(async (operation) =>
    operation === "comments" ? { items: comments, nextCursor: null } : { items: [], nextCursor: null },
  );
  panel = createDiscussionPanel({ videoId: VIDEO, request, ...options });
  document.body.append(panel.root);
  await panel.load();
  return panel.root;
}

function submit(form, text) {
  const input = form.querySelector("textarea");
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
}

beforeEach(() => {
  document.body.replaceChildren();
  document.documentElement.lang = "en";
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => "44444444-4444-4444-4444-444444444444",
  });
});
afterEach(() => panel?.destroy());

test("an older comment deep-link response cannot replace the user's newer focused target", async () => {
  const root = await mount({ session });
  let resolveReply;
  request.mockImplementation((operation, payload) => {
    if (operation === "comment" && payload.id === REPLY)
      return new Promise((resolve) => {
        resolveReply = resolve;
      });
    if (operation === "comment") return Promise.resolve(comment());
    return Promise.resolve({ items: [], nextCursor: null });
  });
  const oldFocus = panel.focusComment(REPLY);
  await panel.focusComment(ROOT);
  resolveReply(comment({ id: REPLY, parentId: ROOT, text: "Older linked reply" }));
  await oldFocus;
  expect(document.activeElement.dataset.commentId).toBe(ROOT);
  expect(root.querySelector(`[data-comment-id="${REPLY}"]`)).toBeNull();
});

test("signed-out users can react without seeing author or moderator controls", async () => {
  const root = await mount();
  expect(root.querySelector("textarea")).toBeNull();
  expect(root.querySelector("[data-action='edit']")).toBeNull();
  expect(root.querySelector("[data-action='moderation']").hidden).toBe(true);
  request.mockResolvedValueOnce({ commentId: ROOT, likes: 3, dislikes: 1, myReaction: 1 });
  root.querySelector("[data-reaction='1']").click();
  await flush();
  expect(request).toHaveBeenLastCalledWith("react", { id: ROOT, value: 1 });
  expect(root.querySelector("[data-reaction='1']").getAttribute("aria-pressed")).toBe("true");
  expect(root.querySelector("[data-reaction='1']").textContent).toBe("3");
  request.mockResolvedValueOnce({ commentId: ROOT, likes: 2, dislikes: 1, myReaction: 0 });
  root.querySelector("[data-reaction='1']").click();
  await flush();
  expect(request).toHaveBeenLastCalledWith("react", { id: ROOT, value: 0 });
});

function mountPlaybackPosition(currentTime) {
  const player = document.createElement("div");
  player.id = "movie_player";
  player.className = "html5-video-player";
  player.getClientRects = () => [{ width: 640, height: 360 }];
  const video = document.createElement("video");
  video.className = "html5-main-video";
  Object.defineProperty(video, "currentTime", { configurable: true, writable: true, value: currentTime });
  player.append(video);
  document.body.append(player);
  return video;
}

test("a reaction carries the main player's position at the click", async () => {
  mountPlaybackPosition(148.6);
  const root = await mount();
  request.mockResolvedValueOnce({ commentId: ROOT, likes: 3, dislikes: 1, myReaction: -1 });
  root.querySelector("[data-reaction='-1']").click();
  await flush();
  expect(request).toHaveBeenLastCalledWith("react", { id: ROOT, value: -1, playbackPosition: 148 });
});

test("explains why posting is paid between the membership gate and the join link", async () => {
  const root = await mount();
  const gate = root.querySelector(".ryd-discussion-composer > .ryd-discussion-gate");
  const why = gate.nextElementSibling;
  expect(why.className).toBe("ryd-discussion-why");
  expect(why.textContent).toBe(english.paidFeaturesWhy.message);
  expect(why.nextElementSibling.className).toBe("ryd-discussion-link");
});

test("renders comment bodies and nicknames as literal text", async () => {
  const root = await mount({}, [
    comment({
      text: '<img src=x onerror="bad()">\nSecond line',
      author: { id: PROFILE, nickname: "<script>bad()</script>" },
    }),
  ]);
  expect(root.querySelector(".ryd-discussion-comment-text").textContent).toContain("<img");
  expect(root.querySelector("img, script")).toBeNull();
});

test("keeps a failed submission draft and reuses its idempotency ID on retry", async () => {
  const root = await mount({ session });
  const form = root.querySelector(".ryd-discussion-composer form");
  request.mockRejectedValueOnce({ code: "unavailable" });
  submit(form, "A new comment");
  await flush();
  const first = request.mock.calls.find(([operation]) => operation === "createComment")[1];
  expect(form.querySelector("textarea").value).toBe("A new comment");
  request.mockResolvedValueOnce(comment({ text: "A new comment" }));
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await flush();
  const creates = request.mock.calls.filter(([operation]) => operation === "createComment");
  expect(creates).toHaveLength(2);
  expect(creates[1][1].requestId).toBe(first.requestId);
  expect(first).toMatchObject({ videoId: VIDEO, text: "A new comment" });
});

test("guards blank posts and duplicate clicks while saving", async () => {
  const root = await mount({ session });
  const form = root.querySelector(".ryd-discussion-composer form");
  submit(form, "    ");
  expect(request.mock.calls.filter(([operation]) => operation === "createComment")).toHaveLength(0);
  let resolve;
  request.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  submit(form, "Hello");
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  expect(request.mock.calls.filter(([operation]) => operation === "createComment")).toHaveLength(1);
  resolve(comment());
  await flush();
});

test("nickname onboarding persists a chosen nickname without deriving one from account details", async () => {
  const root = await mount({
    session: { ...session, profile: null, fullName: "Private Name", email: "private@example.test" },
  });
  const input = root.querySelector("input[name='nickname']");
  expect(input.value).toBe("");
  expect(root.textContent).not.toContain("private@example.test");
  input.value = "New Writer";
  request.mockResolvedValueOnce({ ...session, profile: { id: PROFILE, nickname: "New Writer" } });
  input.closest("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await flush();
  expect(request).toHaveBeenLastCalledWith("profile", { nickname: "New Writer" });
  expect(root.querySelector("textarea[name='comment']")).not.toBeNull();
});

test("inactive members retain their own edit/delete controls while another account does not", async () => {
  const root = await mount({ session: { ...session, canPost: false } });
  expect(root.querySelector("[data-action='edit']")).not.toBeNull();
  expect(root.querySelector("[data-action='delete']")).not.toBeNull();
  panel.setSession({ ...session, profile: { id: REPLY, nickname: "Other" } });
  expect(root.querySelector("[data-action='edit']")).toBeNull();
  panel.setSession({ authenticated: false, profile: null });
  expect(root.querySelector("[data-action='edit']")).toBeNull();
  expect(root.querySelector("[data-action='delete']")).toBeNull();
});

const row = (root, id = ROOT) => root.querySelector(`[data-comment-id='${id}']`);
const editor = (root, id) => row(root, id).querySelector(":scope > .ryd-discussion-inline-editor");

function openReport(root, details, id) {
  row(root, id).querySelector(":scope > .ryd-discussion-comment-actions [data-action='report']").click();
  const form = editor(root, id).querySelector("form");
  form.querySelector("select").value = "abuse";
  form.querySelector("textarea").value = details;
  return form;
}

function sendReport(form) {
  const sent = Promise.withResolvers();
  request.mockReturnValueOnce(sent.promise);
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  return sent;
}

async function finishReport(form) {
  sendReport(form).resolve({ id: REPLY });
  await flush();
}

test("a signed-out reader can report a comment that has not been removed", async () => {
  const root = await mount({}, [comment(), comment({ id: REPLY, hidden: true, author: null, text: "" })]);
  expect(root.querySelectorAll("[data-action='report']")).toHaveLength(1);
  const form = openReport(root, " Insulting ");
  expect(form.closest(".ryd-discussion-report")).toBeNull();
  await finishReport(form);
  expect(request).toHaveBeenLastCalledWith("report", { id: ROOT, reason: "abuse: Insulting" });
  expect(editor(root).textContent).toBe(english.discussion_reportDone.message);
});

describe("a comment report while the account state changes", () => {
  const unknown = { ...SIGNED_OUT, pending: true };
  const ended = { ...SIGNED_OUT, signInEnded: true };
  const withoutAccount = [
    ["signed out", SIGNED_OUT],
    ["ended", ended],
  ];
  const noNickname = { ...otherSession, profile: null };
  const loadReplies = async (root) => {
    request.mockResolvedValueOnce({ items: [comment({ id: REPLY, parentId: ROOT, text: "A reply" })] });
    root.querySelector("[data-action='load-replies']").click();
    await flush();
  };
  const refresh = async (root, items) => {
    request.mockResolvedValue({ items, nextCursor: null });
    root.querySelector(".ryd-discussion-toolbar > .ryd-discussion-button").click();
    await flush();
  };

  test.each(withoutAccount)(
    "keeps the unfinished form and its focus when the sign-in turns out %s",
    async (_, next) => {
      const root = await mount({ session: unknown });
      const form = openReport(root, "Half an explanation");
      form.querySelector("textarea").focus();
      panel.setSession(next);
      await flush();
      expect(editor(root).querySelector("form")).toBe(form);
      expect(form.querySelector("select").value).toBe("abuse");
      expect(form.querySelector("textarea").value).toBe("Half an explanation");
      expect(document.activeElement).toBe(form.querySelector("textarea"));
    },
  );

  test.each(withoutAccount)(
    "shows the result of a report on its way when the sign-in turns out %s",
    async (_, next) => {
      const root = await mount({ session: unknown });
      const form = openReport(root, "Insulting");
      const refused = sendReport(form);
      panel.setSession(next);
      refused.reject({ code: "rate_limited", status: 429 });
      await flush();
      expect(editor(root).textContent).toContain(discussionText("rateLimited"));
      expect(form.querySelector("textarea").value).toBe("Insulting");

      const accepted = sendReport(form);
      panel.setSession(unknown);
      panel.setSession(next);
      accepted.resolve({ id: REPLY });
      await flush();
      expect(editor(root).textContent).toBe(discussionText("reportDone"));
    },
  );

  test.each(withoutAccount)("keeps a report about a reply when the sign-in turns out %s", async (_, next) => {
    const root = await mount({ session: unknown }, [comment({ replyCount: 1 })]);
    await loadReplies(root);
    const form = openReport(root, "About the reply", REPLY);
    panel.setSession(next);
    await flush();
    expect(editor(root, REPLY).querySelector("form")).toBe(form);
  });

  test("leaves only the Replies button when the sign-in succeeds during a report about a reply", async () => {
    const root = await mount({ session: unknown }, [comment({ replyCount: 1 })]);
    await loadReplies(root);
    openReport(root, "About the reply", REPLY);
    panel.setSession(otherSession);
    await flush();
    expect(root.querySelector("[data-action='send-report']")).toBeNull();
    expect(row(root, REPLY)).toBeNull();
    expect(root.querySelector("[data-action='load-replies']").hidden).toBe(false);
  });

  test.each([
    ["while the next sign-in is checked", otherSession, [unknown]],
    ["when another member signs in", otherSession, [{ ...session, profile: { id: REPLY, nickname: "Third" } }]],
    ["when neither member has a nickname", noNickname, [unknown, { ...noNickname, canPost: true }]],
  ])("drops a member's unfinished report %s", async (_, first, states) => {
    const root = await mount({ session: first });
    openReport(root, "Written by the first member");
    for (const state of states) panel.setSession(state);
    await flush();
    expect(editor(root).childElementCount).toBe(0);
  });

  test("Refresh removes a reported comment that is gone", async () => {
    const root = await mount();
    await finishReport(openReport(root, "Insulting"));
    await refresh(root, []);
    expect(row(root)).toBeNull();
  });

  test("Refresh removes a reported reply that is gone", async () => {
    const root = await mount({}, [comment({ replyCount: 1 })]);
    await loadReplies(root);
    await finishReport(openReport(root, "Insulting", REPLY));
    await refresh(root, [comment({ replyCount: 0 })]);
    expect(row(root)).not.toBeNull();
    expect(row(root, REPLY)).toBeNull();
  });

  test("More keeps the order of Newest after a report under Top", async () => {
    const [newest, middle, oldest] = [4, 5, 6].map((digit) =>
      comment({ id: ROOT.replace(/^.{8}/, String(digit).repeat(8)), text: `Comment ${digit}` }),
    );
    const root = await mount({}, [oldest]);
    openReport(root, "Insulting", oldest.id);
    request.mockResolvedValueOnce({ items: [newest], nextCursor: "next" });
    root.querySelector("[data-sort='new']").click();
    await flush();
    request.mockResolvedValueOnce({ items: [middle, oldest], nextCursor: null });
    root.querySelector(".ryd-discussion-more").click();
    await flush();
    expect([...root.querySelectorAll("[data-comment-id]")].map((item) => item.dataset.commentId)).toEqual([
      newest.id,
      middle.id,
      oldest.id,
    ]);
  });

  test.each([
    ["without an account", unknown, ended, undefined],
    ["under an account", { ...otherSession, reportKey: "first" }, null, "first"],
  ])("a form opened %s keeps that choice, also on a retry", async (_, opened, next, reportKey) => {
    const root = await mount({ session: opened });
    const form = openReport(root, "Insulting");
    if (next) panel.setSession(next);
    sendReport(form).reject({ code: "unavailable" });
    await flush();
    await finishReport(form);
    const reports = request.mock.calls.filter(([operation]) => operation === "report");
    expect(reports.map(([, payload]) => payload.reportKey)).toEqual([reportKey, reportKey]);
  });

  test("Cancel waits while a report is on its way", async () => {
    const root = await mount();
    const form = openReport(root, "Insulting");
    const [cancel, send] = form.querySelectorAll(".ryd-discussion-form-actions button");
    const sent = sendReport(form);
    expect([cancel.disabled, send.disabled]).toEqual([true, true]);
    cancel.click();
    expect(editor(root).querySelector("form")).toBe(form);
    sent.reject({ code: "rate_limited", status: 429 });
    await flush();
    expect([cancel.disabled, send.disabled]).toEqual([false, false]);
    cancel.click();
    expect(editor(root).childElementCount).toBe(0);
  });

  test("a report about a removed comment says so, and a suspended author's edit does not", async () => {
    const refusal = { code: "comment_unavailable", status: 403 };
    const root = await mount({ session });
    sendReport(openReport(root, "Insulting")).reject(refusal);
    await flush();
    expect(editor(root).textContent).toContain(discussionText("commentUnavailable"));
    root.querySelector("[data-action='edit']").click();
    request.mockRejectedValueOnce(refusal);
    submit(editor(root).querySelector("form"), "Changed text");
    await flush();
    expect(editor(root).textContent).toContain(discussionText("forbidden"));
  });

  test("removes a reply notice that the finished check made outdated", async () => {
    const root = await mount({ session: unknown });
    root.querySelector("[data-action='reply']").click();
    expect(editor(root).childElementCount).toBeGreaterThan(0);
    panel.setSession(ended);
    expect(editor(root).childElementCount).toBe(0);
  });

  test("an older report that finishes leaves a form opened after it alone", async () => {
    const root = await mount({ session: unknown });
    const older = sendReport(openReport(root, "First report"));
    const form = openReport(root, "Second report");
    older.resolve({ id: REPLY });
    await flush();
    expect(editor(root).querySelector("form")).toBe(form);
    expect(form.querySelector("textarea").value).toBe("Second report");
  });
});

test("a nickname request finishing after logout cannot restore the previous account composer", async () => {
  const root = await mount({ session: { ...session, profile: null } });
  let resolve;
  request.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const input = root.querySelector("input[name='nickname']");
  input.value = "Writer";
  input.closest("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  panel.setSession({ authenticated: false, canPost: false, profile: null });
  resolve(session);
  await flush();
  expect(root.querySelector("textarea[name='comment']")).toBeNull();
  expect(root.querySelector("[data-action='inbox']").hidden).toBe(true);
});

test("signing in refreshes ownership flags previously fetched while signed out", async () => {
  const root = await mount({}, [comment({ canEdit: false, canDelete: false })]);
  request.mockResolvedValueOnce({ items: [comment()], nextCursor: null });
  panel.setSession(session);
  await flush();
  expect(request).toHaveBeenLastCalledWith("comments", { videoId: VIDEO, sort: "top" });
  expect(root.querySelector("[data-action='edit']")).not.toBeNull();
});

test("deletion waits for explicit inline confirmation and shows a tombstone", async () => {
  const root = await mount({ session });
  root.querySelector("[data-action='delete']").click();
  expect(request.mock.calls.some(([operation]) => operation === "deleteComment")).toBe(false);
  request.mockResolvedValueOnce(comment({ deleted: true, text: "", author: null }));
  root.querySelector("[data-action='confirm-delete']").click();
  await flush();
  expect(request).toHaveBeenLastCalledWith("deleteComment", { id: ROOT });
  expect(root.querySelector(".ryd-discussion-comment-text").textContent).toBe(discussionText("deleted"));
});

test("replies preserve the root and immediate target IDs", async () => {
  const root = await mount({ session }, [comment({ replyCount: 1 })]);
  request.mockResolvedValueOnce({
    items: [comment({ id: REPLY, parentId: ROOT, replyToId: ROOT, text: "First reply" })],
    nextCursor: null,
  });
  root.querySelector("[data-action='load-replies']").click();
  await flush();
  const reply = root.querySelector(`[data-comment-id='${REPLY}']`);
  reply.querySelector("[data-action='reply']").click();
  request.mockResolvedValueOnce(
    comment({ id: "55555555-5555-5555-5555-555555555555", parentId: ROOT, replyToId: REPLY }),
  );
  submit(reply.querySelector("form"), "Nested response");
  await flush();
  expect(request.mock.calls.find(([operation]) => operation === "createComment")[1]).toMatchObject({
    parentId: ROOT,
    replyToId: REPLY,
    text: "Nested response",
  });
  expect(root.querySelectorAll(".ryd-discussion-reply")).toHaveLength(2);
});

describe("multilevel reply threads", () => {
  const CHILD = "55555555-5555-4555-8555-555555555555";
  const GRANDCHILD = "66666666-6666-4666-8666-666666666666";
  const SIBLING = "77777777-7777-4777-8777-777777777777";
  const SECOND_CHILD = "88888888-8888-4888-8888-888888888888";
  const CREATED = "99999999-9999-4999-8999-999999999999";

  const reply = (id, replyToId, second, overrides = {}) =>
    comment({
      id,
      parentId: ROOT,
      replyToId,
      text: `Reply ${second}`,
      createdAt: `2026-09-01T12:00:${String(second).padStart(2, "0")}Z`,
      ...overrides,
    });
  const row = (root, id) => root.querySelector(`[data-comment-id='${id}']`);
  const hierarchy = (root) =>
    [...root.querySelectorAll(".ryd-discussion-reply")].map((item) => [
      item.dataset.commentId,
      Number(item.dataset.replyDepth),
    ]);
  const parentButtons = (root, id) =>
    [...row(root, id).children].filter((item) => item.matches("[data-action='reply-context']"));
  const parentButton = (root, id) => parentButtons(root, id)[0];
  function expectResolvedParent(button) {
    expect(button.tagName).toBe("BUTTON");
    expect(button.hidden).toBe(false);
    expect(button.textContent).toBe("");
    expect(button.getAttribute("aria-label")).toBe(discussionText("collapseReplies"));
    expect(button.title).toBe(discussionText("collapseReplies"));
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(button.classList.contains("ryd-discussion-parent-missing")).toBe(false);
  }
  const expand = async (root) => {
    root.querySelector("[data-action='load-replies']").click();
    await flush();
  };

  test("groups each branch under its immediate target and orders siblings chronologically", async () => {
    const root = await mount({ session }, [comment({ replyCount: 6 })]);
    request.mockResolvedValueOnce({
      items: [
        reply(SECOND_CHILD, REPLY, 5),
        reply(GRANDCHILD, CHILD, 4),
        reply(SIBLING, ROOT, 2),
        reply(CHILD, REPLY, 3),
        reply(REPLY, ROOT, 1),
        reply(CREATED, null, 6),
      ],
      nextCursor: null,
    });
    await expand(root);
    expect(hierarchy(root)).toEqual([
      [REPLY, 1],
      [CHILD, 2],
      [GRANDCHILD, 3],
      [SECOND_CHILD, 2],
      [SIBLING, 1],
      [CREATED, 1],
    ]);
    const replyContainer = row(root, ROOT).querySelector(".ryd-discussion-replies");
    expect(
      [...root.querySelectorAll(".ryd-discussion-reply")].every((item) => item.parentElement === replyContainer),
    ).toBe(true);
    expect(replyContainer.querySelector("[data-action='load-replies']:not([hidden])")).toBeNull();
    expect(parentButtons(root, ROOT)).toHaveLength(0);
    for (const [id, target] of [
      [REPLY, ROOT],
      [CHILD, REPLY],
      [GRANDCHILD, CHILD],
      [SECOND_CHILD, REPLY],
      [SIBLING, ROOT],
      [CREATED, ROOT],
    ]) {
      expect(parentButtons(root, id)).toHaveLength(1);
      expect(parentButton(root, id).dataset.replyToId).toBe(target);
      expectResolvedParent(parentButton(root, id));
    }
  });

  const rails = (root, id) =>
    [...row(root, id).children].filter((item) => item.classList.contains("ryd-discussion-reply-rail"));
  const railDepths = (root, id) => rails(root, id).map((rail) => Number(rail.dataset.replyRailDepth));
  const pathSegments = (root, owner) => [...root.querySelectorAll(`[data-reply-path-owner='${owner}']`)];
  function expectActivePath(root, owner = null) {
    const segments = [...root.querySelectorAll("[data-reply-path-owner]")];
    expect(segments.length).toBeGreaterThan(0);
    if (owner) expect(pathSegments(root, owner).length).toBeGreaterThan(0);
    for (const segment of segments)
      expect(segment.classList.contains("is-path-highlighted")).toBe(
        segment.dataset.replyPathOwner === owner && !segment.closest("[hidden]"),
      );
  }
  const pointer = (target, type, relatedTarget = null) =>
    target.dispatchEvent(new MouseEvent(type, { bubbles: true, relatedTarget }));
  const visibleReplies = (root) =>
    [...root.querySelectorAll(".ryd-discussion-reply")]
      .filter((item) => !item.closest("[hidden]"))
      .map((item) => item.dataset.commentId);
  const replyToggle = (root, owner) =>
    root.querySelector(`[data-action='toggle-replies'][data-reply-owner-id='${owner}']`);

  test.each(["stem", "count"])("the unloaded root's %s starts the same guarded first reply fetch", async (entry) => {
    const root = await mount({ session }, [comment({ replyCount: 1 })]);
    const owner = row(root, ROOT);
    const stem = [...owner.children].find((item) => item.classList.contains("ryd-discussion-reply-stem"));
    const count = owner.querySelector("[data-action='load-replies']");
    expect(owner.dataset.replyHasChildren).toBe("true");
    expect(stem.dataset.replyPathOwner).toBe(ROOT);
    expect(count.textContent).toBe(discussionText("replies", [1]));
    expect(count.closest("[hidden]")).toBeNull();
    let finish;
    request.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    (entry === "stem" ? stem : count).click();
    expect(request).toHaveBeenLastCalledWith("replies", { rootId: ROOT });
    expect(count.disabled).toBe(true);
    stem.click();
    count.click();
    expect(request.mock.calls.filter(([operation]) => operation === "replies")).toHaveLength(1);
    finish({ items: [reply(REPLY, ROOT, 1)], nextCursor: null });
    await flush();
    expect(visibleReplies(root)).toEqual([REPLY]);
    expect(owner.dataset.replyCollapsed).toBe("false");
  });

  test("a connector collapses only its owner's descendants and reopens them without another request", async () => {
    const root = await mount({ session }, [comment({ replyCount: 5 })]);
    request.mockResolvedValueOnce({
      items: [
        reply(REPLY, ROOT, 1),
        reply(CHILD, REPLY, 2),
        reply(GRANDCHILD, CHILD, 3),
        reply(SECOND_CHILD, REPLY, 4),
        reply(SIBLING, ROOT, 5),
      ],
      nextCursor: null,
    });
    await expand(root);
    const descendants = [CHILD, GRANDCHILD, SECOND_CHILD].map((id) => row(root, id));
    const calls = request.mock.calls.length;
    parentButton(root, CHILD).click();
    await flush();
    expect(visibleReplies(root)).toEqual([REPLY, SIBLING]);
    expect(row(root, REPLY).dataset.replyCollapsed).toBe("true");
    expect(row(root, ROOT).hidden).toBe(false);
    const reopen = replyToggle(root, REPLY);
    expect(reopen.tagName).toBe("BUTTON");
    expect(reopen.type).toBe("button");
    expect(reopen.getAttribute("aria-expanded")).toBe("false");
    expect(reopen.textContent).toBe(discussionText("viewReplies"));
    expect(reopen.getAttribute("aria-label")).toBe(discussionText("viewReplies"));
    expect(reopen.closest("[hidden]")).toBeNull();
    reopen.focus();
    reopen.click();
    await flush();
    expect(visibleReplies(root)).toEqual([REPLY, CHILD, GRANDCHILD, SECOND_CHILD, SIBLING]);
    expect(row(root, REPLY).dataset.replyCollapsed).toBe("false");
    expect(document.activeElement).toBe(row(root, REPLY));
    expect([CHILD, GRANDCHILD, SECOND_CHILD].map((id) => row(root, id))).toEqual(descendants);
    expect(request).toHaveBeenCalledTimes(calls);
  });

  test("the loaded thread's bottom Hide replies control reopens its cached replies from the root count", async () => {
    const root = await mount({ session }, [comment({ replyCount: 3 })]);
    request.mockResolvedValueOnce({
      items: [reply(REPLY, ROOT, 1), reply(CHILD, REPLY, 2), reply(SIBLING, ROOT, 3)],
      nextCursor: null,
    });
    await expand(root);
    const calls = request.mock.calls.length;
    const hide = root.querySelector(`[data-action='collapse-replies'][data-reply-owner-id='${ROOT}']`);
    expect(hide.textContent).toBe(discussionText("collapseReplies"));
    expect(hide.closest("[hidden]")).toBeNull();
    hide.focus();
    hide.click();
    expect(visibleReplies(root)).toEqual([]);
    const reopen = replyToggle(root, ROOT);
    expect(document.activeElement).toBe(reopen);
    expect(reopen.textContent).toBe(discussionText("replies", [3]));
    expect(reopen.getAttribute("aria-label")).toBe(discussionText("loadReplies", [3]));
    expect(reopen.getAttribute("aria-expanded")).toBe("false");
    reopen.click();
    expect(visibleReplies(root)).toEqual([REPLY, CHILD, SIBLING]);
    expect(document.activeElement).toBe(row(root, ROOT));
    expect(request).toHaveBeenCalledTimes(calls);
  });

  test("outer collapse and reopen retain independent nested and sibling collapse choices", async () => {
    const root = await mount({ session }, [comment({ replyCount: 5 })]);
    request.mockResolvedValueOnce({
      items: [
        reply(REPLY, ROOT, 1),
        reply(CHILD, REPLY, 2),
        reply(GRANDCHILD, CHILD, 3),
        reply(SIBLING, ROOT, 4),
        reply(CREATED, SIBLING, 5),
      ],
      nextCursor: null,
    });
    await expand(root);
    const calls = request.mock.calls.length;
    parentButton(root, GRANDCHILD).click();
    parentButton(root, CREATED).click();
    expect(visibleReplies(root)).toEqual([REPLY, CHILD, SIBLING]);
    parentButton(root, CHILD).click();
    expect(visibleReplies(root)).toEqual([REPLY, SIBLING]);
    replyToggle(root, REPLY).click();
    expect(visibleReplies(root)).toEqual([REPLY, CHILD, SIBLING]);
    expect(row(root, CHILD).dataset.replyCollapsed).toBe("true");
    expect(row(root, SIBLING).dataset.replyCollapsed).toBe("true");
    replyToggle(root, CHILD).click();
    expect(visibleReplies(root)).toEqual([REPLY, CHILD, GRANDCHILD, SIBLING]);
    expect(row(root, CREATED).hidden).toBe(true);
    expect(request).toHaveBeenCalledTimes(calls);
  });

  test("collapsing a draft's branch moves focus out of hidden content and retains the editor", async () => {
    const root = await mount({ session }, [comment({ replyCount: 3 })]);
    request.mockResolvedValueOnce({
      items: [reply(REPLY, ROOT, 1), reply(CHILD, REPLY, 2), reply(GRANDCHILD, CHILD, 3)],
      nextCursor: null,
    });
    await expand(root);
    row(root, GRANDCHILD).querySelector("[data-action='reply']").click();
    const form = row(root, GRANDCHILD).querySelector("form");
    typeIdentityDraft(form, "Keep my branch draft");
    const input = form.querySelector("textarea");
    input.setSelectionRange(5, 12);
    const trunk = [...row(root, REPLY).children].find((item) => item.classList.contains("ryd-discussion-reply-stem"));
    trunk.click();
    expect(visibleReplies(root)).toEqual([REPLY]);
    expect(document.activeElement).toBe(replyToggle(root, REPLY));
    expect(document.activeElement.closest("[hidden]")).toBeNull();
    replyToggle(root, REPLY).click();
    expect(row(root, GRANDCHILD).querySelector("textarea")).toBe(input);
    expect(input.value).toBe("Keep my branch draft");
    expect([input.selectionStart, input.selectionEnd]).toEqual([5, 12]);
    expect(input.closest("[hidden]")).toBeNull();
  });

  test("a focused notification target reveals collapsed ancestors while preserving its own and other branches", async () => {
    const root = await mount({ session }, [comment({ replyCount: 6 })]);
    request.mockResolvedValueOnce({
      items: [
        reply(REPLY, ROOT, 1),
        reply(CHILD, REPLY, 2),
        reply(GRANDCHILD, CHILD, 3),
        reply(SECOND_CHILD, GRANDCHILD, 4),
        reply(SIBLING, ROOT, 5),
        reply(CREATED, SIBLING, 6),
      ],
      nextCursor: null,
    });
    await expand(root);
    const calls = request.mock.calls.length;
    parentButton(root, SECOND_CHILD).click();
    parentButton(root, CREATED).click();
    parentButton(root, GRANDCHILD).click();
    parentButton(root, CHILD).click();
    parentButton(root, REPLY).click();
    expect(visibleReplies(root)).toEqual([]);
    await panel.focusComment(GRANDCHILD);
    expect(visibleReplies(root)).toEqual([REPLY, CHILD, GRANDCHILD, SIBLING]);
    expect(document.activeElement).toBe(row(root, GRANDCHILD));
    expect(row(root, GRANDCHILD).dataset.replyCollapsed).toBe("true");
    expect(row(root, SIBLING).dataset.replyCollapsed).toBe("true");
    expect(row(root, SECOND_CHILD).hidden).toBe(true);
    expect(row(root, CREATED).hidden).toBe(true);
    expect(request).toHaveBeenCalledTimes(calls);
  });

  test("new reply pages respect a collapsed branch without hiding unrelated siblings", async () => {
    const root = await mount({ session }, [comment({ replyCount: 4 })]);
    request
      .mockResolvedValueOnce({
        items: [reply(REPLY, ROOT, 1), reply(CHILD, REPLY, 2)],
        nextCursor: "collapsed-history",
      })
      .mockResolvedValueOnce({
        items: [reply(GRANDCHILD, CHILD, 3), reply(SIBLING, ROOT, 4)],
        nextCursor: null,
      });
    await expand(root);
    parentButton(root, CHILD).click();
    const more = row(root, ROOT).querySelector(".ryd-discussion-replies > button");
    expect(more.textContent).toBe(discussionText("moreReplies"));
    more.click();
    await flush();
    expect(request).toHaveBeenLastCalledWith("replies", { rootId: ROOT, cursor: "collapsed-history" });
    expect(visibleReplies(root)).toEqual([REPLY, SIBLING]);
    const calls = request.mock.calls.length;
    replyToggle(root, REPLY).click();
    expect(visibleReplies(root)).toEqual([REPLY, CHILD, GRANDCHILD, SIBLING]);
    expect(request).toHaveBeenCalledTimes(calls);
  });

  test("cached root replies can reopen immediately while a More request is still pending", async () => {
    const root = await mount({ session }, [comment({ replyCount: 3 })]);
    request.mockResolvedValueOnce({
      items: [reply(REPLY, ROOT, 1), reply(CHILD, REPLY, 2)],
      nextCursor: "pending-more",
    });
    await expand(root);
    let finish;
    request.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    row(root, ROOT).querySelector(".ryd-discussion-replies > button").click();
    expect(request).toHaveBeenLastCalledWith("replies", { rootId: ROOT, cursor: "pending-more" });
    parentButton(root, REPLY).click();
    expect(visibleReplies(root)).toEqual([]);
    const reopen = replyToggle(root, ROOT);
    expect(reopen.disabled).toBe(false);
    expect(reopen.closest("[hidden]")).toBeNull();
    const calls = request.mock.calls.length;
    reopen.click();
    expect(visibleReplies(root)).toEqual([REPLY, CHILD]);
    expect(request).toHaveBeenCalledTimes(calls);
    finish({ items: [reply(SIBLING, ROOT, 3)], nextCursor: null });
    await flush();
    expect(visibleReplies(root)).toEqual([REPLY, CHILD, SIBLING]);
    expect(request).toHaveBeenCalledTimes(calls);
  });

  test("a partial branch stays visible until its arriving parent attaches it beneath a collapsed owner", async () => {
    const root = await mount({ session }, [comment({ replyCount: 5 })]);
    request
      .mockResolvedValueOnce({
        items: [reply(REPLY, ROOT, 1), reply(GRANDCHILD, CHILD, 3), reply(SECOND_CHILD, REPLY, 4)],
        nextCursor: "partial-branch",
      })
      .mockResolvedValueOnce({
        items: [reply(CHILD, REPLY, 2), reply(SIBLING, ROOT, 5)],
        nextCursor: null,
      });
    await expand(root);
    parentButton(root, SECOND_CHILD).click();
    expect(visibleReplies(root)).toEqual([REPLY, GRANDCHILD]);
    expect(row(root, GRANDCHILD).dataset.replyContext).toBe("partial");
    row(root, ROOT).querySelector(".ryd-discussion-replies > button").click();
    row(root, GRANDCHILD).querySelector("[data-action='reply']").click();
    const form = row(root, GRANDCHILD).querySelector("form");
    typeIdentityDraft(form, "Draft while the missing parent arrives");
    const input = form.querySelector("textarea");
    input.setSelectionRange(6, 11);
    await flush();
    expect(visibleReplies(root)).toEqual([REPLY, SIBLING]);
    expect(row(root, GRANDCHILD).dataset.replyContext).toBe("complete");
    expect(document.activeElement).toBe(replyToggle(root, REPLY));
    expect(document.activeElement.closest("[hidden]")).toBeNull();
    const calls = request.mock.calls.length;
    replyToggle(root, REPLY).click();
    expect(visibleReplies(root)).toEqual([REPLY, CHILD, GRANDCHILD, SECOND_CHILD, SIBLING]);
    expect(row(root, GRANDCHILD).querySelector("textarea")).toBe(input);
    expect(input.value).toBe("Draft while the missing parent arrives");
    expect([input.selectionStart, input.selectionEnd]).toEqual([6, 11]);
    expect(request).toHaveBeenCalledTimes(calls);
  });

  test("hovering a trunk, ancestor continuation or elbow highlights only their complete shared connection", async () => {
    const root = await mount({ session }, [comment({ replyCount: 5 })]);
    request.mockResolvedValueOnce({
      items: [
        reply(REPLY, ROOT, 1),
        reply(CHILD, REPLY, 2),
        reply(GRANDCHILD, CHILD, 3),
        reply(SECOND_CHILD, REPLY, 4),
        reply(SIBLING, ROOT, 5),
      ],
      nextCursor: null,
    });
    await expand(root);
    const trunk = [...row(root, ROOT).children].find((item) => item.classList.contains("ryd-discussion-reply-stem"));
    const siblingContinuation = [...row(root, REPLY).children].find((item) =>
      item.classList.contains("ryd-discussion-reply-continuation"),
    );
    const continuation = rails(root, GRANDCHILD).find((item) => item.dataset.replyRailDepth === "1");
    const elbow = parentButton(root, SIBLING);
    const unrelated = parentButton(root, SECOND_CHILD);
    const sharedConnection = [trunk, siblingContinuation, continuation, elbow];
    for (const segment of sharedConnection) expect(segment.dataset.replyPathOwner).toBe(ROOT);
    expect(unrelated.dataset.replyPathOwner).toBe(REPLY);
    expectActivePath(root);
    pointer(trunk, "pointerover");
    expectActivePath(root, ROOT);
    for (let index = 1; index < sharedConnection.length; index++) {
      const previous = sharedConnection[index - 1];
      const next = sharedConnection[index];
      pointer(previous, "pointerout", next);
      expectActivePath(root, ROOT);
      pointer(next, "pointerover", previous);
      expectActivePath(root, ROOT);
    }
    pointer(elbow, "pointerout", unrelated);
    pointer(unrelated, "pointerover", elbow);
    expectActivePath(root, REPLY);
    pointer(unrelated, "pointerout");
    expectActivePath(root);
  });

  test("connector keyboard focus and straight-segment activation collapse the correct owner", async () => {
    const root = await mount({ session }, [comment({ replyCount: 3 })]);
    request.mockResolvedValueOnce({
      items: [reply(REPLY, ROOT, 1), reply(CHILD, REPLY, 2), reply(SIBLING, ROOT, 3)],
      nextCursor: null,
    });
    await expand(root);
    const elbow = parentButton(root, CHILD);
    elbow.focus();
    expectActivePath(root, REPLY);
    elbow.blur();
    expectActivePath(root);
    elbow.focus();
    elbow.click();
    await flush();
    expect(document.activeElement).toBe(replyToggle(root, REPLY));
    expect(visibleReplies(root)).toEqual([REPLY, SIBLING]);
    expectActivePath(root, REPLY);
    replyToggle(root, REPLY).click();
    const continuation = rails(root, CHILD).find((item) => item.dataset.replyRailDepth === "1");
    expect(continuation.tabIndex).toBe(-1);
    expect(continuation.getAttribute("aria-hidden")).toBe("true");
    continuation.click();
    await flush();
    expect(visibleReplies(root)).toEqual([]);
    expect(document.activeElement).toBe(replyToggle(root, ROOT));
    expect(request.mock.calls.filter(([operation]) => operation === "comment")).toHaveLength(0);
  });

  test("pagination joins new segments to the hovered connection and refresh clears the highlight", async () => {
    const root = await mount({ session }, [comment({ replyCount: 4 })]);
    request
      .mockResolvedValueOnce({
        items: [reply(REPLY, ROOT, 1), reply(CHILD, REPLY, 2)],
        nextCursor: "more-paths",
      })
      .mockResolvedValueOnce({
        items: [reply(GRANDCHILD, CHILD, 3), reply(SIBLING, ROOT, 4)],
        nextCursor: null,
      });
    await expand(root);
    const elbow = parentButton(root, REPLY);
    pointer(elbow, "pointerover");
    expectActivePath(root, ROOT);
    row(root, ROOT).querySelector(".ryd-discussion-replies > button").click();
    await flush();
    expect(request).toHaveBeenLastCalledWith("replies", { rootId: ROOT, cursor: "more-paths" });
    expectActivePath(root, ROOT);
    expect(parentButton(root, SIBLING).classList.contains("is-path-highlighted")).toBe(true);
    expect(hierarchy(root)).toEqual([
      [REPLY, 1],
      [CHILD, 2],
      [GRANDCHILD, 3],
      [SIBLING, 1],
    ]);
    let finishRefresh;
    request.mockImplementationOnce(() => new Promise((resolve) => (finishRefresh = resolve)));
    const refreshing = panel.load();
    expectActivePath(root);
    finishRefresh({ items: [comment({ replyCount: 4 })], nextCursor: null });
    await refreshing;
    expect(root.querySelector(".is-path-highlighted")).toBeNull();
  });

  test("renders ancestor continuations through later siblings and stops at the final thread control", async () => {
    const root = await mount({ session }, [comment({ replyCount: 5 })]);
    request.mockResolvedValueOnce({
      items: [
        reply(REPLY, ROOT, 1),
        reply(CHILD, REPLY, 2),
        reply(GRANDCHILD, CHILD, 3),
        reply(SECOND_CHILD, REPLY, 4),
        reply(SIBLING, ROOT, 5),
      ],
      nextCursor: null,
    });
    await expand(root);
    expect(hierarchy(root)).toEqual([
      [REPLY, 1],
      [CHILD, 2],
      [GRANDCHILD, 3],
      [SECOND_CHILD, 2],
      [SIBLING, 1],
    ]);
    expect(row(root, ROOT).dataset.replyHasChildren).toBe("true");
    for (const [id, hasSibling, hasChildren, ancestorDepths] of [
      [REPLY, true, true, []],
      [CHILD, true, true, [1]],
      [GRANDCHILD, false, false, [1, 2]],
      [SECOND_CHILD, false, false, [1]],
      [SIBLING, true, false, []],
    ]) {
      expect(row(root, id).dataset.replyHasSibling).toBe(String(hasSibling));
      expect(row(root, id).dataset.replyHasChildren).toBe(String(hasChildren));
      expect(railDepths(root, id)).toEqual(ancestorDepths);
      for (const rail of rails(root, id)) {
        expect(rail.tagName).toBe("SPAN");
        expect(rail.getAttribute("aria-hidden")).toBe("true");
        expect(rail.textContent).toBe("");
        expect(rail.tabIndex).toBe(-1);
        expect(rail.querySelector("button, a, input")).toBeNull();
      }
    }
  });

  test("reattaching an orphan branch replaces its outdated ancestor rails", async () => {
    const root = await mount({ session }, [comment({ replyCount: 5 })]);
    request
      .mockResolvedValueOnce({
        items: [
          reply(CHILD, REPLY, 2),
          reply(GRANDCHILD, CHILD, 3),
          reply(CREATED, GRANDCHILD, 4),
          reply(SIBLING, CHILD, 5),
        ],
        nextCursor: "missing-parent",
      })
      .mockResolvedValueOnce({ items: [reply(REPLY, ROOT, 1)], nextCursor: null });
    await expand(root);
    expect(row(root, ROOT).dataset.replyHasChildren).toBe("false");
    expect(hierarchy(root)).toEqual([
      [CHILD, 1],
      [GRANDCHILD, 2],
      [CREATED, 3],
      [SIBLING, 2],
    ]);
    expect(railDepths(root, CREATED)).toEqual([2]);
    row(root, ROOT).querySelector(".ryd-discussion-replies > button").click();
    await flush();
    expect(row(root, ROOT).dataset.replyHasChildren).toBe("true");
    expect(hierarchy(root)).toEqual([
      [REPLY, 1],
      [CHILD, 2],
      [GRANDCHILD, 3],
      [CREATED, 4],
      [SIBLING, 3],
    ]);
    expect(railDepths(root, CREATED)).toEqual([1, 3]);
    expect(railDepths(root, SIBLING)).toEqual([1]);
    expect(rails(root, CREATED)[0].getAttribute("aria-hidden")).toBe("true");
  });

  test("keeps an unloaded target's reply visible and reattaches its entire branch when the next page arrives", async () => {
    const root = await mount({ session }, [comment({ replyCount: 4 })]);
    request
      .mockResolvedValueOnce({
        items: [reply(CHILD, REPLY, 3), reply(GRANDCHILD, CHILD, 4), reply(SIBLING, ROOT, 2)],
        nextCursor: "earlier-target",
      })
      .mockResolvedValueOnce({ items: [reply(REPLY, ROOT, 1), reply(CHILD, REPLY, 3)], nextCursor: null });
    await expand(root);
    expect(hierarchy(root)).toEqual([
      [SIBLING, 1],
      [CHILD, 1],
      [GRANDCHILD, 2],
    ]);
    const missing = parentButton(root, CHILD);
    expect(missing.textContent).toBe(discussionText("replyContext"));
    expect(missing.getAttribute("aria-label")).toBe(discussionText("replyContext"));
    expect(missing.title).toBe(discussionText("replyContext"));
    expect(missing.classList.contains("ryd-discussion-parent-missing")).toBe(true);
    row(root, GRANDCHILD).querySelector("[data-action='reply']").click();
    const form = row(root, GRANDCHILD).querySelector("form");
    typeIdentityDraft(form, "Keep drafting while history loads");
    const input = form.querySelector("textarea");
    input.setSelectionRange(5, 13);
    row(root, ROOT).querySelector(".ryd-discussion-replies > button").click();
    await flush();
    expect(request).toHaveBeenLastCalledWith("replies", { rootId: ROOT, cursor: "earlier-target" });
    expect(hierarchy(root)).toEqual([
      [REPLY, 1],
      [CHILD, 2],
      [GRANDCHILD, 3],
      [SIBLING, 1],
    ]);
    expect(row(root, GRANDCHILD).querySelector("textarea")).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe("Keep drafting while history loads");
    expect([input.selectionStart, input.selectionEnd]).toEqual([5, 13]);
    expectResolvedParent(parentButton(root, CHILD));
  });

  test("posting to a deep reply inserts into that branch without moving its siblings", async () => {
    const root = await mount({ session }, [comment({ replyCount: 4 })]);
    request.mockResolvedValueOnce({
      items: [reply(REPLY, ROOT, 1), reply(SIBLING, ROOT, 2), reply(CHILD, REPLY, 3), reply(GRANDCHILD, CHILD, 4)],
      nextCursor: null,
    });
    await expand(root);
    row(root, GRANDCHILD).querySelector("[data-action='reply']").click();
    request.mockResolvedValueOnce(reply(CREATED, GRANDCHILD, 5, { text: "Fourth-level response" }));
    submit(row(root, GRANDCHILD).querySelector("form"), "Fourth-level response");
    await flush();
    expect(request).toHaveBeenLastCalledWith(
      "createComment",
      expect.objectContaining({ videoId: VIDEO, parentId: ROOT, replyToId: GRANDCHILD, text: "Fourth-level response" }),
    );
    expect(hierarchy(root)).toEqual([
      [REPLY, 1],
      [CHILD, 2],
      [GRANDCHILD, 3],
      [CREATED, 4],
      [SIBLING, 1],
    ]);
    expect(row(root, CREATED).querySelector(".ryd-discussion-comment-text").textContent).toBe("Fourth-level response");
    expect(request.mock.calls.filter(([operation]) => operation === "replies")).toHaveLength(1);
  });

  test("a named connector remains keyboard accessible and focuses its owner's reopen control", async () => {
    const root = await mount({ session }, [comment({ replyCount: 3 })]);
    request.mockResolvedValueOnce({
      items: [reply(REPLY, ROOT, 1), reply(CHILD, REPLY, 2), reply(GRANDCHILD, CHILD, 3)],
      nextCursor: null,
    });
    await expand(root);
    const context = row(root, GRANDCHILD).querySelector("[data-action='reply-context']");
    expectResolvedParent(context);
    expect(context.title).not.toContain("Reply 2");
    context.focus();
    expect(document.activeElement).toBe(context);
    context.click();
    await flush();
    expect(document.activeElement).toBe(replyToggle(root, CHILD));
    expect(visibleReplies(root)).toEqual([REPLY, CHILD]);
    expect(replyToggle(root, CHILD).textContent).toBe(discussionText("viewReply"));
  });

  test.each([ROOT, null])("a direct reply with target %s can collapse its root's replies", async (target) => {
    const root = await mount({ session }, [comment({ replyCount: 1 })]);
    request.mockResolvedValueOnce({ items: [reply(REPLY, target, 1)], nextCursor: null });
    await expand(root);
    const context = parentButton(root, REPLY);
    expectResolvedParent(context);
    expect(context.type).toBe("button");
    expect(context.tabIndex).toBe(0);
    expect(context.dataset.replyToId).toBe(ROOT);
    context.focus();
    expect(document.activeElement).toBe(context);
    context.click();
    await flush();
    expect(document.activeElement).toBe(replyToggle(root, ROOT));
    expect(visibleReplies(root)).toEqual([]);
    expect(replyToggle(root, ROOT).textContent).toBe(discussionText("replies", [1]));
    expect(replyToggle(root, ROOT).getAttribute("aria-label")).toBe(discussionText("loadReplies", [1]));
    expect(hierarchy(root)).toEqual([[REPLY, 1]]);
    expect(request.mock.calls.filter(([operation]) => operation === "comment")).toHaveLength(0);
  });

  test("a missing parent connector loads its exact target and becomes an empty collapse control", async () => {
    const root = await mount({ session }, [comment({ replyCount: 2 })]);
    request.mockResolvedValueOnce({ items: [reply(CHILD, REPLY, 2)], nextCursor: null });
    await expand(root);
    const context = parentButton(root, CHILD);
    expect(context.textContent).toBe(discussionText("replyContext"));
    expect(context.dataset.replyToId).toBe(REPLY);
    request.mockImplementation(async (operation, payload) =>
      operation === "comment" && payload.id === REPLY ? reply(REPLY, ROOT, 1) : comment({ replyCount: 2 }),
    );
    context.click();
    await flush();
    expect(request.mock.calls).toContainEqual(["comment", { id: REPLY }]);
    expect(document.activeElement).toBe(row(root, REPLY));
    expectResolvedParent(parentButton(root, CHILD));
    expect(parentButton(root, CHILD).dataset.replyToId).toBe(REPLY);
    expect(hierarchy(root)).toEqual([
      [REPLY, 1],
      [CHILD, 2],
    ]);
  });

  test("collapsing a connection supersedes an in-flight deep link without replacing the visible thread", async () => {
    const root = await mount({ session }, [comment({ replyCount: 3 })]);
    request.mockResolvedValueOnce({
      items: [reply(REPLY, ROOT, 1), reply(CHILD, REPLY, 2), reply(GRANDCHILD, CHILD, 3)],
      nextCursor: null,
    });
    await expand(root);
    let finish;
    request.mockImplementation((operation) => {
      if (operation === "comment") return new Promise((resolve) => (finish = resolve));
      return Promise.resolve({ items: [], nextCursor: null });
    });
    const pending = panel.focusComment(SIBLING);
    const context = parentButton(root, GRANDCHILD);
    context.focus();
    context.click();
    await flush();
    expect(document.activeElement).toBe(replyToggle(root, CHILD));
    finish(reply(SIBLING, ROOT, 4));
    await pending;
    expect(document.activeElement).toBe(replyToggle(root, CHILD));
    expect(visibleReplies(root)).toEqual([REPLY, CHILD]);
    expect(row(root, SIBLING)).toBeNull();
    expect(hierarchy(root)).toEqual([
      [REPLY, 1],
      [CHILD, 2],
      [GRANDCHILD, 3],
    ]);
  });

  test("editing and deleting an ancestor preserves its visible descendants and their depths", async () => {
    const root = await mount({ session }, [comment({ replyCount: 3 })]);
    const ancestor = reply(REPLY, ROOT, 1);
    request.mockResolvedValueOnce({
      items: [ancestor, reply(CHILD, REPLY, 2), reply(GRANDCHILD, CHILD, 3)],
      nextCursor: null,
    });
    await expand(root);
    row(root, REPLY).querySelector("[data-action='edit']").click();
    request.mockResolvedValueOnce({ ...ancestor, text: "Edited ancestor", editedAt: "2026-09-01T12:01:00Z" });
    submit(row(root, REPLY).querySelector("form"), "Edited ancestor");
    await flush();
    expect(request).toHaveBeenLastCalledWith("editComment", { id: REPLY, text: "Edited ancestor" });
    expect(row(root, REPLY).querySelector(".ryd-discussion-comment-text").textContent).toBe("Edited ancestor");
    expect(hierarchy(root)).toEqual([
      [REPLY, 1],
      [CHILD, 2],
      [GRANDCHILD, 3],
    ]);
    row(root, REPLY).querySelector("[data-action='delete']").click();
    request.mockResolvedValueOnce({ ...ancestor, deleted: true, text: "", author: null });
    row(root, REPLY).querySelector("[data-action='confirm-delete']").click();
    await flush();
    expect(request).toHaveBeenLastCalledWith("deleteComment", { id: REPLY });
    expect(row(root, REPLY).querySelector(".ryd-discussion-comment-text").textContent).toBe(discussionText("deleted"));
    expect(hierarchy(root)).toEqual([
      [REPLY, 1],
      [CHILD, 2],
      [GRANDCHILD, 3],
    ]);
    row(root, GRANDCHILD).querySelector("[data-action='reply']").click();
    expect(row(root, GRANDCHILD).querySelector("textarea")).not.toBeNull();
  });

  test("a focused deep link shows its ancestry and merges loaded history without duplicate rows", async () => {
    const root = await mount({ session }, [comment({ replyCount: 4 })]);
    const replies = [
      reply(REPLY, ROOT, 1),
      reply(SIBLING, ROOT, 2),
      reply(CHILD, REPLY, 3),
      reply(GRANDCHILD, CHILD, 4),
    ];
    request.mockImplementation(async (operation, payload) => {
      if (operation === "comment")
        return payload.id === ROOT ? comment({ replyCount: 4 }) : replies.find((item) => item.id === payload.id);
      if (operation === "replies") return { items: replies, nextCursor: null };
      return { items: [], nextCursor: null };
    });
    await panel.focusComment(GRANDCHILD);
    expect(hierarchy(root)).toEqual([
      [REPLY, 1],
      [CHILD, 2],
      [GRANDCHILD, 3],
    ]);
    expect(document.activeElement).toBe(row(root, GRANDCHILD));
    expect(row(root, GRANDCHILD).classList.contains("is-highlighted")).toBe(true);
    await expand(root);
    expect(hierarchy(root)).toEqual([
      [REPLY, 1],
      [CHILD, 2],
      [GRANDCHILD, 3],
      [SIBLING, 1],
    ]);
    expect(root.querySelectorAll(".is-highlighted")).toHaveLength(1);
  });

  test("a focused link survives unavailable ancestry and reattaches when ordinary history supplies it", async () => {
    const root = await mount({ session }, [comment({ replyCount: 4 })]);
    const replies = [
      reply(REPLY, ROOT, 1),
      reply(SIBLING, ROOT, 2),
      reply(CHILD, REPLY, 3),
      reply(GRANDCHILD, CHILD, 4),
    ];
    request.mockImplementation(async (operation, payload) => {
      if (operation === "comment") {
        if (payload.id === ROOT) return comment({ replyCount: 4 });
        if (payload.id === REPLY) throw { code: "not_found" };
        return replies.find((item) => item.id === payload.id);
      }
      if (operation === "replies") return { items: replies, nextCursor: null };
      return { items: [], nextCursor: null };
    });
    await panel.focusComment(GRANDCHILD);
    expect(hierarchy(root)).toEqual([
      [CHILD, 1],
      [GRANDCHILD, 2],
    ]);
    expect(document.activeElement).toBe(row(root, GRANDCHILD));
    await expand(root);
    expect(hierarchy(root)).toEqual([
      [REPLY, 1],
      [CHILD, 2],
      [GRANDCHILD, 3],
      [SIBLING, 1],
    ]);
    expect(root.querySelectorAll(`[data-comment-id='${GRANDCHILD}']`)).toHaveLength(1);
  });

  test("overlapping history replaces a focused ancestor's deleted text and its descendant's context", async () => {
    const root = await mount({ session }, [comment({ replyCount: 3 })]);
    const replies = [reply(REPLY, ROOT, 1), reply(CHILD, REPLY, 2), reply(GRANDCHILD, CHILD, 3)];
    request.mockImplementation(async (operation, payload) => {
      if (operation === "comment")
        return payload.id === ROOT ? comment({ replyCount: 3 }) : replies.find((item) => item.id === payload.id);
      if (operation === "replies")
        return {
          items: [replies[0], { ...replies[1], deleted: true, text: "", author: null }, replies[2]],
          nextCursor: null,
        };
      return { items: [], nextCursor: null };
    });
    await panel.focusComment(GRANDCHILD);
    expect(row(root, CHILD).querySelector(".ryd-discussion-comment-text").textContent).toBe("Reply 2");
    expectResolvedParent(parentButton(root, GRANDCHILD));
    expect(parentButton(root, GRANDCHILD).title).not.toContain("Reply 2");
    await expand(root);
    expect(row(root, CHILD).querySelector(".ryd-discussion-comment-text").textContent).toBe(discussionText("deleted"));
    expect(row(root, CHILD).querySelector(".ryd-discussion-author").textContent).toBe(discussionText("deleted"));
    expect(row(root, CHILD).querySelector("[data-action='edit']")).toBeNull();
    const context = row(root, GRANDCHILD).querySelector("[data-action='reply-context']");
    expectResolvedParent(context);
    expect(context.getAttribute("aria-label")).not.toContain("Writer");
    expect(context.title).not.toContain("Writer");
    expect(context.title).not.toContain("Reply 2");
    expect(root.querySelectorAll(`[data-comment-id='${CHILD}']`)).toHaveLength(1);
  });

  test.each(["edit", "delete"])("an older reply page cannot undo a completed local %s", async (action) => {
    const root = await mount({ session }, [comment({ replyCount: 4 })]);
    const ancestor = reply(CHILD, REPLY, 2);
    request.mockResolvedValueOnce({
      items: [reply(REPLY, ROOT, 1), ancestor, reply(GRANDCHILD, CHILD, 3)],
      nextCursor: "remaining",
    });
    await expand(root);
    let finishPage;
    request.mockImplementation((operation) => {
      if (operation === "replies") return new Promise((resolve) => (finishPage = resolve));
      return Promise.resolve(
        action === "edit"
          ? { ...ancestor, text: "Updated while loading", editedAt: "2026-09-01T12:01:00Z" }
          : { ...ancestor, deleted: true, text: "", author: null },
      );
    });
    row(root, ROOT).querySelector(".ryd-discussion-replies > button").click();
    row(root, CHILD).querySelector(`[data-action='${action}']`).click();
    if (action === "edit") submit(row(root, CHILD).querySelector("form"), "Updated while loading");
    else row(root, CHILD).querySelector("[data-action='confirm-delete']").click();
    await flush();
    finishPage({ items: [reply(CHILD, REPLY, 2), reply(SIBLING, ROOT, 4)], nextCursor: null });
    await flush();
    const expected = action === "edit" ? "Updated while loading" : discussionText("deleted");
    expect(row(root, CHILD).querySelector(".ryd-discussion-comment-text").textContent).toBe(expected);
    expectResolvedParent(parentButton(root, GRANDCHILD));
    expect(parentButton(root, GRANDCHILD).title).not.toContain("Reply 2");
    expect(parentButton(root, GRANDCHILD).title).not.toContain("Updated while loading");
    expect(hierarchy(root)).toEqual([
      [REPLY, 1],
      [CHILD, 2],
      [GRANDCHILD, 3],
      [SIBLING, 1],
    ]);
  });

  test("loading another root page preserves an expanded branch and its active reply draft", async () => {
    const root = await mount({ session }, [comment({ replyCount: 3 })]);
    request.mockResolvedValueOnce({ items: [comment({ replyCount: 3 })], nextCursor: "more-roots" });
    await panel.load();
    request.mockResolvedValueOnce({
      items: [reply(REPLY, ROOT, 1), reply(CHILD, REPLY, 2), reply(GRANDCHILD, CHILD, 3)],
      nextCursor: null,
    });
    await expand(root);
    row(root, GRANDCHILD).querySelector("[data-action='reply']").click();
    const form = row(root, GRANDCHILD).querySelector("form");
    typeIdentityDraft(form, "Draft while loading more threads");
    const input = form.querySelector("textarea");
    input.setSelectionRange(6, 11);
    request.mockResolvedValueOnce({ items: [comment({ id: SIBLING, text: "Another thread" })], nextCursor: null });
    root.querySelector(".ryd-discussion-more").click();
    await flush();
    expect(request).toHaveBeenLastCalledWith("comments", { videoId: VIDEO, sort: "top", cursor: "more-roots" });
    expect(row(root, GRANDCHILD).querySelector("textarea")).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe("Draft while loading more threads");
    expect([input.selectionStart, input.selectionEnd]).toEqual([6, 11]);
    expect(hierarchy(root)).toEqual([
      [REPLY, 1],
      [CHILD, 2],
      [GRANDCHILD, 3],
    ]);
    expect(row(root, SIBLING).querySelector(".ryd-discussion-comment-text").textContent).toBe("Another thread");
  });

  test("an in-flight sorted list updates a focused root's reply count and applies the returned root order", async () => {
    const root = await mount({ session }, []);
    let finishList;
    request.mockImplementation((operation) => {
      if (operation === "comments") return new Promise((resolve) => (finishList = resolve));
      if (operation === "comment") return Promise.resolve(comment({ replyCount: 0 }));
      return Promise.resolve({ items: [reply(REPLY, ROOT, 1)], nextCursor: null });
    });
    root.querySelector("[data-sort='new']").click();
    await panel.focusComment(ROOT);
    const focused = row(root, ROOT);
    expect(focused.querySelector("[data-action='load-replies']").hidden).toBe(true);
    expect([...focused.children].some((item) => item.classList.contains("ryd-discussion-reply-stem"))).toBe(false);
    finishList({
      items: [
        comment({ id: SIBLING, text: "Newer root", createdAt: "2026-09-01T12:02:00Z" }),
        comment({ replyCount: 4 }),
      ],
      nextCursor: null,
    });
    await flush();
    expect(request.mock.calls).toContainEqual(["comments", { videoId: VIDEO, sort: "new" }]);
    expect([...root.querySelector(".ryd-discussion-comments").children].map((item) => item.dataset.commentId)).toEqual([
      SIBLING,
      ROOT,
    ]);
    expect(row(root, ROOT)).toBe(focused);
    expect(document.activeElement).toBe(focused);
    const loadReplies = focused.querySelector("[data-action='load-replies']");
    expect(loadReplies.hidden).toBe(false);
    expect(loadReplies.textContent).toBe(discussionText("replies", [4]));
    expect(loadReplies.getAttribute("aria-label")).toBe(discussionText("loadReplies", [4]));
    const stem = [...focused.children].find((item) => item.classList.contains("ryd-discussion-reply-stem"));
    expect(stem.dataset.replyPathOwner).toBe(ROOT);
    stem.click();
    await flush();
    expect(request).toHaveBeenLastCalledWith("replies", { rootId: ROOT });
    expect(hierarchy(root)).toEqual([[REPLY, 1]]);
  });

  test.each(["edited", "hidden"])(
    "stale history cannot undo a completed reaction while retaining a remotely %s reply",
    async (remoteChange) => {
      const root = await mount({ session }, [comment({ replyCount: 1 })]);
      const target = reply(REPLY, ROOT, 1, { author: otherSession.profile, likes: 0, dislikes: 0 });
      let finishHistory;
      request.mockImplementation((operation, payload) => {
        if (operation === "comment") return Promise.resolve(payload.id === ROOT ? comment({ replyCount: 1 }) : target);
        if (operation === "replies") return new Promise((resolve) => (finishHistory = resolve));
        if (operation === "react") return Promise.resolve({ commentId: REPLY, likes: 1, dislikes: 0, myReaction: 1 });
        return Promise.resolve({ items: [], nextCursor: null });
      });
      await panel.focusComment(REPLY);
      root.querySelector("[data-action='load-replies']").click();
      row(root, REPLY).querySelector("[data-reaction='1']").click();
      await flush();
      expect(row(root, REPLY).querySelector("[data-reaction='1']").getAttribute("aria-pressed")).toBe("true");
      finishHistory({
        items: [
          {
            ...target,
            likes: 0,
            myReaction: 0,
            ...(remoteChange === "edited"
              ? { text: "Updated by the author", editedAt: "2026-09-01T12:01:00Z" }
              : { hidden: true, text: "" }),
          },
        ],
        nextCursor: null,
      });
      await flush();
      const refreshed = row(root, REPLY);
      expect(root.querySelectorAll(`[data-comment-id='${REPLY}']`)).toHaveLength(1);
      if (remoteChange === "edited") {
        expect(refreshed.querySelector(".ryd-discussion-comment-text").textContent).toBe("Updated by the author");
        expect(refreshed.querySelector("[data-reaction='1']").textContent).toBe("1");
        expect(refreshed.querySelector("[data-reaction='1']").getAttribute("aria-pressed")).toBe("true");
      } else {
        expect(refreshed.querySelector(".ryd-discussion-comment-text").textContent).toBe(
          discussionText("hiddenByModerator"),
        );
        expect(refreshed.querySelector("[data-reaction]")).toBeNull();
      }
    },
  );
});

test("posting a reply preserves loaded pages and merges the next page without duplicating the new reply", async () => {
  const previous = Array.from({ length: 21 }, (_, index) =>
    comment({
      id: `${String(index + 10).padStart(8, "0")}-1111-4111-8111-111111111111`,
      parentId: ROOT,
      replyToId: ROOT,
      text: `Reply ${index + 1}`,
      createdAt: `2026-09-01T12:00:${String(index).padStart(2, "0")}Z`,
    }),
  );
  const created = comment({
    id: REPLY,
    parentId: ROOT,
    replyToId: ROOT,
    text: "Newest reply",
    createdAt: "2026-09-01T12:01:00Z",
  });
  const root = await mount({ session }, [comment({ replyCount: 21 })]);
  request.mockImplementation(async (operation, payload) => {
    if (operation === "createComment") return created;
    if (operation === "replies")
      return payload.cursor
        ? { items: [previous[20], created], nextCursor: null }
        : { items: previous.slice(0, 20), nextCursor: "remaining-replies" };
    return { items: [], nextCursor: null };
  });
  root.querySelector("[data-action='load-replies']").click();
  await flush();
  root.querySelector("[data-action='reply']").click();
  submit(root.querySelector(".ryd-discussion-inline-editor form"), created.text);
  await flush();
  expect(root.querySelectorAll(".ryd-discussion-reply")).toHaveLength(21);
  expect(root.querySelector(`[data-comment-id='${REPLY}']`).textContent).toContain(created.text);
  expect(request.mock.calls.filter(([operation]) => operation === "replies")).toHaveLength(1);
  root.querySelector(".ryd-discussion-replies > button").click();
  await flush();
  expect(request).toHaveBeenLastCalledWith("replies", { rootId: ROOT, cursor: "remaining-replies" });
  expect([...root.querySelectorAll(".ryd-discussion-reply")].map((row) => row.dataset.commentId)).toEqual([
    ...previous.map((item) => item.id),
    REPLY,
  ]);
});

test("posting while the first reply page is loading keeps the new reply when that page arrives", async () => {
  const thread = comment({ replyCount: 1 });
  const root = await mount({ session }, [thread]);
  const previous = comment({ id: REPLY, parentId: ROOT, replyToId: ROOT, text: "Previous reply" });
  const created = comment({
    id: "55555555-5555-4555-8555-555555555555",
    parentId: ROOT,
    replyToId: ROOT,
    text: "New reply",
    createdAt: "2026-09-01T12:00:00.001Z",
  });
  let resolveReplies;
  request.mockImplementation((operation) => {
    if (operation === "replies")
      return new Promise((resolve) => {
        resolveReplies = resolve;
      });
    return Promise.resolve(created);
  });
  root.querySelector("[data-action='load-replies']").click();
  root.querySelector("[data-action='reply']").click();
  submit(root.querySelector(".ryd-discussion-inline-editor form"), created.text);
  await flush();
  expect(root.querySelector(`[data-comment-id='${created.id}']`)).not.toBeNull();
  resolveReplies({ items: [previous], nextCursor: null });
  await flush();
  expect([...root.querySelectorAll(".ryd-discussion-reply")].map((row) => row.dataset.commentId)).toEqual([
    REPLY,
    created.id,
  ]);
  expect(thread.replyCount).toBe(2);
});

test("a reply to an unopened thread remains visible and lets a failed history fetch be retried", async () => {
  const root = await mount({ session }, [comment({ replyCount: 0 })]);
  const previous = comment({ id: REPLY, parentId: ROOT, replyToId: ROOT, text: "Earlier reply" });
  const created = comment({
    id: "55555555-5555-4555-8555-555555555555",
    parentId: ROOT,
    replyToId: ROOT,
    text: "New reply",
    createdAt: "2026-09-01T12:01:00Z",
  });
  request.mockResolvedValueOnce(created).mockRejectedValueOnce({ code: "unavailable" });
  root.querySelector("[data-action='reply']").click();
  submit(root.querySelector(".ryd-discussion-inline-editor form"), created.text);
  await flush();
  expect(root.querySelector(`[data-comment-id='${created.id}']`)).not.toBeNull();
  const showReplies = root.querySelector("[data-action='load-replies']");
  expect(showReplies.hidden).toBe(false);
  expect(showReplies.disabled).toBe(false);
  request.mockResolvedValueOnce({ items: [previous, created], nextCursor: null });
  showReplies.click();
  await flush();
  expect([...root.querySelectorAll(".ryd-discussion-reply")].map((row) => row.dataset.commentId)).toEqual([
    REPLY,
    created.id,
  ]);
  expect(showReplies.hidden).toBe(true);
});

test("posting fetches unopened history even when the root count predates another user's reply", async () => {
  const thread = comment();
  const root = await mount({ session }, [thread]);
  const previous = comment({
    id: "55555555-5555-4555-8555-555555555555",
    parentId: ROOT,
    replyToId: ROOT,
    text: "Another user's reply",
    createdAt: "2026-09-01T12:00:00Z",
  });
  const created = comment({ id: REPLY, parentId: ROOT, replyToId: ROOT, text: "First reply" });
  request.mockResolvedValueOnce(created).mockResolvedValueOnce({ items: [previous, created], nextCursor: null });
  root.querySelector("[data-action='reply']").click();
  submit(root.querySelector(".ryd-discussion-inline-editor form"), created.text);
  await flush();
  expect(root.querySelector(`[data-comment-id='${REPLY}']`)).not.toBeNull();
  expect(root.querySelector(`[data-comment-id='${previous.id}']`)).not.toBeNull();
  expect(request).toHaveBeenLastCalledWith("replies", { rootId: ROOT });
  expect(thread.replyCount).toBe(2);
});

test("top/new sorting discards the prior pagination cursor", async () => {
  const root = await mount();
  root.querySelector(".ryd-discussion-sort > [data-sort='new']").click();
  await flush();
  expect(request).toHaveBeenLastCalledWith("comments", { videoId: VIDEO, sort: "new" });
});

test("sort order is a labelled toggle-button group that reloads only when the order changes", async () => {
  const root = await mount();
  const group = root.querySelector(".ryd-discussion-toolbar > .ryd-discussion-sort");
  expect(root.querySelector(".ryd-discussion-toolbar select")).toBeNull();
  expect(group.getAttribute("role")).toBe("group");
  expect(group.getAttribute("aria-label")).toBe(discussionText("sort"));
  const [top, newest] = group.querySelectorAll("button");
  expect([top.textContent, newest.textContent]).toEqual([discussionText("top"), discussionText("new")]);
  expect([top.type, newest.type]).toEqual(["button", "button"]);
  expect([top.getAttribute("aria-pressed"), newest.getAttribute("aria-pressed")]).toEqual(["true", "false"]);
  const requests = request.mock.calls.length;
  top.click();
  await flush();
  expect(request).toHaveBeenCalledTimes(requests);
  newest.click();
  await flush();
  expect([top.getAttribute("aria-pressed"), newest.getAttribute("aria-pressed")]).toEqual(["false", "true"]);
  expect(request).toHaveBeenLastCalledWith("comments", { videoId: VIDEO, sort: "new" });
  top.click();
  await flush();
  expect([top.getAttribute("aria-pressed"), newest.getAttribute("aria-pressed")]).toEqual(["true", "false"]);
  expect(request).toHaveBeenLastCalledWith("comments", { videoId: VIDEO, sort: "top" });
});

test("an obsolete response cannot render after panel destruction", async () => {
  const root = await mount();
  let resolve;
  request.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const loading = panel.load();
  panel.destroy();
  resolve({ items: [comment({ text: "Late response" })] });
  await loading;
  expect(root.textContent).not.toContain("Late response");
  expect(document.getElementById("ryd-discussion-panel")).toBeNull();
});

test("the notifications tab shows the on-demand unread count without a live inbox", async () => {
  const root = await mount({ session });
  request.mockImplementation(async (operation) => {
    if (operation === "notifications")
      return {
        items: [{ id: REPLY, type: "reply", actorNickname: "Reader", createdAt: "2026-09-01T12:00:00Z", read: false }],
        nextCursor: null,
        unreadCount: 1,
      };
    if (operation === "readNotifications") return { unreadCount: 0, revision: "2" };
    return { items: [], nextCursor: null };
  });
  const tab = root.querySelector("[data-action='inbox']");
  expect(tab.textContent).toBe("Notifications");
  tab.click();
  await flush();
  expect(tab.textContent).toBe("Notifications (1)");
  root.querySelector(".ryd-discussion-notification button").click();
  await flush();
  expect(tab.textContent).toBe("Notifications");
});

test("moderators can review reports and issue explicit scoped actions", async () => {
  const root = await mount({ session: { ...session, isModerator: true } });
  request.mockResolvedValueOnce({
    items: [{ id: REPLY, comment: comment(), reason: "spam", authorSuspended: false }],
    nextCursor: null,
  });
  root.querySelector("[data-action='moderation']").click();
  await flush();
  request.mockResolvedValueOnce(comment({ hidden: true }));
  root.querySelector("[data-action='hide']").click();
  await flush();
  expect(request.mock.calls).toContainEqual(["moderateComment", { id: ROOT, hidden: true }]);
});

test("Russian UI follows the YouTube document language", async () => {
  document.documentElement.lang = "ru-RU";
  const root = await mount({ session }, [comment({ author: otherSession.profile })]);
  expect(root.querySelector("h2").textContent).toBe("Комментарии RYD");
  expect(root.querySelector("[data-action='post']").textContent).toBe("Отправить");
  expect(root.querySelector("[data-reaction='1']").getAttribute("aria-label")).toContain("Нравится");
});

test("the author's own comments show read-only reaction counts instead of controls", async () => {
  const root = await mount({ session }, [comment({ canEdit: false, canDelete: false })]);
  expect(root.querySelector("[data-reaction]")).toBeNull();
  const counts = [...root.querySelectorAll("[data-reaction-count]")];
  expect(counts.map((count) => [count.tagName, count.dataset.reactionCount, count.textContent])).toEqual([
    ["SPAN", "1", "2"],
    ["SPAN", "-1", "1"],
  ]);
  expect(counts.map((count) => count.getAttribute("aria-label"))).toEqual(["Like (2)", "Dislike (1)"]);
  expect(counts.some((count) => count.hasAttribute("aria-pressed"))).toBe(false);
  expect(root.querySelector("[data-action='edit']")).not.toBeNull();
  expect(root.querySelector("[data-action='delete']")).not.toBeNull();
});

test("a suspended author can delete but cannot edit their own public comment", async () => {
  const root = await mount({ session: { ...session, profile: { ...session.profile, suspended: true } } });
  expect(root.querySelector("[data-action='edit']")).toBeNull();
  expect(root.querySelector("[data-action='delete']")).not.toBeNull();
});

test("own comments use client-side ownership, not server flags, for edit and delete", async () => {
  const root = await mount({ session }, [
    comment({ author: otherSession.profile, canEdit: true, canDelete: true }),
    comment({ id: REPLY, canEdit: false, canDelete: false }),
  ]);
  const other = root.querySelector(`[data-comment-id="${ROOT}"]`);
  const own = root.querySelector(`[data-comment-id="${REPLY}"]`);
  expect(other.querySelector("[data-action='edit'], [data-action='delete']")).toBeNull();
  expect(other.querySelector("[data-reaction]")).not.toBeNull();
  expect(own.querySelector("[data-action='edit']")).not.toBeNull();
  expect(own.querySelector("[data-action='delete']")).not.toBeNull();
  expect(own.querySelector("[data-reaction]")).toBeNull();
  expect(other.querySelector("[data-reaction-count]")).toBeNull();
  expect(own.querySelectorAll("[data-reaction-count]")).toHaveLength(2);
});

test("a signed-in account without a discussion profile owns no comments", async () => {
  const root = await mount({ session: { ...session, profile: null } }, [comment({ author: { nickname: "Other" } })]);
  expect(root.querySelector("[data-action='edit'], [data-action='delete']")).toBeNull();
  expect(root.querySelector("[data-reaction='1']")).not.toBeNull();
});

test("revoking voting access resets reactions but keeps their controls", async () => {
  const root = await mount({}, [comment({ author: otherSession.profile, myReaction: 1 })]);
  panel.setPermissions({ reactions: false });
  expect(root.querySelector("[data-reaction='1']").getAttribute("aria-pressed")).toBe("false");
  panel.setPermissions({ reactions: true });
  expect(root.querySelector("[data-reaction='1']").getAttribute("aria-pressed")).toBe("false");
});

describe("reactions without Firefox website activity", () => {
  beforeEach(() => {
    global.chrome = { runtime: { sendMessage: jest.fn(async () => ({ success: true })) } };
  });
  afterEach(() => delete global.chrome);

  test("a click asks for permission in context and reacts only after the grant", async () => {
    const root = await mount({ reactionsAllowed: false }, [comment({ author: otherSession.profile })]);
    root.querySelector("[data-reaction='1']").click();
    await flush();
    expect(request.mock.calls.some(([operation]) => operation === "react")).toBe(false);
    const continued = root.querySelector("[data-action='voteOptIn-consent']");
    expect(continued).not.toBeNull();
    expect(continued.closest("[data-comment-id]").dataset.commentId).toBe(ROOT);
    expect(root.textContent).toContain(discussionText("reactionConsentRequired"));
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    continued.click();
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({ message: "ryd_open_consent", feature: "voteOptIn" });
    expect(request.mock.calls.some(([operation]) => operation === "react")).toBe(false);
    request.mockResolvedValueOnce({ commentId: ROOT, likes: 3, dislikes: 1, myReaction: 1 });
    panel.setPermissions({ reactions: true });
    await flush();
    expect(request.mock.calls.filter(([operation]) => operation === "react")).toEqual([
      ["react", { id: ROOT, value: 1 }],
    ]);
    expect(root.querySelector("[data-action='voteOptIn-consent']")).toBeNull();
    expect(root.querySelector("[data-reaction='1']").getAttribute("aria-pressed")).toBe("true");
    panel.setPermissions({ reactions: false });
    panel.setPermissions({ reactions: true });
    await flush();
    expect(request.mock.calls.filter(([operation]) => operation === "react")).toHaveLength(1);
  });

  test("only the latest pending reaction is sent after the grant", async () => {
    const video = mountPlaybackPosition(15.1);
    const root = await mount({ reactionsAllowed: false }, [comment({ author: otherSession.profile })]);
    root.querySelector("[data-reaction='1']").click();
    video.currentTime = 21.2;
    root.querySelector("[data-reaction='-1']").click();
    video.currentTime = 37.3;
    request.mockResolvedValueOnce({ commentId: ROOT, likes: 2, dislikes: 2, myReaction: -1 });
    panel.setPermissions({ reactions: true });
    await flush();
    expect(request.mock.calls.filter(([operation]) => operation === "react")).toEqual([
      ["react", { id: ROOT, value: -1, playbackPosition: 21 }],
    ]);
  });

  test("a newer pending reaction moves the prompt and a grant clears every prompt", async () => {
    const other = comment({ id: REPLY, author: otherSession.profile, text: "Second comment" });
    const root = await mount({ reactionsAllowed: false }, [comment({ author: otherSession.profile }), other]);
    const prompt = (id) => root.querySelector(`[data-comment-id="${id}"] [data-action='voteOptIn-consent']`);
    root.querySelector(`[data-comment-id="${ROOT}"] [data-reaction='1']`).click();
    root.querySelector(`[data-comment-id="${REPLY}"] [data-reaction='-1']`).click();
    expect(prompt(ROOT)).toBeNull();
    expect(prompt(REPLY)).not.toBeNull();
    request.mockResolvedValueOnce({ commentId: REPLY, likes: 0, dislikes: 1, myReaction: -1 });
    panel.setPermissions({ reactions: true });
    await flush();
    expect(root.querySelector("[data-action='voteOptIn-consent']")).toBeNull();
    expect(request.mock.calls.filter(([operation]) => operation === "react")).toEqual([
      ["react", { id: REPLY, value: -1 }],
    ]);
  });

  test("closing the panel before a grant drops the pending reaction", async () => {
    const root = await mount({ reactionsAllowed: false }, [comment({ author: otherSession.profile })]);
    root.querySelector("[data-reaction='1']").click();
    panel.destroy();
    panel.setPermissions({ reactions: true });
    await flush();
    expect(request.mock.calls.some(([operation]) => operation === "react")).toBe(false);
  });

  test("a reaction finishing after a reload updates the reloaded comment", async () => {
    const root = await mount({ reactionsAllowed: false }, [comment({ author: otherSession.profile })]);
    root.querySelector("[data-reaction='1']").click();
    let finish;
    request.mockImplementation(async (operation) => {
      if (operation === "react") return new Promise((resolve) => (finish = resolve));
      return { items: [comment({ author: otherSession.profile })], nextCursor: null };
    });
    panel.setPermissions({ reactions: true });
    await panel.load();
    finish({ commentId: ROOT, likes: 3, dislikes: 1, myReaction: 1 });
    await flush();
    expect(root.querySelector("[data-reaction='1']").getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector("[data-reaction='1']").textContent).toBe("3");
  });

  async function mountExpandedReply() {
    const reply = comment({ id: REPLY, parentId: ROOT, author: otherSession.profile, text: "A reply" });
    const root = await mount({ reactionsAllowed: false }, [comment({ author: otherSession.profile, replyCount: 1 })]);
    request.mockImplementation(async (operation) => {
      if (operation === "replies") return { items: [reply], nextCursor: null };
      if (operation === "react") return { commentId: REPLY, likes: 3, dislikes: 1, myReaction: 1 };
      return { items: [comment({ author: otherSession.profile, replyCount: 1 })], nextCursor: null };
    });
    root.querySelector("[data-action='load-replies']").click();
    await flush();
    return root;
  }

  const replyReaction = (root) => root.querySelector(`[data-comment-id="${REPLY}"] [data-reaction='1']`);

  test("a pending reaction on a reply is sent after the grant and the reply stays expanded", async () => {
    const root = await mountExpandedReply();
    replyReaction(root).click();
    await flush();
    expect(root.querySelector(`[data-comment-id="${REPLY}"] [data-action='voteOptIn-consent']`)).not.toBeNull();
    panel.setPermissions({ reactions: true });
    await flush();
    expect(request.mock.calls.filter(([operation]) => operation === "react")).toEqual([
      ["react", { id: REPLY, value: 1 }],
    ]);
    expect(replyReaction(root).getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector("[data-action='voteOptIn-consent']")).toBeNull();
  });

  test("a pending reaction is sent even when its row was rebuilt before the grant", async () => {
    const root = await mountExpandedReply();
    replyReaction(root).click();
    await panel.load();
    expect(replyReaction(root)).toBeNull();
    panel.setPermissions({ reactions: true });
    await flush();
    expect(request.mock.calls.filter(([operation]) => operation === "react")).toEqual([
      ["react", { id: REPLY, value: 1 }],
    ]);
  });

  test("revoking access resets reply reactions in place", async () => {
    const root = await mountExpandedReply();
    panel.setPermissions({ reactions: true });
    replyReaction(root).click();
    await flush();
    expect(replyReaction(root).getAttribute("aria-pressed")).toBe("true");
    panel.setPermissions({ reactions: false });
    expect(replyReaction(root).getAttribute("aria-pressed")).toBe("false");
  });
});

test("moderators can restore comments and authoring from dismissed report history", async () => {
  const root = await mount({ session: { ...session, isModerator: true } });
  request.mockImplementation(async (operation, payload) => {
    if (operation === "reports" && payload.status === "resolved")
      return { items: [{ id: REPLY, comment: comment({ hidden: true }), reason: "spam", authorSuspended: true }] };
    return { items: [] };
  });
  root.querySelector("[data-action='moderation']").click();
  await flush();
  const filter = root.querySelector("[data-action='report-status']");
  filter.value = "resolved";
  filter.dispatchEvent(new Event("change"));
  await flush();
  expect(root.querySelector("[data-action='dismiss']")).toBeNull();
  expect(root.querySelector("[data-action='unban']")).not.toBeNull();
  root.querySelector("[data-action='restore']").click();
  await flush();
  expect(request.mock.calls).toContainEqual(["moderateComment", { id: ROOT, hidden: false }]);
  expect(root.querySelector("[data-action='report-status']").value).toBe("resolved");
});

describe("YouTube-native control styling", () => {
  const stylesheet = readFileSync(join(__dirname, "../../content-style.css"), "utf8");
  const chipSelectors = [
    ".ryd-discussion .ryd-discussion-header-actions > .ryd-discussion-button",
    ".ryd-discussion .ryd-discussion-sort > .ryd-discussion-button",
    ".ryd-discussion .ryd-discussion-toolbar > .ryd-discussion-button",
  ];

  function stylesheetRule(selectors) {
    const selectorText = selectors.join(", ");
    for (const [, selector, body] of stylesheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (selector.replace(/\s+/g, " ").trim() === selectorText) return body;
    }
    return "";
  }

  test("renders the tabs, sort orders and refresh action as YouTube chips", async () => {
    const root = await mount({ session });
    expect(root.querySelector(".ryd-discussion-header-actions > [data-action='discussion']")).not.toBeNull();
    expect(root.querySelector(".ryd-discussion-toolbar > .ryd-discussion-sort > [data-sort='top']")).not.toBeNull();
    expect(root.querySelector(".ryd-discussion-toolbar > button.ryd-discussion-button")).not.toBeNull();
    const chip = stylesheetRule(chipSelectors);
    expect(chip).toContain("min-block-size: 32px");
    expect(chip).toContain("border-radius: 8px");
    expect(chip).toContain("background: var(--ryd-discussion-surface)");
    expect(chip).toContain("font-weight: 500");
    expect(stylesheetRule(chipSelectors.map((selector) => `${selector}:hover`))).toContain(
      "background: var(--ryd-discussion-hover)",
    );
    const focus = stylesheetRule(chipSelectors.map((selector) => `${selector}:focus-visible`));
    expect(focus).toContain("outline: 2px solid var(--ryd-discussion-fg)");
    expect(focus).toContain("outline-offset: 2px");
  });

  test("inverts the selected tab and sort order like a selected YouTube chip", () => {
    const selected = stylesheetRule(chipSelectors.slice(0, 2).map((selector) => `${selector}[aria-pressed="true"]`));
    expect(selected).toContain("background: var(--ryd-discussion-fg)");
    expect(selected).toContain("color: var(--ryd-discussion-bg)");
    expect(stylesheet).not.toContain("inset 0 -2px var(--ryd-discussion-accent)");
  });

  test("keeps the Shorts close button beside the title while no tab is visible", () => {
    const tabRow = stylesheetRule([".ryd-discussion-shorts .ryd-discussion-header-actions"]);
    const closeOnly = stylesheetRule([
      ".ryd-discussion-shorts .ryd-discussion-header-actions:not(:has(> [data-action]:not([hidden])))",
    ]);
    expect(tabRow).toContain("width: 100%");
    expect(closeOnly).toContain("width: auto");
  });

  test("renders the nickname save action as a YouTube pill button", async () => {
    const root = await mount({ session: { ...session, profile: { ...session.profile, nickname: null } } });
    expect(root.querySelector(".ryd-discussion-form-actions > .ryd-discussion-primary").textContent).toBe(
      discussionText("nicknameSave"),
    );
    const pill = stylesheetRule([".ryd-discussion .ryd-discussion-form-actions > .ryd-discussion-button"]);
    expect(pill).toContain("min-block-size: 36px");
    expect(pill).toContain("border-radius: 18px");
  });

  test.each([
    ["light", [".ryd-discussion", ".ryd-discussion-popup", ".ryd-discussion-toast"]],
    ["dark", ["html[dark] .ryd-discussion", "html[dark] .ryd-discussion-popup", "html[dark] .ryd-discussion-toast"]],
  ])("prefers YouTube's current %s theme variables before the legacy names", (_, selectors) => {
    const tokens = stylesheetRule(selectors).replace(/\s+/g, "");
    for (const [token, variable, legacy] of [
      ["bg", "base-background", "base-background"],
      ["fg", "text-primary", "text-primary"],
      ["surface", "additive-background", "badge-chip-background"],
      ["hover", "button-chip-background-hover", "button-chip-background-hover"],
      ["accent", "call-to-action", "call-to-action"],
    ]) {
      expect(tokens).toContain(
        `--ryd-discussion-${token}:var(--yt-sys-color-baseline--${variable},var(--yt-spec-${legacy},`,
      );
    }
  });
});

describe("members who cannot post right now", () => {
  const anonymous = { authenticated: false, canPost: false, isModerator: false, membershipTier: "none", profile: null };
  const ended = { ...anonymous, signInEnded: true };
  const composer = (root) => root.querySelector(".ryd-discussion-composer");
  const offers = (root) =>
    root.querySelectorAll(".ryd-discussion-why, .ryd-discussion-composer a, a[href*='patreon.com']").length;
  const action = (root) => composer(root).querySelector("[data-action='sign-in-again']");

  afterEach(() => {
    delete global.chrome;
  });

  test("an ended sign-in shows one button and no offer, also when replying", async () => {
    const root = await mount({ session: ended });
    expect(composer(root).textContent).toContain(english.signInEnded_message.message);
    expect(action(root).textContent).toBe(english.signInEnded_action.message);
    expect(offers(root)).toBe(0);
    root.querySelector("[data-action='reply']").click();
    const reply = root.querySelector(".ryd-discussion-inline-editor");
    expect(reply.querySelector("[data-action='sign-in-again']")).not.toBeNull();
    expect(reply.textContent).not.toContain(discussionText("tierRequired"));

    const sendMessage = jest.fn((request, callback) => callback({ success: true }));
    global.chrome = { runtime: { sendMessage } };
    action(root).click();
    await flush();
    expect(sendMessage).toHaveBeenCalledWith({ message: "ryd_sign_in_again" }, expect.any(Function));
  });

  test("a root draft stays visible while the sign-in is ended and can be posted afterwards", async () => {
    const root = await mount({ session });
    typeIdentityDraft(identityForm(root, "root"), "Half-written thought");
    panel.setSession({ ...anonymous, pending: true });
    panel.setSession(ended);
    await flush();
    const form = identityForm(root, "root");
    expect(form.querySelector("textarea").value).toBe("Half-written thought");
    typeIdentityDraft(form, "Finished thought");
    expect(form.querySelector("[type='submit']").disabled).toBe(true);
    panel.setSession({ ...anonymous, pending: true });
    await flush();
    expect(offers(root)).toBe(0);
    panel.setSession(session);
    await flush();
    expect(identityForm(root, "root").querySelector("textarea").value).toBe("Finished thought");
    expect(identityForm(root, "root").querySelector("[type='submit']").disabled).toBe(false);
  });

  test.each(["reply", "edit"])("a %s draft returns after signing in again", async (kind) => {
    const root = await mount({ session });
    typeIdentityDraft(identityForm(root, kind), "Unsent words");
    panel.setSession(ended);
    await flush();
    panel.setSession(session);
    await flush();
    expect(identityForm(root, kind).querySelector("textarea").value).toBe("Unsent words");
  });

  test("another account signing in never receives the interrupted draft", async () => {
    const root = await mount({ session });
    typeIdentityDraft(identityForm(root, "root"), "Private draft for first account");
    panel.setSession(ended);
    panel.setSession(otherSession);
    await flush();
    expect(identityForm(root, "root").querySelector("textarea").value).toBe("");
  });

  test("a suspended member sees the suspension instead of an offer", async () => {
    const suspended = { ...session, canPost: false, profile: { ...session.profile, suspended: true } };
    const root = await mount({ session: suspended });
    expect(composer(root).textContent).toBe(discussionText("suspended"));
    expect(offers(root)).toBe(0);
    root.querySelector("[data-action='reply']").click();
    expect(root.querySelector(".ryd-discussion-inline-editor").textContent).toBe(discussionText("suspended"));
  });

  test.each([
    ["supporter", 0],
    ["none", 2],
  ])("a signed-in %s account can check its membership again and sees %i offer elements", async (tier, count) => {
    const root = await mount({ session: { ...anonymous, authenticated: true, membershipTier: tier } });
    expect(composer(root).textContent).toContain(english.membershipRefresh_hint.message);
    expect(action(root).textContent).toBe(english.membershipRefresh_action.message);
    expect(offers(root)).toBe(count);
  });

  test("nothing is offered before the account state is known", async () => {
    const root = await mount({ session: { ...anonymous, pending: true } });
    expect(composer(root).hidden).toBe(true);
    expect(composer(root).childElementCount).toBe(0);
    panel.setSession(anonymous);
    expect(composer(root).hidden).toBe(false);
    expect(offers(root)).toBe(2);
    expect(action(root)).toBeNull();
  });
});

test.each([
  [{ hidden: true }, "hiddenByModerator"],
  [{ deleted: true }, "deleted"],
  [{ deleted: true, hidden: true }, "deleted"],
])("a removed comment %j says who removed it", async (state, key) => {
  const root = await mount({}, [comment({ ...state, text: "", author: null })]);
  expect(root.querySelector(".ryd-discussion-comment-text").textContent).toBe(discussionText(key));
  expect(root.querySelector(".ryd-discussion-author").textContent).toBe(discussionText(key));
});

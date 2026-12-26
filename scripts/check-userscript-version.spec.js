const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { USERSCRIPT_PATH, main, needsVersionBump } = require("./check-userscript-version");

const userscript = (version, body = "start();") =>
  `// ==UserScript==\n// @version      ${version}\n// ==/UserScript==\n${body}\n`;

test.each([
  ["the same file", userscript("1.0.0"), false],
  ["only different line endings", userscript("1.0.0").replace(/\n/g, "\r\n"), false],
  ["changed code with a new version", userscript("1.0.1", "changed();"), false],
  ["changed code with the released version", userscript("1.0.0", "changed();"), true],
])("%s", (_name, current, expected) => {
  expect(needsVersionBump(userscript("1.0.0"), current)).toBe(expected);
});

test("rejects a userscript without a version", () => {
  expect(() => needsVersionBump(userscript("1.0.0"), "start();")).toThrow("no @version");
});

describe("in a repository", () => {
  let root;
  const git = (date, ...args) =>
    execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], {
      cwd: root,
      env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
      stdio: "pipe",
    });
  const write = (source) => fs.writeFileSync(path.join(root, USERSCRIPT_PATH), source);
  const release = (tag, source, date) => {
    write(source);
    git(date, "add", ".");
    git(date, "commit", "-m", tag);
    git(date, "tag", tag);
  };

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "ryd-userscript-version-"));
    fs.mkdirSync(path.dirname(path.join(root, USERSCRIPT_PATH)), { recursive: true });
    git("2026-01-01T00:00:00Z", "init", "--quiet");
    jest.spyOn(console, "log").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(root, { recursive: true, force: true });
  });

  test("compares with the newest tag", () => {
    release("v2.0", userscript("1.0.0"), "2026-01-01T00:00:00Z");
    release("v1.9-hotfix", userscript("1.0.1", "second();"), "2026-01-02T00:00:00Z");

    expect(main(root)).toBe(0);
    write(userscript("1.0.1", "third();"));
    expect(main(root)).toBe(1);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("still version 1.0.1"));
    write(userscript("1.0.2", "third();"));
    expect(main(root)).toBe(0);
  });

  test("fails when no tag was fetched", () => {
    expect(() => main(root)).toThrow("No release tag found");
  });
});

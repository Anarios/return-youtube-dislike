const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { USERSCRIPT_PATH, main, needsVersionBump } = require("./check-userscript-version");

const userscript = (version, body = "start();") =>
  `// ==UserScript==\n// @version      ${version}\n// ==/UserScript==\n${body}\n`;

test.each([
  ["the same file", "1.0.0", userscript("1.0.0"), false],
  ["only different line endings", "1.0.0", userscript("1.0.0").replace(/\n/g, "\r\n"), false],
  ["changed code with the same version", "1.0.0", userscript("1.0.0", "changed();"), true],
  ["changed code with a higher version", "1.0.0", userscript("1.0.1", "changed();"), false],
  ["changed code with a lower version", "1.0.1", userscript("1.0.0", "changed();"), true],
  ["a higher version with more digits", "3.2.9", userscript("3.2.10", "changed();"), false],
  ["a lower version with fewer digits", "3.2.10", userscript("3.2.9", "changed();"), true],
  ["a higher version with fewer parts", "3.2.9", userscript("3.3", "changed();"), false],
  ["an equal version with more parts", "3.2", userscript("3.2.0", "changed();"), true],
])("%s", (_name, baseVersion, current, expected) => {
  expect(needsVersionBump(userscript(baseVersion), current)).toBe(expected);
});

test.each([
  ["without a version", "start();", "no @version"],
  ["with a version that is not numeric", userscript("1.0.1-beta"), "not numeric"],
])("rejects a userscript %s", (_name, current, message) => {
  expect(() => needsVersionBump(userscript("1.0.0"), current)).toThrow(message);
});

describe("in a repository", () => {
  let root;
  const git = (...args) =>
    execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], {
      cwd: root,
      stdio: "pipe",
    });
  const write = (source) => fs.writeFileSync(path.join(root, USERSCRIPT_PATH), source);
  const commit = (source) => {
    write(source);
    git("add", ".");
    git("commit", "-m", "Change the userscript");
  };

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "ryd-userscript-version-"));
    fs.mkdirSync(path.dirname(path.join(root, USERSCRIPT_PATH)), { recursive: true });
    git("init", "--quiet");
    jest.spyOn(console, "log").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(root, { recursive: true, force: true });
  });

  test("rejects a second change that keeps the version of the base commit", () => {
    commit(userscript("1.0.0"));
    git("tag", "release");
    commit(userscript("1.0.1", "second();"));
    expect(main("HEAD^1", root)).toBe(0);

    commit(userscript("1.0.1", "third();"));
    expect(main("HEAD^1", root)).toBe(1);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("version 1.0.1 is not higher"));

    write(userscript("1.0.2", "third();"));
    expect(main("HEAD^1", root)).toBe(0);
  });

  test("fails when the base commit is missing", () => {
    commit(userscript("1.0.0"));
    expect(() => main("HEAD^1", root)).toThrow("HEAD^1");
  });
});

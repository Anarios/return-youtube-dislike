const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const REPOSITORY_ROOT = path.resolve(__dirname, "..");
const USERSCRIPT_PATH = "Extensions/UserScript/Return Youtube Dislike.user.js";

function readVersion(source) {
  const version = source.match(/^\/\/ @version\s+(\S+)\s*$/m)?.[1];
  if (!version) throw new Error("The userscript has no @version line.");
  return version;
}

function needsVersionBump(released, current) {
  const normalize = (source) => source.replace(/\r\n/g, "\n");
  return normalize(released) !== normalize(current) && readVersion(released) === readVersion(current);
}

function git(root, ...args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

function main(root = REPOSITORY_ROOT) {
  const tag = git(root, "for-each-ref", "--sort=-creatordate", "--count=1", "--format=%(refname:short)", "refs/tags");
  if (!tag.trim()) throw new Error("No release tag found. Fetch the tags first: git fetch --tags");

  const released = git(root, "show", `${tag.trim()}:${USERSCRIPT_PATH}`);
  const current = fs.readFileSync(path.join(root, USERSCRIPT_PATH), "utf8");
  if (needsVersionBump(released, current)) {
    console.error(
      `ERROR The userscript changed since ${tag.trim()} but is still version ${readVersion(current)}, so installed ` +
        "copies would not update. Raise Extensions/UserScript/userscript-version.json and run npm run build:userscript.",
    );
    return 1;
  }
  console.log(`Userscript ${readVersion(current)} checked against ${tag.trim()}.`);
  return 0;
}

if (require.main === module) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(`ERROR ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { USERSCRIPT_PATH, main, needsVersionBump };

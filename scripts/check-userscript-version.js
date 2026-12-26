const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const REPOSITORY_ROOT = path.resolve(__dirname, "..");
const USERSCRIPT_PATH = "Extensions/UserScript/Return Youtube Dislike.user.js";
const DEFAULT_BASE = "origin/main";

function readVersion(source) {
  const version = source.match(/^\/\/ @version\s+(\S+)\s*$/m)?.[1];
  if (!version) throw new Error("The userscript has no @version line.");
  if (!/^\d+(\.\d+)*$/.test(version)) throw new Error(`The userscript version ${version} is not numeric.`);
  return version;
}

function isHigherVersion(version, baseVersion) {
  const parts = version.split(".").map(Number);
  const baseParts = baseVersion.split(".").map(Number);
  for (let index = 0; index < Math.max(parts.length, baseParts.length); index++) {
    const difference = (parts[index] ?? 0) - (baseParts[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

function needsVersionBump(base, current) {
  const normalize = (source) => source.replace(/\r\n/g, "\n");
  return normalize(base) !== normalize(current) && !isHigherVersion(readVersion(current), readVersion(base));
}

function main(baseRevision = DEFAULT_BASE, root = REPOSITORY_ROOT) {
  const base = execFileSync("git", ["show", `${baseRevision}:${USERSCRIPT_PATH}`], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: "pipe",
  });
  const current = fs.readFileSync(path.join(root, USERSCRIPT_PATH), "utf8");
  if (needsVersionBump(base, current)) {
    console.error(
      `ERROR The userscript differs from ${baseRevision}, which has version ${readVersion(base)}, but its version ` +
        `${readVersion(current)} is not higher, so installed copies would not update. ` +
        "Raise Extensions/UserScript/userscript-version.json and run npm run build:userscript.",
    );
    return 1;
  }
  console.log(`Userscript ${readVersion(current)} checked against ${baseRevision}.`);
  return 0;
}

if (require.main === module) {
  try {
    process.exitCode = main(process.argv[2]);
  } catch (error) {
    console.error(`ERROR ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { USERSCRIPT_PATH, main, needsVersionBump };

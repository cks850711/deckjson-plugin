/* Version invariants, asserted at the start of every build so a mismatch fails loudly instead of
 * shipping. Obsidian only accepts x.y.z, finds a release by a tag equal to the manifest version,
 * and uses versions.json to pick a release an older app can still run. Each check below is one
 * way those three have been seen to drift apart.
 *
 * Exported for esbuild.config.mjs, which also needs the version for the build banner.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => JSON.parse(readFileSync(join(root, f), "utf8"));
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function git(...args) {
  try {
    return execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

function cmp(a, b) {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

export function checkVersion() {
  const manifest = read("manifest.json");
  const pkg = read("package.json");
  const versions = read("versions.json");
  const v = manifest.version;
  const errors = [];

  if (!SEMVER.test(v)) errors.push(`manifest.json version "${v}" is not x.y.z (Obsidian accepts nothing else).`);
  if (pkg.version !== v) errors.push(`package.json version "${pkg.version}" differs from manifest.json "${v}". Bump with npm version, not by hand.`);
  for (const k of Object.keys(versions))
    if (!SEMVER.test(k)) errors.push(`versions.json key "${k}" is not x.y.z.`);
  if (versions[v] !== manifest.minAppVersion)
    errors.push(`versions.json has no "${v}": "${manifest.minAppVersion}" entry. Bump with npm version, not by hand.`);

  /* Tags are only compared when they exist and are well formed. The latest tag is the last
     published version; the working version may equal it (nothing changed since) or be ahead. */
  const tags = (git("tag", "--list") ?? "").split("\n").filter((t) => SEMVER.test(t));
  const latest = tags.sort(cmp).pop();
  if (latest && SEMVER.test(v) && cmp(v, latest) < 0)
    errors.push(`manifest.json version ${v} is lower than the latest tag ${latest}.`);
  const exact = git("describe", "--tags", "--exact-match", "HEAD");
  if (exact && SEMVER.test(exact) && exact !== v)
    errors.push(`HEAD is tagged ${exact} but manifest.json says ${v}.`);

  if (errors.length) {
    console.error("[deckjson] version check failed:\n  " + errors.join("\n  "));
    process.exit(1);
  }
  return { version: v, minAppVersion: manifest.minAppVersion };
}

/* Run directly (the pre-commit hook does), it prints nothing on success: the exit code is the
   answer, and a failure is reported by checkVersion() itself. */
if (process.argv[1] === fileURLToPath(import.meta.url)) checkVersion();

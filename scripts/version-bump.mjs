/* Runs as npm's "version" hook: `npm version patch|minor|major` (or an explicit x.y.z) has
 * already written package.json and package-lock.json; this carries the same number into
 * manifest.json and records it in versions.json. Adapted from the official sample plugin.
 *
 * .npmrc sets git-tag-version=false, so npm neither commits nor tags. Tagging is part of
 * publishing a release and is done by hand, after the commit, with no "v" prefix: the tag has to
 * be exactly the manifest's version or Obsidian will not find the release.
 *
 * The decision of which number to use is not made here: it is the argument to `npm version`.
 * check-version.mjs asserts, at the start of every build, that the three files still agree.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function cmp(a, b) {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/** Pure part: the new text of manifest.json and versions.json for `target`, or an Error. */
export function carryVersion(manifestText, versionsText, target) {
  if (!SEMVER.test(target ?? ""))
    throw new Error(`"${target}" is not x.y.z. Obsidian accepts nothing else in manifest.json; a beta version belongs only in the release assets (see the release process).`);
  const manifest = JSON.parse(manifestText);
  const versions = JSON.parse(versionsText);
  if (typeof manifest.minAppVersion !== "string" || !manifest.minAppVersion)
    throw new Error("manifest.json has no minAppVersion to record in versions.json.");
  const known = Object.keys(versions).filter((k) => SEMVER.test(k)).sort(cmp).pop();
  if (known && cmp(target, known) < 0)
    throw new Error(`versions.json already lists ${known}, which is newer than ${target}.`);
  manifest.version = target;
  /* One entry per release, even when minAppVersion has not moved. Redundant entries do not change
     which version an older app picks, and an entry for every version is what check-version.mjs
     asserts, so a hand-edited manifest that skipped this script is caught at build time. */
  versions[target] = manifest.minAppVersion;
  return {
    manifest: JSON.stringify(manifest, null, 2) + "\n",
    versions: JSON.stringify(versions, null, 2) + "\n",
  };
}

/** Reads and writes the two files under `dir`. Nothing is written when the check fails. */
export function bumpFiles(dir, target) {
  const mf = join(dir, "manifest.json");
  const vf = join(dir, "versions.json");
  const out = carryVersion(readFileSync(mf, "utf8"), readFileSync(vf, "utf8"), target);
  writeFileSync(mf, out.manifest);
  writeFileSync(vf, out.versions);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const target = process.env.npm_package_version;
  if (!target) {
    console.error("Run this through npm: npm version patch|minor|major|x.y.z");
    process.exit(1);
  }
  try {
    bumpFiles(process.cwd(), target);
  } catch (e) {
    console.error(`[deckjson] version bump failed: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}

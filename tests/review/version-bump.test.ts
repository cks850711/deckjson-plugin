// W16: the `version` hook carries one number into manifest.json and versions.json so that the three
// files check-version.mjs compares cannot drift apart. The decision of the number is not tested here:
// it is whatever `npm version` was given (the release process keeps that with the maintainer).
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { bumpFiles, carryVersion } from "../../scripts/version-bump.mjs";

const root = resolve(__dirname, "../..");
const manifest = readFileSync(join(root, "manifest.json"), "utf8");
const versions = readFileSync(join(root, "versions.json"), "utf8");
const current = (JSON.parse(manifest) as { version: string }).version;
const listed = Object.keys(JSON.parse(versions) as object);
// One patch above the live version: a fixed number would stop being new once the plugin reaches it.
const next = current.replace(/\d+$/, (n) => String(Number(n) + 1));

describe("W16 version-bump: carryVersion", () => {
	it("W16 writes the new version into manifest and adds one versions entry with minAppVersion", () => {
		const out = carryVersion(manifest, versions, next);
		const m = JSON.parse(out.manifest) as Record<string, string>;
		const v = JSON.parse(out.versions) as Record<string, string>;
		expect(m.version).toBe(next);
		expect(Object.keys(v)).toEqual([...listed, next]);
		expect(v[next]).toBe(m.minAppVersion);
		expect(v[current]).toBe(m.minAppVersion);
	});
	it("W16 keeps every other manifest field and the two-space layout with a final newline", () => {
		const before = JSON.parse(manifest) as Record<string, unknown>;
		const after = JSON.parse(carryVersion(manifest, versions, next).manifest) as Record<string, unknown>;
		expect({ ...after, version: before.version }).toEqual(before);
		expect(carryVersion(manifest, versions, current).manifest).toBe(manifest);
		expect(carryVersion(manifest, versions, current).versions).toBe(versions);
	});
	it("W16 records the same entry even when minAppVersion did not move", () => {
		const a = JSON.parse(carryVersion(manifest, versions, next).versions) as Record<string, string>;
		expect(a[next]).toBeTruthy();
		expect(a[next]).toBe(a[current]);
	});
	it("W16 refuses anything that is not x.y.z (a beta never goes into the default branch)", () => {
		for (const bad of ["0.2.0-beta.1", "v0.2.0", "0.2", "1.0.0+b", "", "01.2.3"])
			expect(() => carryVersion(manifest, versions, bad)).toThrow(/x\.y\.z/);
		expect(() => carryVersion(manifest, versions, undefined as unknown as string)).toThrow();
	});
	it("W16 refuses a version older than one versions.json already lists", () => {
		const two = JSON.stringify({ "0.1.0": "1.8.7", "0.3.0": "1.8.7" });
		expect(() => carryVersion(manifest, two, "0.2.9")).toThrow(/newer/);
		expect(() => carryVersion(manifest, two, "0.3.1")).not.toThrow();
	});
	it("W16 refuses a manifest without minAppVersion instead of writing undefined", () => {
		const broken = JSON.stringify({ ...(JSON.parse(manifest) as object), minAppVersion: undefined });
		expect(() => carryVersion(broken, versions, next)).toThrow(/minAppVersion/);
	});
});

describe("W16 version-bump: the script as npm runs it", () => {
	const setup = () => {
		const dir = mkdtempSync(join(tmpdir(), "djp-bump-"));
		writeFileSync(join(dir, "manifest.json"), manifest);
		writeFileSync(join(dir, "versions.json"), versions);
		return dir;
	};
	const run = (dir: string, version: string | undefined) => {
		const env = { ...process.env };
		delete env.npm_package_version;
		if (version !== undefined) env.npm_package_version = version;
		return execFileSync("node", [join(root, "scripts/version-bump.mjs")], { cwd: dir, env, stdio: "pipe" });
	};
	it("W16 reads npm_package_version and rewrites both files in the working folder", () => {
		const dir = setup();
		run(dir, next);
		expect((JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as { version: string }).version).toBe(next);
		expect(Object.keys(JSON.parse(readFileSync(join(dir, "versions.json"), "utf8")) as object)).toEqual([...listed, next]);
	});
	it("W16 exits non-zero and writes nothing when not run through npm or given a bad number", () => {
		const dir = setup();
		expect(() => run(dir, undefined)).toThrow();
		expect(() => run(dir, `${next}-rc.1`)).toThrow();
		expect(readFileSync(join(dir, "manifest.json"), "utf8")).toBe(manifest);
		expect(readFileSync(join(dir, "versions.json"), "utf8")).toBe(versions);
	});
	it("W16 bumpFiles leaves the manifest version and its versions.json entry in agreement", () => {
		const dir = setup();
		bumpFiles(dir, next);
		const m = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as Record<string, string>;
		const v = JSON.parse(readFileSync(join(dir, "versions.json"), "utf8")) as Record<string, string>;
		expect(m.version).toBe(next);
		expect(v[m.version as string]).toBe(m.minAppVersion);
	});
});

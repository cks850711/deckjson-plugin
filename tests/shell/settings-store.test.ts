import { describe, expect, it } from "vitest";
import { GRID_DEFAULTS } from "../../src/core/model/grid";
import { FALLBACK_PROFILE_DEFAULTS, defaultProfile } from "../../src/core/model/profile";
import { DEFAULT_SETTINGS, SettingsStore, readSettings, storedForm, type SettingsPersist } from "../../src/shell/settings";

// T02: the plugin's settings live in the plugin's data file. What is read from it may be anything (an
// older version, a hand edit, a half-written file), so every bad value falls back to its default on
// its own; what the editor changes (the grid, the remembered new-deck profile) is kept and handed
// back the next time an editor is mounted.

/** A data file in memory; `saves` is every document written, in order. */
function memoryFile(initial: unknown = null, opts: { failLoad?: boolean; failSave?: boolean; delayMs?: number } = {}) {
	let data: unknown = initial;
	const saves: unknown[] = [];
	let running = 0;
	let overlapped = false;
	const ctl = { failSave: opts.failSave ?? false };
	const persist: SettingsPersist = {
		load: () => (opts.failLoad ? Promise.reject(new Error("unreadable")) : Promise.resolve(data)),
		save: async (d) => {
			if (++running > 1) overlapped = true;
			if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
			running--;
			if (ctl.failSave) throw new Error("disk full");
			data = JSON.parse(JSON.stringify(d));
			saves.push(data);
		},
	};
	return { persist, saves, ctl, file: () => data, overlapped: () => overlapped };
}

describe("T02 reading the data file", () => {
	it.each([null, undefined, 7, "text", [], [1, 2]])("T02 %j is not a settings document: the defaults", (bad) => {
		expect(readSettings(bad)).toEqual(DEFAULT_SETTINGS);
	});

	it("T02 each bad value falls back on its own and good ones are kept", () => {
		const s = readSettings({ exportLocation: "elsewhere", exportFolder: 12, grid: "x", profile: [] });
		expect(s).toEqual(DEFAULT_SETTINGS);
		const kept = readSettings({ exportLocation: "folder", exportFolder: "Exports/2026", grid: 5 });
		expect(kept.exportLocation).toBe("folder");
		expect(kept.exportFolder).toBe("Exports/2026");
		expect(kept.grid).toBeNull();
	});

	it("T02 the three places a file may go are all accepted", () => {
		for (const loc of ["attachment", "beside", "folder"] as const) expect(readSettings({ exportLocation: loc }).exportLocation).toBe(loc);
	});

	it("T02 a stored grid is cleaned like the editor cleans it: bad numbers and colours become the defaults", () => {
		const s = readSettings({ grid: { on: true, size: -4, sub: "x", major: 9999, color: "nope" } });
		expect(s.grid).toEqual({ ...GRID_DEFAULTS, on: true, major: 200 });
	});

	it("T02 a stored profile is kept only when it is one, and is cleaned", () => {
		expect(readSettings({ profile: { format: "other" } }).profile).toBeNull();
		const p = readSettings({ profile: { format: "deckjson-profile", version: 1, name: "Mine", stage: { w: 99999, h: 540 } } }).profile;
		expect(p?.name).toBe("Mine");
		expect(p?.stage.h).toBe(540);
		expect(p?.stage.w).not.toBe(99999);
	});

	it("T02 what is written back leaves out the grid and the profile when there are none", () => {
		expect(storedForm(DEFAULT_SETTINGS)).toEqual({ exportLocation: "attachment", exportFolder: "" });
		const doc = storedForm({ ...DEFAULT_SETTINGS, grid: { ...GRID_DEFAULTS } });
		expect(doc).toHaveProperty("grid");
		expect(readSettings(doc).grid).toEqual(GRID_DEFAULTS);
	});
});

describe("T02 the settings store", () => {
	it("T02 opens with the defaults when there is no file, and when the file cannot be read", async () => {
		expect((await SettingsStore.open(memoryFile().persist)).value).toEqual(DEFAULT_SETTINGS);
		const broken = await SettingsStore.open(memoryFile(null, { failLoad: true }).persist);
		expect(broken.value).toEqual(DEFAULT_SETTINGS);
	});

	it("T02 the editor's settings carry only what is set, as copies the editor cannot use to change the store", async () => {
		const mem = memoryFile();
		const store = await SettingsStore.open(mem.persist);
		expect(store.editorSettings()).toEqual({});
		store.saveGrid({ ...GRID_DEFAULTS, on: true });
		const given = store.editorSettings();
		expect(given.grid).toEqual({ ...GRID_DEFAULTS, on: true });
		(given.grid as { on: boolean }).on = false;
		expect(store.editorSettings().grid).toEqual({ ...GRID_DEFAULTS, on: true });
	});

	it("T02 a grid change is written and a new store reads it back", async () => {
		const mem = memoryFile();
		const store = await SettingsStore.open(mem.persist);
		store.saveGrid({ ...GRID_DEFAULTS, on: true, snap: false, size: 20 });
		await store.idle();
		const again = await SettingsStore.open(mem.persist);
		expect(again.editorSettings().grid).toEqual({ ...GRID_DEFAULTS, on: true, snap: false, size: 20 });
	});

	it("T02 many quick changes are written one after the other and the last one wins", async () => {
		const mem = memoryFile(null, { delayMs: 5 });
		const store = await SettingsStore.open(mem.persist);
		for (let n = 1; n <= 5; n++) store.saveGrid({ ...GRID_DEFAULTS, size: n * 10 });
		await store.idle();
		expect(mem.overlapped()).toBe(false);
		expect((mem.file() as { grid: { size: number } }).grid.size).toBe(50);
	});

	it("T02 a remembered profile is kept, handed to the editor and forgotten again", async () => {
		const mem = memoryFile();
		const store = await SettingsStore.open(mem.persist);
		const profile = { ...defaultProfile(FALLBACK_PROFILE_DEFAULTS), name: "Wide" };
		expect(await store.rememberProfile(profile)).toBe(true);
		expect(store.editorSettings().profile).toEqual(profile);
		expect((await SettingsStore.open(mem.persist)).editorSettings().profile).toEqual(profile);
		expect(await store.rememberProfile(null)).toBe(true);
		expect(store.editorSettings()).toEqual({});
		expect((await SettingsStore.open(mem.persist)).editorSettings()).toEqual({});
	});

	it("T02 a profile that cannot be written is reported as not kept and is not remembered in memory either", async () => {
		const store = await SettingsStore.open(memoryFile(null, { failSave: true }).persist);
		expect(await store.rememberProfile(defaultProfile(FALLBACK_PROFILE_DEFAULTS))).toBe(false);
		expect(store.editorSettings()).toEqual({});
	});

	it("T02 an export setting is written and read back; the grid and profile beside it stay", async () => {
		const mem = memoryFile();
		const store = await SettingsStore.open(mem.persist);
		store.saveGrid({ ...GRID_DEFAULTS, on: true });
		await store.update({ exportLocation: "folder", exportFolder: "Exports" });
		const again = (await SettingsStore.open(mem.persist)).value;
		expect(again.exportLocation).toBe("folder");
		expect(again.exportFolder).toBe("Exports");
		expect(again.grid?.on).toBe(true);
	});

	it("T02 a failing save does not stop later saves, and the failed change stays in memory for the next one", async () => {
		const mem = memoryFile();
		const store = await SettingsStore.open(mem.persist);
		mem.ctl.failSave = true;
		await expect(store.update({ exportFolder: "A" })).rejects.toThrow("disk full");
		mem.ctl.failSave = false;
		await store.update({ exportLocation: "folder" });
		expect(mem.saves).toHaveLength(1);
		expect(mem.file()).toMatchObject({ exportLocation: "folder", exportFolder: "A" });
	});
});

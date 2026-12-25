// @vitest-environment happy-dom
import type { App, Plugin } from "obsidian";
import { describe, expect, it } from "vitest";
import { createSettingsTabClass, type SettingsApi } from "../../src/shell/settings-tab";
import { SettingsStore, type SettingsPersist } from "../../src/shell/settings";
import { settingsStringsFor } from "../../src/shell/settings-i18n";
import type { FolderProblem } from "../../src/shell/export-folder";

// T02: the settings page. Obsidian 1.13 and later read `getSettingDefinitions()` to draw the page and to
// find its settings in the settings search; older versions call `display()`. Both must show the same
// settings, and both refuse a folder name the file system would refuse (F03) while it is typed.
// The Obsidian classes are stand-ins; what is checked is what the page asks of them.

class StubTab {
	containerEl = document.createElement("div");
	constructor(readonly app: unknown, readonly plugin: unknown) {}
}

class StubComponent {
	value = "";
	disabled = false;
	placeholder = "";
	options: Record<string, string> = {};
	inputEl = document.createElement("input");
	private fn: ((v: string) => unknown) | null = null;
	setValue(v: string): this { this.value = v; this.inputEl.value = v; return this; }
	setPlaceholder(v: string): this { this.placeholder = v; return this; }
	setDisabled(d: boolean): this { this.disabled = d; return this; }
	addOptions(o: Record<string, string>): this { this.options = o; return this; }
	onChange(fn: (v: string) => unknown): this { this.fn = fn; return this; }
	fire(v: string): unknown { this.value = v; return this.fn?.(v); }
}

class StubToggle {
	value = false;
	private fn: ((v: boolean) => unknown) | null = null;
	setValue(v: boolean): this { this.value = v; return this; }
	onChange(fn: (v: boolean) => unknown): this { this.fn = fn; return this; }
	fire(v: boolean): unknown { this.value = v; return this.fn?.(v); }
}

class StubSetting {
	static made: StubSetting[] = [];
	settingEl = document.createElement("div");
	descEl = document.createElement("div");
	name = "";
	desc = "";
	dropdown: StubComponent | null = null;
	text: StubComponent | null = null;
	toggle: StubToggle | null = null;
	constructor(readonly parent: HTMLElement) { StubSetting.made.push(this); parent.appendChild(this.settingEl); this.settingEl.appendChild(this.descEl); }
	setName(n: string): this { this.name = n; return this; }
	setDesc(d: string): this { this.desc = d; return this; }
	addDropdown(cb: (c: StubComponent) => void): this { cb((this.dropdown = new StubComponent())); return this; }
	addText(cb: (c: StubComponent) => void): this { cb((this.text = new StubComponent())); return this; }
	addToggle(cb: (c: StubToggle) => void): this { cb((this.toggle = new StubToggle())); return this; }
}

class StubSuggest {
	static made: StubSuggest[] = [];
	constructor(readonly app: unknown, readonly inputEl: HTMLInputElement) { StubSuggest.made.push(this); }
	onSelect(): this { return this; }
	close(): void {}
}

function api(lang: string): SettingsApi {
	return { PluginSettingTab: StubTab, Setting: StubSetting, AbstractInputSuggest: StubSuggest, getLanguage: () => lang } as unknown as SettingsApi;
}

function memory(): SettingsPersist & { saves: unknown[] } {
	const saves: unknown[] = [];
	return { saves, load: () => Promise.resolve(null), save: (d) => { saves.push(JSON.parse(JSON.stringify(d))); return Promise.resolve(); } };
}

async function page(lang = "en") {
	StubSetting.made = [];
	const persist = memory();
	const store = await SettingsStore.open(persist);
	const app = { vault: { configDir: ".obsidian", getAllFolders: () => [] } } as unknown as App;
	const Tab = createSettingsTabClass(api(lang));
	const tab = new Tab(app, {} as Plugin, store);
	return { tab, store, persist };
}

describe("T02 the definitions Obsidian 1.13 reads to draw the page and to search it", () => {
	it("T02 the settings are there, with their names and descriptions in the interface language", async () => {
		const en = (await page("en")).tab.getSettingDefinitions();
		expect(en.map((d) => d.name)).toEqual(["Export location", "Export folder", "Ask before merging table cells"]);
		const zh = (await page("zh-TW")).tab.getSettingDefinitions();
		expect(zh.map((d) => d.name)).toEqual(["匯出位置", "匯出資料夾", "合併儲存格前先詢問"]);
		for (const d of [...en, ...zh]) expect(d.desc && d.desc.length).toBeGreaterThan(10);
	});

	it("T02 each setting reads and writes its own key, so the search can open it", async () => {
		const defs = (await page()).tab.getSettingDefinitions();
		expect(defs.map((d) => [d.control.type, d.control.key])).toEqual([["dropdown", "exportLocation"], ["folder", "exportFolder"], ["toggle", "confirmMerge"]]);
		const first = defs[0]?.control;
		expect(first?.type === "dropdown" ? Object.keys(first.options) : []).toEqual(["attachment", "beside", "folder"]);
	});

	it("T02 no setting is hidden or kept out of the search, even the folder one while it is not in use", async () => {
		const { tab, store } = await page();
		expect(store.value.exportLocation).toBe("attachment");
		for (const d of tab.getSettingDefinitions()) {
			expect(d.visible).toBeUndefined();
			expect(d.searchable).toBeUndefined();
		}
	});

	it("T02 the folder setting is switched off unless the location is the specified folder", async () => {
		const { tab, store } = await page();
		const folder = () => tab.getSettingDefinitions()[1];
		const off = () => folder()?.control.disabled;
		expect(typeof off() === "function" ? (off() as () => boolean)() : off()).toBe(true);
		await store.update({ exportLocation: "folder" });
		expect(typeof off() === "function" ? (off() as () => boolean)() : off()).toBe(false);
	});

	it("T02 the search also matches words that are not in the name", async () => {
		const aliases = (await page()).tab.getSettingDefinitions().map((d) => d.aliases ?? []);
		expect(aliases[0]).toContain("pptx");
		expect(aliases[1]).toContain("folder");
	});

	it("T02 the values shown are the stored ones, and a change from the page is stored", async () => {
		const { tab, store, persist } = await page();
		expect(tab.getControlValue("exportLocation")).toBe("attachment");
		await tab.setControlValue("exportLocation", "beside");
		await tab.setControlValue("exportFolder", "Exports");
		expect(tab.getControlValue("exportLocation")).toBe("beside");
		expect(store.value.exportFolder).toBe("Exports");
		expect(persist.saves.at(-1)).toMatchObject({ exportLocation: "beside", exportFolder: "Exports" });
	});

	it("T02 a location that is not one of the three is not stored", async () => {
		const { tab, store, persist } = await page();
		await tab.setControlValue("exportLocation", "elsewhere");
		await tab.setControlValue("other", "x");
		expect(store.value.exportLocation).toBe("attachment");
		expect(persist.saves).toEqual([]);
	});
});

describe("F03 the settings page names a refused folder while it is typed", () => {
	it("F03 the check of the folder setting gives the reason in the page's language, nothing when the name is fine", async () => {
		const en = (await page("en")).tab.getSettingDefinitions()[1]?.control;
		const zh = (await page("zh-TW")).tab.getSettingDefinitions()[1]?.control;
		const check = (c: typeof en, v: string) => (c?.validate ? c.validate(v) : "missing");
		expect(check(en, "Exports/2026")).toBe("");
		expect(check(en, "a:b")).toContain(":");
		expect(check(en, "a:b")).toMatch(/may not contain/);
		expect(check(zh, "a|b")).toContain("|");
		expect(check(zh, "a|b")).toMatch(/不能含/);
		expect(check(en, "")).toBe("");
	});

	it("F03 every kind of problem has a sentence in both languages", () => {
		const codes: FolderProblem[] = [{ code: "absolute" }, { code: "outside" }, { code: "config" }, { code: "hidden" }, { code: "badChar", detail: "*\u0007" }, { code: "trailing" }];
		for (const lang of ["en", "zh-TW"]) {
			for (const p of codes) expect(settingsStringsFor(lang).problem(p, ".obsidian").length, `${lang} ${p.code}`).toBeGreaterThan(8);
		}
		expect(settingsStringsFor("en").problem({ code: "badChar", detail: "*\u0007" }, "")).toBe("A folder name may not contain * control characters.");
		expect(settingsStringsFor("zh-TW").problem({ code: "config" }, ".obsidian")).toContain(".obsidian");
	});

	it("F03 a refused name is not stored, even when it comes in without the check", async () => {
		const { tab, store, persist } = await page();
		await tab.setControlValue("exportFolder", "a:b");
		await tab.setControlValue("exportFolder", "../up");
		expect(store.value.exportFolder).toBe("");
		expect(persist.saves).toEqual([]);
	});
});

describe("T02 the page older Obsidian versions draw with display()", () => {
	it("T02 shows the same settings, the dropdown on the stored location and the folder field switched off", async () => {
		const { tab } = await page("zh-TW");
		tab.display();
		expect(StubSetting.made.map((s) => s.name)).toEqual(["匯出位置", "匯出資料夾", "合併儲存格前先詢問"]);
		const [location, folder] = StubSetting.made;
		expect(location?.dropdown?.value).toBe("attachment");
		expect(Object.keys(location?.dropdown?.options ?? {})).toEqual(["attachment", "beside", "folder"]);
		expect(folder?.text?.disabled).toBe(true);
		expect(StubSuggest.made.length).toBeGreaterThan(0);
	});

	it("T02 choosing the specified folder switches the folder field on and stores the choice", async () => {
		const { tab, store } = await page();
		tab.display();
		const [location, folder] = StubSetting.made;
		await location?.dropdown?.fire("folder");
		expect(store.value.exportLocation).toBe("folder");
		expect(folder?.text?.disabled).toBe(false);
	});

	it("F03 typing a refused name shows the reason under the field and stores nothing; fixing it clears the reason and stores it", async () => {
		const { tab, store } = await page();
		tab.display();
		const folder = StubSetting.made[1];
		const reason = () => folder?.descEl.querySelector(".mod-warning");
		await folder?.text?.fire("a:b");
		expect(reason()?.textContent).toMatch(/may not contain/);
		expect((reason() as HTMLElement | null)?.hidden).toBe(false);
		expect(store.value.exportFolder).toBe("");
		await folder?.text?.fire("Exports");
		expect((reason() as HTMLElement | null)?.hidden).toBe(true);
		expect(store.value.exportFolder).toBe("Exports");
	});

	it("F03 a stored name that is refused (a hand-edited file) is explained when the page opens", async () => {
		StubSetting.made = [];
		const persist: SettingsPersist = { load: () => Promise.resolve({ exportLocation: "folder", exportFolder: "x?y" }), save: () => Promise.resolve() };
		const store = await SettingsStore.open(persist);
		const tab = new (createSettingsTabClass(api("en")))({ vault: { configDir: ".obsidian", getAllFolders: () => [] } } as unknown as App, {} as Plugin, store);
		tab.display();
		const reason = StubSetting.made[1]?.descEl.querySelector(".mod-warning") as HTMLElement | null;
		expect(reason?.hidden).toBe(false);
		expect(reason?.textContent).toContain("?");
	});

	it("T02 drawing the page twice does not stack two copies", async () => {
		const { tab } = await page();
		tab.display();
		tab.display();
		expect(tab.containerEl.children.length).toBe(3);
	});
});

describe("K69 the switch for the question before a merge", () => {
	it("K69 it is off to start with, is stored when turned on, and an open deck sees the change", async () => {
		const { tab, store, persist } = await page();
		const editor = store.editorSettings();
		expect(tab.getControlValue("confirmMerge")).toBe(false);
		expect(editor.confirmMerge).toBeFalsy();
		await tab.setControlValue("confirmMerge", true);
		expect(tab.getControlValue("confirmMerge")).toBe(true);
		expect(persist.saves.at(-1)).toMatchObject({ confirmMerge: true });
		expect(editor.confirmMerge).toBe(true);
		await tab.setControlValue("confirmMerge", "yes");
		expect(store.value.confirmMerge).toBe(true);
		await tab.setControlValue("confirmMerge", false);
		expect(editor.confirmMerge).toBeFalsy();
	});

	it("K69 the page of older Obsidian versions has it too", async () => {
		const { tab, store } = await page("zh-TW");
		tab.display();
		const row = StubSetting.made[2];
		expect(row?.toggle?.value).toBe(false);
		await row?.toggle?.fire(true);
		expect(store.value.confirmMerge).toBe(true);
	});

	it("K69 a value in the file that is not true is off", async () => {
		const persist: SettingsPersist = { load: () => Promise.resolve({ confirmMerge: "true" }), save: () => Promise.resolve() };
		expect((await SettingsStore.open(persist)).value.confirmMerge).toBe(false);
	});
});

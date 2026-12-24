// @vitest-environment happy-dom
import JSZip from "jszip";
import { afterEach, describe, expect, it } from "vitest";
import type { ExportOptions, ExportProblem } from "../../src/core/export/pptx";
import { installFakeCanvas } from "../core/render-dom";
import { VIEW_TYPE_DECK, createDeckViewClass, registerDeckView, type ObsidianApi } from "../../src/shell/deck-view";
import { dialogStringsFor } from "../../src/shell/dialog-i18n";
import { degradedCounts, exportDeck, exportFileName, type ExportJob } from "../../src/shell/export-pptx";
import { registerExportCommand } from "../../src/shell/export-run";
import { createKit } from "../../src/shell/kit";
import { SettingsStore } from "../../src/shell/settings";
import { FakeModal, FakeNotice, resetFakes } from "./dialog-fakes";
import { ManualTimers, MemCopies, bytesOf, deckWith, until, type Rec } from "./doc-rig";
import { Vault, bytesAt, env } from "./memory-vault";

installFakeCanvas();

// F07: the deck in a tab goes out as a .pptx, from the action button in the view's header and from the
// "Export to PowerPoint" command. The file goes where the export setting says (F03), a name that is taken is
// never overwritten (it is numbered, W04), success and failure are both told, and what the export could not
// write as it is (a chart that became a picture, an equation that became text) is told with its count.

const problem = (kind: ExportProblem["kind"], page: number, elementId: string): ExportProblem => ({ kind, page, elementId, detail: "x" });
const PK = [0x50, 0x4b];

function job(vault: Vault, over: Partial<ExportJob> = {}, lang = "zh-TW") {
	const notes: string[] = [];
	const kit = { notice: (m: string) => void notes.push(m), lang: () => lang, vault: env(vault) };
	const base: ExportJob = {
		kit,
		setting: { exportLocation: "folder", exportFolder: "Exports" },
		deckPath: "Notes/talk.deck",
		doc: document,
		deck: deckWith("a"),
		run: () => Promise.resolve({ bytes: new Uint8Array([0x50, 0x4b, 1, 2]), problems: [] }),
	};
	return { notes, job: { ...base, ...over } };
}

describe("F07 the file name and the folder", () => {
	it("F07 the file is named after the deck file with .pptx in place of .deck", () => {
		expect(exportFileName("Notes/talk.deck")).toBe("talk.pptx");
		expect(exportFileName("talk.v2.deck")).toBe("talk.v2.pptx");
		expect(exportFileName("a/b/季報.DECK")).toBe("季報.pptx");
		expect(exportFileName(null)).toBe("deck.pptx");
	});

	it("F07 the export goes into the folder of the export setting, made when it is not there, with the bytes the export gave", async () => {
		const v = new Vault();
		const { job: j, notes } = job(v);
		expect(await exportDeck(j)).toBe("exported");
		expect(bytesAt(v, "Exports/talk.pptx")).toEqual([0x50, 0x4b, 1, 2]);
		expect(notes).toHaveLength(1);
		expect(notes[0]).toBe("已匯出到「Exports/talk.pptx」");
	});

	it("F07 with the beside location the file is next to the deck", async () => {
		const v = new Vault(["Notes"]);
		const { job: j } = job(v, { setting: { exportLocation: "beside", exportFolder: "" } });
		await exportDeck(j);
		expect(v.files.has("Notes/talk.pptx")).toBe(true);
	});

	it("F07 a name that is taken is not overwritten: the second export is numbered and the first stays as it was", async () => {
		const v = new Vault();
		const { job: j, notes } = job(v);
		await exportDeck(j);
		const first = bytesAt(v, "Exports/talk.pptx");
		await exportDeck({ ...j, run: () => Promise.resolve({ bytes: new Uint8Array([0x50, 0x4b, 9]), problems: [] }) });
		expect(bytesAt(v, "Exports/talk.pptx")).toEqual(first);
		expect(bytesAt(v, "Exports/talk 1.pptx")).toEqual([0x50, 0x4b, 9]);
		expect(notes[1]).toBe("已匯出到「Exports/talk 1.pptx」");
	});

	it("F07 the export is handed the deck, the document, the language and nothing else is written", async () => {
		const v = new Vault();
		const seen: { deck: unknown; options: ExportOptions }[] = [];
		const deck = deckWith("a");
		const { job: j } = job(v, { deck: deck, run: (d, o) => (seen.push({ deck: d, options: o }), Promise.resolve({ bytes: new Uint8Array(PK), problems: [] })) }, "en");
		await exportDeck(j);
		expect(seen).toHaveLength(1);
		expect(seen[0]?.deck).toBe(deck);
		expect(seen[0]?.options.doc).toBe(document);
		expect(seen[0]?.options.lang).toBe("en");
		expect([...v.files.keys()]).toEqual(["Exports/talk.pptx"]);
	});

	it("F07 a slice of a larger buffer is written as just the bytes of the slice", async () => {
		const v = new Vault();
		const big = new Uint8Array([7, 7, 0x50, 0x4b, 5, 7]);
		const { job: j } = job(v, { run: () => Promise.resolve({ bytes: big.subarray(2, 5), problems: [] }) });
		await exportDeck(j);
		expect(bytesAt(v, "Exports/talk.pptx")).toEqual([0x50, 0x4b, 5]);
	});
});

describe("F07 what could not be written as it is is told with its count", () => {
	const problems = [
		problem("native-chart", 1, "c1"),
		problem("chart", 2, "c2"),
		problem("math", 1, "t1"),
		problem("math", 1, "t1"),
		problem("math", 3, "t2"),
		problem("video", 4, "v1"),
		problem("unknown-element", 4, "u1"),
		problem("unknown-element", 5, "u2"),
	];

	it("F07 charts that became pictures (native or not drawn) are counted once each; equations are counted by paragraph", () => {
		expect(degradedCounts(problems)).toEqual({ charts: 2, equations: 3, videos: 1, unknown: 2 });
		expect(degradedCounts([problem("native-chart", 1, "c1"), problem("native-chart", 1, "c1"), problem("chart", 1, "c1")])).toEqual({ charts: 1, equations: 0, videos: 0, unknown: 0 });
		expect(degradedCounts([])).toEqual({ charts: 0, equations: 0, videos: 0, unknown: 0 });
	});

	it("F07 the Chinese notice lists each kind with how many places", async () => {
		const v = new Vault();
		const { job: j, notes } = job(v, { run: () => Promise.resolve({ bytes: new Uint8Array(PK), problems }) });
		await exportDeck(j);
		expect(notes[0]).toBe("已匯出到「Exports/talk.pptx」\n注意：圖表退成圖片 2 處；方程式變成文字 3 處；本機影片只匯出封面 1 處；未知元素沒有匯出 2 處");
	});

	it("F07 the English notice lists each kind with how many places, and says one as one", async () => {
		const v = new Vault();
		const { job: j, notes } = job(v, { run: () => Promise.resolve({ bytes: new Uint8Array(PK), problems }) }, "en");
		await exportDeck(j);
		expect(notes[0]).toBe("Exported to Exports/talk.pptx\nNote: 2 charts became pictures; 3 equations became text; 1 local video was exported as its cover; 2 unknown elements were left out");
		const one = job(new Vault(), { run: () => Promise.resolve({ bytes: new Uint8Array(PK), problems: [problem("math", 1, "t"), problem("chart", 1, "c")] }) }, "en");
		await exportDeck(one.job);
		expect(one.notes[0]).toBe("Exported to Exports/talk.pptx\nNote: 1 chart became a picture; 1 equation became text");
	});

	it("F07 no note is added when everything was written as it is", () => {
		expect(dialogStringsFor("zh-TW").exported("a.pptx", { charts: 0, equations: 0, videos: 0, unknown: 0 })).toBe("已匯出到「a.pptx」（庫的最上層）");
		expect(dialogStringsFor("en").exported("a.pptx", { charts: 0, equations: 0, videos: 0, unknown: 0 })).toBe("Exported to a.pptx (top level of the vault)");
	});
});

describe("F07 a failed export is told and leaves nothing behind", () => {
	it("F07 a folder name the disk would refuse is told with the reason before anything is created", async () => {
		const v = new Vault();
		const { job: j, notes } = job(v, { setting: { exportLocation: "folder", exportFolder: "a:b" } });
		expect(await exportDeck(j)).toBe("failed");
		expect(v.calls).toEqual([]);
		expect(notes).toHaveLength(1);
		expect(notes[0]).toContain("無法匯出「talk.pptx」");
		expect(notes[0]).toContain(":");
	});

	it("F07 a write that fails is told with the vault's own words and no empty folder stays", async () => {
		const v = new Vault();
		v.failFile = true;
		const { job: j, notes } = job(v, {}, "en");
		expect(await exportDeck(j)).toBe("failed");
		expect(notes).toEqual(["Could not export “talk.pptx”: disk full"]);
		expect(v.folders.size).toBe(0);
	});

	it("F07 an export that throws is told, and nothing is written", async () => {
		const v = new Vault();
		const { job: j, notes } = job(v, { run: () => Promise.reject(new Error("boom")) });
		expect(await exportDeck(j)).toBe("failed");
		expect(notes).toEqual(["無法匯出「talk.pptx」：boom"]);
		expect(v.files.size).toBe(0);
		expect(v.folders.size).toBe(0);
	});

	it("F07 the attachment location needs the deck's file: without one the reason says so", async () => {
		const v = new Vault();
		const { job: j, notes } = job(v, { deckPath: null, setting: { exportLocation: "beside", exportFolder: "" } }, "en");
		expect(await exportDeck(j)).toBe("failed");
		expect(notes[0]).toContain("Could not export “deck.pptx”");
		expect(notes[0]).toContain("no open file");
	});

	it("F07 a real export of a small deck gives a zip with the package's content types file", async () => {
		const v = new Vault();
		const { job: j } = job(v);
		const { run: _real, ...rest } = j;
		expect(await exportDeck(rest)).toBe("exported");
		const bytes = new Uint8Array(v.files.get("Exports/talk.pptx") as ArrayBuffer);
		expect(Array.from(bytes.slice(0, 2))).toEqual(PK);
		const zip = await JSZip.loadAsync(bytes);
		expect(Object.keys(zip.files)).toContain("[Content_Types].xml");
	});
});

/* The view: the action button, the command, and that the export asks the tab for its deck as it is now. */
class Component {
	registerDomEvent(el: EventTarget, type: string, fn: (e: Event) => void): void {
		el.addEventListener(type, fn);
	}
}
class Scope {
	constructor(readonly parent?: unknown) {}
	register(): object {
		return {};
	}
}
class FileView extends Component {
	file: { path: string; basename: string } | null = null;
	navigation = false;
	scope: Scope | null = null;
	app: unknown;
	actions: { icon: string; title: string; click: () => void }[] = [];
	containerEl = document.createElement("div");
	contentEl = this.containerEl.appendChild(document.createElement("div"));
	constructor(readonly leaf: { app: unknown; updateHeader(): void }) {
		super();
		this.app = leaf.app;
	}
	addAction(icon: string, title: string, click: () => void): HTMLElement {
		this.actions.push({ icon, title, click });
		return document.createElement("div");
	}
	getDisplayText(): string {
		return this.file?.basename ?? "";
	}
	async onLoadFile(): Promise<void> {}
	async onUnloadFile(): Promise<void> {}
	async onClose(): Promise<void> {}
	unload(): void {}
}

async function world(lang = "zh-TW") {
	const file = { bytes: await bytesOf(deckWith("one")), writes: 0 };
	const vault = new Vault();
	const kit = createKit({ Modal: FakeModal as never, Notice: FakeNotice as never, app: {} as never, getLanguage: () => lang, vault: env(vault) });
	let active: unknown = null;
	const app = {
		scope: {},
		vault: { readBinary: () => Promise.resolve(file.bytes), modifyBinary: () => (file.writes++, Promise.resolve()) },
		workspace: { getActiveViewOfType: () => active },
	};
	const settings = await SettingsStore.open({ load: () => Promise.resolve({ exportLocation: "folder", exportFolder: "Exports" }), save: () => Promise.resolve() });
	const docs = { copies: new MemCopies(), timers: new ManualTimers() };
	const api = { FileView, Scope, getLanguage: () => lang, kit, settings, docs } as unknown as ObsidianApi;
	return { file, vault, app, api, setActive: (v: unknown) => void (active = v) };
}
type World = Awaited<ReturnType<typeof world>>;

const opened: { unload(): void }[] = [];
afterEach(() => {
	for (const v of opened.splice(0)) v.unload();
	resetFakes();
});

async function openTab(w: World, api: ObsidianApi = w.api) {
	const View = createDeckViewClass(api);
	const view = new View({ app: w.app, updateHeader: () => undefined } as never);
	opened.push(view);
	document.body.appendChild(view.containerEl);
	(view as unknown as { file: unknown }).file = { path: "Notes/talk.deck", basename: "talk" };
	await view.onLoadFile({ path: "Notes/talk.deck" } as never);
	const f = view as unknown as FileView & { tab: { editor: { currentDeck(): Rec } } };
	const addText = () => (view.contentEl.querySelector('[data-role="add-text"]') as HTMLElement).click();
	return { view, f, addText };
}

const pause = (ms = 30) => new Promise((r) => setTimeout(r, ms));

describe("F07 the view has an action button and a command", () => {
	it("F07 the header has an action button named for the export, in each language", async () => {
		const zh = await openTab(await world("zh-TW"));
		expect(zh.f.actions.map((a) => a.title)).toEqual(["匯出為 PowerPoint"]);
		const en = await openTab(await world("en"));
		expect(en.f.actions.map((a) => a.title)).toEqual(["Export to PowerPoint"]);
		expect(en.f.actions[0]?.icon).toBe("download");
	});

	it("F07 a view without the kit has no button, and a host whose view has no addAction still opens", async () => {
		const w = await world();
		const bare = await openTab(w, { ...w.api, kit: undefined, docs: undefined });
		expect(bare.f.actions).toEqual([]);
		class Old extends FileView {}
		(Old.prototype as { addAction?: unknown }).addAction = undefined;
		const t = await openTab(w, { ...w.api, FileView: Old as never });
		expect(t.f.actions).toEqual([]);
	});

	it("F07 the button writes the .pptx, tells where, and does not touch the .deck file or mark the tab unsaved", async () => {
		const w = await world();
		const t = await openTab(w);
		t.f.actions[0]?.click();
		await until(() => FakeNotice.made.length > 0);
		expect(FakeNotice.made[0]?.message).toBe("已匯出到「Exports/talk.pptx」");
		expect(w.vault.files.has("Exports/talk.pptx")).toBe(true);
		expect(Array.from(new Uint8Array(w.vault.files.get("Exports/talk.pptx") as ArrayBuffer).slice(0, 2))).toEqual(PK);
		expect(w.file.writes).toBe(0);
		expect(t.view.getDisplayText()).toBe("talk");
	});

	it("F07 the export is of what the tab holds now, saved or not", async () => {
		const w = await world();
		const t = await openTab(w);
		t.f.actions[0]?.click();
		await until(() => FakeNotice.made.length === 1);
		t.addText();
		await pause();
		t.f.actions[0]?.click();
		await until(() => FakeNotice.made.length === 2);
		const slide = async (path: string) => (await JSZip.loadAsync(w.vault.files.get(path) as ArrayBuffer)).file("ppt/slides/slide1.xml")?.async("string");
		const before = await slide("Exports/talk.pptx");
		const after = await slide("Exports/talk 1.pptx");
		expect(after).not.toBe(before);
		expect(w.file.writes).toBe(0);
	});

	it("F07 pressing the button again while an export is running does not start another; it says one is running", async () => {
		const w = await world();
		const t = await openTab(w);
		t.f.actions[0]?.click();
		t.f.actions[0]?.click();
		await until(() => FakeNotice.made.length >= 2);
		await pause(80);
		expect(FakeNotice.made.map((n) => n.message)).toEqual(["正在匯出，請稍候", "已匯出到「Exports/talk.pptx」"]);
		expect([...w.vault.files.keys()]).toEqual(["Exports/talk.pptx"]);
		t.f.actions[0]?.click();
		await until(() => FakeNotice.made.length === 3);
		expect(w.vault.files.has("Exports/talk 1.pptx")).toBe(true);
	});

	it("F07 a tab that failed to load its deck says there is nothing to export", async () => {
		const w = await world();
		w.app.vault.readBinary = () => Promise.resolve(new ArrayBuffer(3));
		const t = await openTab(w);
		t.f.actions[0]?.click();
		await until(() => FakeNotice.made.length > 0);
		expect(FakeNotice.made[0]?.message).toBe("這個分頁沒有可以匯出的簡報");
		expect(w.vault.files.size).toBe(0);
	});
});

describe("F07 the command is there only when the active tab is a deck", () => {
	function command(w: World) {
		const added: { id: string; name: string; checkCallback: (checking: boolean) => boolean }[] = [];
		const plugin = { app: w.app, addCommand: (c: (typeof added)[number]) => void added.push(c) };
		registerExportCommand(plugin as never, { FileView: FileView as never, kit: w.api.kit as never }, VIEW_TYPE_DECK);
		return added;
	}

	it("F07 the command is named for the export and is offered only when the active view is a deck tab", async () => {
		const w = await world();
		const cmds = command(w);
		expect(cmds.map((c) => [c.id, c.name])).toEqual([["export-pptx", "匯出為 PowerPoint"]]);
		const cmd = cmds[0];
		w.setActive(null);
		expect(cmd?.checkCallback(true)).toBe(false);
		const t = await openTab(w);
		w.setActive(t.view);
		expect(cmd?.checkCallback(true)).toBe(true);
		w.setActive({ getViewType: () => "markdown" });
		expect(cmd?.checkCallback(true)).toBe(false);
		expect(w.vault.files.size).toBe(0);
	});

	it("F07 running the command exports the active tab", async () => {
		const w = await world();
		const cmd = command(w)[0];
		const t = await openTab(w);
		w.setActive(t.view);
		expect(cmd?.checkCallback(false)).toBe(true);
		await until(() => w.vault.files.size === 1);
		expect(w.vault.files.has("Exports/talk.pptx")).toBe(true);
	});

	it("F07 deck tabs register no export command by themselves, so their own commands stay as they were", async () => {
		const w = await world();
		const added: { id: string }[] = [];
		const plugin = { app: w.app, registerView: () => undefined, registerExtensions: () => undefined, addCommand: (c: { id: string }) => void added.push(c) };
		registerDeckView(plugin as never, w.api);
		expect(added.map((c) => c.id)).toEqual(["save"]);
	});
});

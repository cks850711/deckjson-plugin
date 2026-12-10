// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { installFakeCanvas } from "../core/render-dom";
import { createDeckViewClass, registerDeckView, type ObsidianApi } from "../../src/shell/deck-view";
import { createKit } from "../../src/shell/kit";
import { FakeModal, FakeNotice, resetFakes } from "./dialog-fakes";
import { ManualTimers, MemCopies, bytesOf, until, type Rec } from "./doc-rig";
import { COPY_MS, LOOK_MS } from "../../src/shell/deck-doc";
import { Vault, env } from "./memory-vault";

installFakeCanvas();

// W05: a deck tab in the Obsidian view with saving: Mod+S and the Save command write the deck, the title shows
// unsaved edits, looking at a deck writes nothing, and unsaved edits come back after the tab was closed.

class Component {
	registerDomEvent(el: EventTarget, type: string, fn: (e: Event) => void): void {
		el.addEventListener(type, fn);
	}
}
class Scope {
	handlers: { mods: string[] | null; key: string | null; func: (e: KeyboardEvent) => unknown }[] = [];
	constructor(readonly parent?: unknown) {}
	register(mods: string[] | null, key: string | null, func: (e: KeyboardEvent) => unknown): object {
		const h = { mods, key, func };
		this.handlers.push(h);
		return h;
	}
}
class FileView extends Component {
	file: { path: string; basename: string } | null = null;
	navigation = false;
	scope: Scope | null = null;
	app: unknown;
	headers = 0;
	containerEl = document.createElement("div");
	contentEl = this.containerEl.appendChild(document.createElement("div"));
	constructor(readonly leaf: { app: unknown; updateHeader(): void }) {
		super();
		this.app = leaf.app;
	}
	getDisplayText(): string {
		return this.file?.basename ?? "";
	}
	async onLoadFile(): Promise<void> {}
	async onUnloadFile(): Promise<void> {}
	async onClose(): Promise<void> {}
	unload(): void {}
}

const deck = (): Rec => ({
	format: "deckjson",
	version: 1,
	pages: [
		{ id: "p1", elements: [{ id: "t1", type: "text", x: 40, y: 40, w: 160, h: 60, text: "one" }] },
		{ id: "p2", elements: [] },
	],
});

interface Probe { tab: { editor: { deck: Rec; debugState(): { deck: Rec }; openPage(id: string): void; setSelection(ids: string[]): void; currentDeck(): Rec } | null; settled: Promise<void> } }
type Hooked = { headerUpdates: number };

/** One shared "disk": the vault's file, the working copies and the timers outlive a tab, as they do in Obsidian. */
async function world() {
	const file = { bytes: await bytesOf(deck()), writes: [] as ArrayBuffer[], reads: 0 };
	const copies = new MemCopies();
	const timers = new ManualTimers();
	const vault = new Vault();
	const kit = createKit({ Modal: FakeModal as never, Notice: FakeNotice as never, app: {} as never, getLanguage: () => "zh-TW", vault: env(vault) });
	const app = {
		scope: {},
		vault: {
			readBinary: () => (file.reads++, Promise.resolve(file.bytes)),
			modifyBinary: (_f: unknown, bytes: ArrayBuffer) => (file.writes.push(bytes), (file.bytes = bytes), Promise.resolve()),
		},
		workspace: { getActiveViewOfType: () => null },
	};
	const api = { FileView, Scope, getLanguage: () => "zh-TW", kit, docs: { copies, timers } } as unknown as ObsidianApi;
	return { file, copies, timers, app, api };
}
type World = Awaited<ReturnType<typeof world>>;

const opened: { unload(): void }[] = [];
afterEach(() => {
	for (const v of opened.splice(0)) v.unload();
	resetFakes();
});

async function openTab(w: World, withDocs = true) {
	const View = createDeckViewClass(withDocs ? w.api : ({ ...w.api, docs: undefined }));
	const leaf = { app: w.app, updateHeader: () => void (hooked.headerUpdates++) };
	const view = new View(leaf as never) as InstanceType<typeof View> & Hooked;
	const hooked: Hooked = view;
	hooked.headerUpdates = 0;
	opened.push(view);
	document.body.appendChild(view.containerEl);
	(view as unknown as { file: unknown }).file = { path: "Notes/talk.deck", basename: "talk" };
	await view.onLoadFile({ path: "Notes/talk.deck" } as never);
	const probe = view as unknown as Probe;
	const ed = () => probe.tab.editor as NonNullable<Probe["tab"]["editor"]>;
	const addText = () => (view.contentEl.querySelector('[data-role="add-text"]') as HTMLElement).click();
	const modS = () => {
		const h = (view.scope as unknown as Scope).handlers.find((x) => x.key === "s");
		return h ? h.func(new KeyboardEvent("keydown", { key: "s", metaKey: true, cancelable: true })) : "no handler";
	};
	return { view, ed, addText, modS, probe, header: hooked };
}
const pause = (ms = 30) => new Promise((r) => setTimeout(r, ms));

describe("F02 looking at a deck writes nothing", () => {
	it("F02 opening, paging, selecting and closing a deck in the tab write no file and no working copy and show no mark", async () => {
		const w = await world();
		const t = await openTab(w);
		t.ed().openPage("p2");
		await pause();
		t.ed().openPage("p1");
		t.ed().setSelection(["t1"]);
		await pause();
		w.timers.run(LOOK_MS);
		w.timers.run(COPY_MS);
		await pause();
		expect(w.file.writes).toHaveLength(0);
		expect(w.copies.writes).toBe(0);
		expect(t.view.getDisplayText()).toBe("talk");
		await t.view.onClose();
		expect(w.file.writes).toHaveLength(0);
		expect(w.copies.writes).toBe(0);
	});

	it("F02 pressing Mod+S on a deck nothing was changed in writes nothing", async () => {
		const w = await world();
		const t = await openTab(w);
		expect(t.modS()).toBe(false);
		await pause();
		expect(w.file.writes).toHaveLength(0);
	});
});

describe("F05 Mod+S and the Save command write the deck", () => {
	it("F05 a change puts a dot on the tab title; Mod+S writes the file once and takes the dot off", async () => {
		const w = await world();
		const t = await openTab(w);
		t.addText();
		await pause();
		w.timers.run(LOOK_MS);
		expect(t.view.getDisplayText()).toBe("● talk");
		expect(t.header.headerUpdates).toBe(1);
		expect(w.file.writes).toHaveLength(0);
		expect(t.modS()).toBe(false);
		await until(() => w.file.writes.length === 1);
		await pause();
		expect(w.file.writes).toHaveLength(1);
		const saved = (await deckFromBytes(w.file.writes[0] as ArrayBuffer)) as { pages: { elements: unknown[] }[] };
		expect(saved.pages[0]?.elements).toHaveLength(2);
		expect(t.view.getDisplayText()).toBe("talk");
		expect(t.header.headerUpdates).toBe(2);
	});

	it("F05 what is read back from the file is the deck the editor held when Mod+S was pressed", async () => {
		const w = await world();
		const t = await openTab(w);
		t.addText();
		await pause();
		const held = t.ed().currentDeck();
		t.modS();
		await until(() => w.file.writes.length === 1);
		expect(await deckFromBytes(w.file.bytes)).toEqual(held);
	});

	it("F05 Mod+S is registered in the tab's own Scope only when saving is wired", async () => {
		const w = await world();
		const on = await openTab(w, true);
		const off = await openTab(w, false);
		const keys = (v: { scope: unknown }) => (v.scope as Scope).handlers.filter((h) => h.key === "s").map((h) => h.mods);
		expect(keys(on.view)).toEqual([["Mod"]]);
		expect(keys(off.view)).toEqual([]);
	});

	it("F05 a failed write is told in a notice and the dot stays", async () => {
		const w = await world();
		const t = await openTab(w);
		t.addText();
		await pause();
		w.timers.run(LOOK_MS);
		(w.app.vault as { modifyBinary: unknown }).modifyBinary = () => Promise.reject(new Error("disk full"));
		t.modS();
		await until(() => FakeNotice.made.length > 0);
		expect(FakeNotice.made[0]?.message).toContain("disk full");
		expect(FakeNotice.made[0]?.message).toContain("talk");
		expect(t.view.getDisplayText()).toBe("● talk");
	});
});

describe("F05 the Save command", () => {
	function plugin(w: World, active: () => unknown) {
		const commands: { id: string; name: string; checkCallback(checking: boolean): boolean }[] = [];
		const p = {
			registerView: () => undefined,
			registerExtensions: () => undefined,
			addCommand: (c: (typeof commands)[number]) => void commands.push(c),
			app: { workspace: { getActiveViewOfType: () => active() } },
		};
		registerDeckView(p as never, w.api);
		return commands;
	}

	it("F05 a command named 儲存簡報 is there; it is offered only while a deck tab is active and saves that tab", async () => {
		const w = await world();
		const t = await openTab(w);
		let active: unknown = null;
		const commands = plugin(w, () => active);
		expect(commands.map((c) => [c.id, c.name])).toEqual([["save", "儲存簡報"]]);
		expect(commands[0]?.checkCallback(true)).toBe(false);
		active = t.view;
		expect(commands[0]?.checkCallback(true)).toBe(true);
		expect(w.file.writes).toHaveLength(0);
		t.addText();
		await pause();
		expect(commands[0]?.checkCallback(false)).toBe(true);
		await until(() => w.file.writes.length === 1);
		expect(w.file.writes).toHaveLength(1);
	});

	it("F05 without saving wired there is no command", async () => {
		const w = await world();
		expect(plugin({ ...w, api: { ...w.api, docs: undefined } }, () => null)).toEqual([]);
	});
});

describe("F06 unsaved edits come back", () => {
	async function editAndClose(w: World) {
		const a = await openTab(w);
		a.addText();
		await pause();
		w.timers.run(LOOK_MS);
		const before = a.ed().debugState().deck;
		w.timers.run(COPY_MS);
		await until(() => w.copies.copy !== null);
		await a.view.onClose();
		return before;
	}
	const modal = (): FakeModal => FakeModal.made[FakeModal.made.length - 1] as FakeModal;

	it("F06 closing with unsaved edits and opening the deck again asks; restoring gives back what was there, marked unsaved", async () => {
		const w = await world();
		const before = await editAndClose(w);
		expect(w.file.writes).toHaveLength(0);
		const b = await openTab(w);
		await until(() => FakeModal.made.length === 1);
		expect(modal().shown.title).toBe("DeckJSON");
		expect(modal().shown.lines.join("\n")).toContain("「talk」");
		expect(modal().shown.buttons).toEqual(["還原", "丟掉副本"]);
		modal().button("還原").click();
		await b.probe.tab.settled;
		expect(b.ed().debugState().deck).toEqual(before);
		expect(b.view.getDisplayText()).toBe("● talk");
		expect(w.file.writes).toHaveLength(0);
		expect(w.copies.copy).not.toBeNull();
		b.modS();
		await until(() => w.file.writes.length === 1);
		await until(() => w.copies.copy === null);
		expect(await deckFromBytes(w.file.bytes)).toEqual(before);
	});

	it("F06 saying no throws the copy away and shows the file as it is", async () => {
		const w = await world();
		await editAndClose(w);
		const b = await openTab(w);
		await until(() => FakeModal.made.length === 1);
		modal().button("丟掉副本").click();
		await b.probe.tab.settled;
		expect(w.copies.copy).toBeNull();
		expect((b.ed().debugState().deck as { pages: { elements: unknown[] }[] }).pages[0]?.elements).toHaveLength(1);
		expect(b.view.getDisplayText()).toBe("talk");
	});

	it("F06 closing the question with Escape restores: nothing is thrown away by accident", async () => {
		const w = await world();
		const before = await editAndClose(w);
		const b = await openTab(w);
		await until(() => FakeModal.made.length === 1);
		modal().close();
		await b.probe.tab.settled;
		expect(b.ed().debugState().deck).toEqual(before);
	});

	it("F06 a copy made on a file that has changed since says so in the question", async () => {
		const w = await world();
		await editAndClose(w);
		w.file.bytes = await bytesOf({ ...deck(), title: "changed outside" });
		await openTab(w);
		await until(() => FakeModal.made.length === 1);
		expect(modal().shown.lines.join("\n")).toContain("被改過");
	});

	it("F06 closing the tab while the question is open leaves the copy and ends the question", async () => {
		const w = await world();
		await editAndClose(w);
		const b = await openTab(w);
		await until(() => FakeModal.made.length === 1);
		await b.view.onClose();
		await pause();
		expect(w.copies.copy).not.toBeNull();
		expect(document.querySelector(".modal-container")).toBeNull();
	});

	it("F06 a tab that was never changed leaves no copy, even after others were", async () => {
		const w = await world();
		const a = await openTab(w);
		await a.view.onClose();
		expect(w.copies.writes).toBe(0);
		expect(w.copies.copy).toBeNull();
	});
});

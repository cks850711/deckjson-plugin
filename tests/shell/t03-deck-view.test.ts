// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { installFakeCanvas } from "../core/render-dom";
import { createDeckViewClass, type ObsidianApi } from "../../src/shell/deck-view";
import { createKit } from "../../src/shell/kit";
import { FakeModal, FakeNotice, resetFakes } from "./dialog-fakes";
import { ManualTimers, MemCopies, bytesOf, until, type Rec } from "./doc-rig";
import { COPY_MS, LOOK_MS } from "../../src/shell/deck-doc";
import { Vault, env } from "./memory-vault";

installFakeCanvas();

// T03 at the level of the Obsidian view: the vault says the file was modified, and closing the tab (its X, Mod+W,
// "close others") ends in leaf.detach(). The dialogs are the real ones, on stand-in modals.

class Component {
	events: (() => void)[] = [];
	registered: (() => void)[] = [];
	registerDomEvent(el: EventTarget, type: string, fn: (e: Event) => void): void {
		el.addEventListener(type, fn);
	}
	registerEvent(ref: { off(): void }): void {
		this.events.push(() => ref.off());
	}
	register(fn: () => void): void {
		this.registered.push(fn);
	}
	unload(): void {
		for (const f of this.registered.splice(0)) f();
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
}

const deck = (...texts: string[]): Rec => ({
	format: "deckjson",
	version: 1,
	pages: [{ id: "p1", elements: texts.map((text, n) => ({ id: `t${String(n)}`, type: "text", x: 40, y: 40 + n * 80, w: 160, h: 60, text })) }],
});

interface Probe { tab: { editor: { debugState(): { deck: Rec }; currentDeck(): Rec } | null; settled: Promise<void>; dirty: boolean; hasUnsaved: boolean } }

async function world(lang = "zh-TW") {
	const file = { bytes: await bytesOf(deck("one")), writes: [] as ArrayBuffer[] };
	const copies = new MemCopies();
	const timers = new ManualTimers();
	const kit = createKit({ Modal: FakeModal as never, Notice: FakeNotice as never, app: {} as never, getLanguage: () => lang, vault: env(new Vault()) });
	const listeners: ((f: { path: string }) => void)[] = [];
	const app = {
		scope: {},
		vault: {
			readBinary: () => Promise.resolve(file.bytes),
			modifyBinary: (_f: unknown, bytes: ArrayBuffer) => {
				file.writes.push(bytes);
				file.bytes = bytes;
				for (const l of listeners) l({ path: "Notes/talk.deck" });
				return Promise.resolve();
			},
			on: (name: string, cb: (f: { path: string }) => void) => {
				if (name === "modify") listeners.push(cb);
				return { off: () => listeners.splice(listeners.indexOf(cb), 1) };
			},
		},
		workspace: { getActiveViewOfType: () => null },
	};
	const api = { FileView, Scope, getLanguage: () => lang, kit, docs: { copies, timers } } as unknown as ObsidianApi;
	/** Someone else writes the file and Obsidian says it changed. */
	const outside = async (...texts: string[]) => {
		file.bytes = await bytesOf(deck(...texts));
		for (const l of listeners) l({ path: "Notes/talk.deck" });
	};
	return { file, copies, timers, app, api, outside, listeners };
}
type World = Awaited<ReturnType<typeof world>>;

const opened: Component[] = [];
afterEach(() => {
	for (const v of opened.splice(0)) v.unload();
	resetFakes();
});

async function openTab(w: World) {
	const View = createDeckViewClass(w.api);
	const calls: string[] = [];
	const leaf = {
		app: w.app,
		view: null as unknown,
		updateHeader: () => undefined,
		detach(): void { calls.push("detach"); },
		setViewState(): Promise<void> { return Promise.resolve(); },
	};
	const view = new View(leaf as never);
	leaf.view = view;
	opened.push(view as unknown as Component);
	document.body.appendChild(view.containerEl);
	(view as unknown as { file: unknown }).file = { path: "Notes/talk.deck", basename: "talk" };
	await view.onLoadFile({ path: "Notes/talk.deck" } as never);
	const probe = view as unknown as Probe;
	const addText = () => (view.contentEl.querySelector('[data-role="add-text"]') as HTMLElement).click();
	const shown = () => probe.tab.editor?.currentDeck() as { pages: { elements: { text?: string }[] }[] };
	return { view, leaf, calls, probe, addText, shown };
}
const pause = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const modal = (): FakeModal => FakeModal.made[FakeModal.made.length - 1] as FakeModal;

describe("T03 the file changed outside, seen from the view", () => {
	it("T03 the vault says the file changed and the tab has no unsaved edits: the new content is shown, nothing is asked", async () => {
		const w = await world();
		const t = await openTab(w);
		await w.outside("theirs");
		await until(() => t.shown()?.pages[0]?.elements[0]?.text === "theirs");
		expect(t.shown().pages[0]?.elements[0]?.text).toBe("theirs");
		expect(FakeModal.made).toHaveLength(0);
	});

	it("T03 the tab's own save makes the vault say the file changed; that asks nothing and changes nothing", async () => {
		const w = await world();
		const t = await openTab(w);
		t.addText();
		await pause();
		await t.view.save();
		await pause();
		expect(w.file.writes).toHaveLength(1);
		expect(FakeModal.made).toHaveLength(0);
		expect(t.shown().pages[0]?.elements).toHaveLength(2);
	});

	it("T03 unsaved edits: the dialog opens; keeping mine leaves the editor and the file alone", async () => {
		const w = await world();
		const t = await openTab(w);
		t.addText();
		await pause();
		w.timers.run(LOOK_MS);
		await w.outside("theirs");
		await until(() => FakeModal.made.length === 1);
		expect(modal().shown.buttons).toEqual(["保留我的版本", "載入磁碟版本"]);
		modal().button("保留我的版本").click();
		await pause();
		expect(t.shown().pages[0]?.elements).toHaveLength(2);
		expect(w.file.writes).toHaveLength(0);
		expect(t.probe.tab.dirty).toBe(true);
	});

	it("T03 unsaved edits: loading the disk version shows it, clears the dot and the working copy", async () => {
		const w = await world();
		const t = await openTab(w);
		t.addText();
		await pause();
		w.timers.run(LOOK_MS);
		w.timers.run(COPY_MS);
		await pause();
		expect(w.copies.copy).not.toBeNull();
		await w.outside("theirs");
		await until(() => FakeModal.made.length === 1);
		modal().button("載入磁碟版本").click();
		await until(() => t.shown()?.pages[0]?.elements[0]?.text === "theirs");
		expect(t.shown().pages[0]?.elements).toHaveLength(1);
		expect(t.view.getDisplayText()).toBe("talk");
		expect(w.copies.copy).toBeNull();
		expect(await deckFromBytes(w.file.bytes)).toEqual(deck("theirs"));
	});

	it("T03 an outside change for another file is not this tab's business", async () => {
		const w = await world();
		const t = await openTab(w);
		t.addText();
		await pause();
		w.timers.run(LOOK_MS);
		for (const l of w.listeners) l({ path: "Notes/other.deck" });
		await pause();
		expect(FakeModal.made).toHaveLength(0);
	});
});

describe("T03 closing the tab, seen from the view", () => {
	it("T03 nothing unsaved: detach goes straight through", async () => {
		const w = await world();
		const t = await openTab(w);
		t.leaf.detach();
		expect(t.calls).toEqual(["detach"]);
		expect(FakeModal.made).toHaveLength(0);
	});

	it("T03 unsaved edits: detach waits; 取消 keeps the tab, 不存 closes it and leaves no copy, 存檔 writes first", async () => {
		const w = await world();
		const t = await openTab(w);
		t.addText();
		await pause();
		t.leaf.detach();
		await until(() => FakeModal.made.length === 1);
		expect(t.calls).toEqual([]);
		expect(modal().shown.buttons).toEqual(["存檔", "不存", "取消"]);
		modal().button("取消").click();
		await pause();
		expect(t.calls).toEqual([]);
		expect(t.probe.tab.hasUnsaved).toBe(true);
		t.leaf.detach();
		await until(() => FakeModal.made.length === 2);
		modal().button("存檔").click();
		await until(() => t.calls.length === 1);
		expect(w.file.writes).toHaveLength(1);
		expect((await deckFromBytes(w.file.bytes) as { pages: { elements: unknown[] }[] }).pages[0]?.elements).toHaveLength(2);
	});

	it("T03 不存: the tab closes, the file is untouched and the copy is gone after the tab shuts down", async () => {
		const w = await world();
		const t = await openTab(w);
		t.addText();
		await pause();
		w.timers.run(LOOK_MS);
		w.timers.run(COPY_MS);
		await pause();
		expect(w.copies.copy).not.toBeNull();
		t.leaf.detach();
		await until(() => FakeModal.made.length === 1);
		modal().button("不存").click();
		await until(() => t.calls.length === 1);
		await t.view.onClose();
		expect(w.file.writes).toHaveLength(0);
		expect(w.copies.copy).toBeNull();
	});

	it("T03 the tab going away with the question open (plugin unloading) loses nothing: the copy stays for the next start", async () => {
		const w = await world();
		const t = await openTab(w);
		t.addText();
		await pause();
		t.leaf.detach();
		await until(() => FakeModal.made.length === 1);
		await t.view.onClose();
		await pause();
		expect(w.copies.copy).not.toBeNull();
		expect(t.calls).toEqual([]);
	});

	it("T03 English: the same dialogs with English words", async () => {
		const w = await world("en");
		const t = await openTab(w);
		t.addText();
		await pause();
		t.leaf.detach();
		await until(() => FakeModal.made.length === 1);
		expect(modal().shown.buttons).toEqual(["Save", "Don't save", "Cancel"]);
		modal().button("Cancel").click();
		await pause();
		w.timers.run(LOOK_MS);
		await w.outside("theirs");
		await until(() => FakeModal.made.length === 2);
		expect(modal().shown.buttons).toEqual(["Keep my version", "Load the disk version"]);
		modal().close();
	});
});

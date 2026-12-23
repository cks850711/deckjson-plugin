// @vitest-environment happy-dom
import { Window as HappyWindow } from "happy-dom";
import { afterEach, describe, expect, it } from "vitest";
import { deckToBytes } from "../../src/core/io/container";
import type { EditorInstance } from "../../src/editor/index";
import { createDeckViewClass, type ObsidianApi } from "../../src/shell/deck-view";
import { DrawQueue } from "../../src/shell/draw-queue";
import { EmbedController } from "../../src/shell/embed-controller";
import { releaseStyles } from "../../src/shell/release-styles";
import { dbl, tick } from "../editor/format-helpers";

// T10: a deck tab (or a note with an embed) moved to another window looks as before at once. Obsidian
// moves the DOM into the new window's document and then tells the moved nodes (onWindowMigrated). The
// constructed stylesheets do not come along (Chromium drops a shadow root's and the new document never
// had them), and observers and timers made from the old window stop with it. Two happy-dom windows
// stand in for the two Obsidian windows.

type Win = Window & typeof globalThis;
type Migrated = (win: Win) => void;

class Component {
	registerDomEvent(el: EventTarget, type: string, fn: (e: Event) => void): void {
		el.addEventListener(type, fn);
	}
	unload(): void {}
}
class Scope {
	register(): object {
		return {};
	}
}
class FileView extends Component {
	file: unknown = null;
	navigation = false;
	scope: Scope | null = null;
	app: unknown;
	containerEl = document.createElement("div");
	contentEl = this.containerEl.appendChild(document.createElement("div"));
	migrated: Migrated[] = [];
	constructor(readonly leaf: { app: unknown }) {
		super();
		this.app = leaf.app;
		(this.contentEl as unknown as { onWindowMigrated(fn: Migrated): () => void }).onWindowMigrated = (fn) => {
			this.migrated.push(fn);
			return () => void this.migrated.splice(this.migrated.indexOf(fn), 1);
		};
	}
	async onLoadFile(): Promise<void> {}
	async onUnloadFile(): Promise<void> {}
	async onClose(): Promise<void> {}
}
const api = { FileView, Scope, getLanguage: () => "zh-TW" } as unknown as ObsidianApi;
const DeckEditorView = createDeckViewClass(api);
type View = InstanceType<typeof DeckEditorView>;
type Probe = { migrated: Migrated[]; containerEl: HTMLElement; tab: { editor: EditorInstance } };

/** A ResizeObserver of one window: it reports only when the test says so, and only while connected. */
function observerClass() {
	const all: { run: () => void; target: Element | null }[] = [];
	class Fake {
		target: Element | null = null;
		constructor(readonly run: () => void) {
			all.push(this);
		}
		observe(t: Element): void {
			this.target = t;
		}
		unobserve(): void {
			this.target = null;
		}
		disconnect(): void {
			this.target = null;
		}
	}
	return { Fake, fire: () => all.filter((o) => o.target).forEach((o) => o.run()) };
}

const newWindow = (): Win => new HappyWindow() as unknown as Win;
const views: View[] = [];
afterEach(() => {
	for (const v of views.splice(0)) (v as unknown as { unload(): void }).unload();
	document.body.replaceChildren();
	document.adoptedStyleSheets = [];
});

const deck = {
	format: "deckjson",
	version: 1,
	pages: [{ id: "p1", elements: [{ id: "t1", type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ runs: [{ text: "Hello world", bold: true }] }] }] }],
};
const bytesOf = async (raw: object): Promise<ArrayBuffer> => new Uint8Array(await deckToBytes(raw)).buffer;
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Obsidian moving a node: the DOM goes into the other window's document, then the nodes are told.
 *  (Appending adopts it; the test DOM's own adoptNode works only once per node.) */
function moveTo(el: HTMLElement, listeners: Migrated[], win: Win): void {
	win.document.body.appendChild(el);
	for (const fn of [...listeners]) fn(win);
}
const move = (v: View, win: Win) => moveTo((v as unknown as Probe).containerEl, (v as unknown as Probe).migrated, win);

/** A deck view opened in `at`'s window (the main one by default). */
async function openView(at?: Win): Promise<{ v: View; ed: EditorInstance; root: HTMLElement }> {
	const bytes = await bytesOf(deck);
	let active: unknown = null;
	const app = { scope: {}, vault: { readBinary: () => Promise.resolve(bytes) }, workspace: { getActiveViewOfType: () => active } };
	const v = new DeckEditorView({ app } as never);
	views.push(v);
	const probe = v as unknown as Probe;
	(at ?? window).document.body.appendChild(probe.containerEl);
	(v as unknown as { file: unknown }).file = { path: "a" };
	await v.onLoadFile({ path: "a" } as never);
	active = v;
	const ed = probe.tab.editor;
	await ed.thumbsSettled();
	return { v, ed, root: probe.containerEl };
}

/** The slide's rules and its fonts, among the sheets of a document or shadow root. (Tests read a stub
 *  in place of KaTeX's font faces, so the fonts sheet is the empty one.) */
const slideSheets = (at: DocumentOrShadowRoot): string[] =>
	at.adoptedStyleSheets.flatMap((s) => {
		const text = Array.from(s.cssRules, (r) => r.cssText).join("\n");
		return text.includes(".deckjson-slide") ? ["rules"] : text === "" ? ["fonts"] : [];
	});

describe("T10 a deck tab moved to another window", () => {
	it("T10 the new window's document has the slide's rules and fonts as soon as the tab arrives", async () => {
		const { v } = await openView();
		const popout = newWindow();
		move(v, popout);
		expect(slideSheets(popout.document).sort()).toEqual(["fonts", "rules"]);
	});

	it("T10 back in the main window, and in a second new window, the rules are there too", async () => {
		const { v } = await openView();
		const first = newWindow();
		const second = newWindow();
		move(v, first);
		move(v, window);
		move(v, second);
		expect(slideSheets(second.document).sort()).toEqual(["fonts", "rules"]);
		expect(slideSheets(document).sort()).toEqual(["fonts", "rules"]);
	});

	it("T10 unloading takes the sheets out of the window the tab was moved to", async () => {
		const { v } = await openView();
		const popout = newWindow();
		move(v, popout);
		expect(popout.document.adoptedStyleSheets.length).toBe(2);
		releaseStyles({
			containerEl: document.createElement("div"),
			iterateAllLeaves: (run) => run({ view: { containerEl: (v as unknown as Probe).containerEl } }),
		});
		expect(popout.document.adoptedStyleSheets.length).toBe(0);
		expect(document.adoptedStyleSheets.length).toBe(0);
	});

	it("T10 a text being typed stays as it is: same block, still being edited", async () => {
		const { v, ed, root } = await openView();
		const block = await dbl(root, "t1");
		(block.querySelector("[data-r]") as HTMLElement).textContent = "Hello typed";
		block.dispatchEvent(new Event("input", { bubbles: true }));
		move(v, newWindow());
		await wait(20);
		expect(ed.editing).toBe("t1");
		expect(root.querySelector('[contenteditable="true"]')).toBe(block);
		expect(block.textContent).toBe("Hello typed");
	});

	it("T10 the zoom follows the new window: its own observer watches the canvas", async () => {
		const { v, ed } = await openView();
		const popout = newWindow();
		const there = observerClass();
		(popout as unknown as { ResizeObserver: unknown }).ResizeObserver = there.Fake;
		const scroll = ed.layout.scroll;
		let w = 1312;
		Object.defineProperty(scroll, "clientWidth", { configurable: true, get: () => w });
		Object.defineProperty(scroll, "clientHeight", { configurable: true, get: () => 2000 });
		move(v, popout);
		there.fire();
		expect(Math.round(ed.zoom * 100)).toBe(100);
		w = 672;
		there.fire();
		expect(Math.round(ed.zoom * 100)).toBe(50);
	});

	it("T10 thumbnails are still redrawn after the window the tab was opened in is closed", async () => {
		const popout = newWindow();
		const { v, ed, root } = await openView(popout);
		move(v, window);
		/* A closed window runs no timers. */
		(popout as unknown as { setTimeout: unknown }).setTimeout = () => 0;
		const thumbLeft = () => (root.querySelector(".dje-thumb-host .el") as HTMLElement).style.left;
		const before = thumbLeft();
		const el = ed.elements()[0] as { x: number };
		el.x += 50;
		await ed.render();
		await wait(300);
		await tick();
		expect(thumbLeft()).not.toBe(before);
	});
});

describe("T10 a note with an embedded deck moved to another window", () => {
	class Seen {
		static all: Seen[] = [];
		readonly targets = new Set<Element>();
		constructor(readonly callback: (entries: IntersectionObserverEntry[]) => void) {
			Seen.all.push(this);
		}
		observe(el: Element): void {
			this.targets.add(el);
		}
		unobserve(el: Element): void {
			this.targets.delete(el);
		}
		disconnect(): void {
			this.targets.clear();
		}
	}

	async function embed() {
		Seen.all = [];
		(window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = Seen;
		const bytes = await bytesOf(deck);
		const queue = new DrawQueue(() => wait(0), (e) => {
			throw e;
		});
		const containerEl = document.body.appendChild(document.createElement("div"));
		const migrated: Migrated[] = [];
		const controller = new EmbedController(
			{
				containerEl,
				lang: "en",
				idPrefix: "t",
				queue,
				onInserted: () => () => undefined,
				onMigrated: (_el, cb) => {
					migrated.push(cb);
					return () => void migrated.splice(migrated.indexOf(cb), 1);
				},
				readFile: () => Promise.resolve(bytes.slice(0)),
			},
			1,
		);
		controller.start();
		const shadow = containerEl.querySelector(".deckjson-embed")?.shadowRoot as ShadowRoot;
		const show = async () => {
			for (const o of Seen.all) for (const target of o.targets) o.callback([{ target, isIntersecting: true } as unknown as IntersectionObserverEntry]);
			await queue.idle();
		};
		await show();
		return { containerEl, controller, migrated, shadow, queue, show };
	}

	/** The move, with what Chromium does to a shadow root's adopted sheets on the way. */
	function moveEmbed(e: Awaited<ReturnType<typeof embed>>, win: Win): void {
		win.document.body.appendChild(e.containerEl);
		e.shadow.adoptedStyleSheets = [];
		for (const fn of [...e.migrated]) fn(win);
	}

	const frameRules = (at: ShadowRoot) => at.adoptedStyleSheets.filter((s) => Array.from(s.cssRules, (r) => r.cssText).join("").includes(".scaler")).length;

	it("T10 the embed gets its frame's rules, the slide's rules and the fonts again in the new window", async () => {
		const e = await embed();
		const popout = newWindow();
		moveEmbed(e, popout);
		expect(frameRules(e.shadow)).toBe(1);
		expect(slideSheets(e.shadow)).toEqual(["rules"]);
		expect(slideSheets(popout.document)).toEqual(["fonts"]);
		e.controller.stop();
		expect(e.migrated.length).toBe(0);
	});

	it("T10 a redraw after the move keeps the slide's rules inside the embed", async () => {
		const e = await embed();
		const popout = newWindow();
		/* The shadow root was made in the first window: the new window's ShadowRoot class does not know it. */
		(popout as unknown as { ShadowRoot: unknown }).ShadowRoot = class Foreign {};
		moveEmbed(e, popout);
		expect(slideSheets(e.shadow)).toEqual(["rules"]);
		expect(popout.document.adoptedStyleSheets.length).toBe(1);
	});

	it("T10 the slide follows the width of the note in the new window", async () => {
		const e = await embed();
		const popout = newWindow();
		const there = observerClass();
		(popout as unknown as { ResizeObserver: unknown }).ResizeObserver = there.Fake;
		const host = e.containerEl.querySelector(".deckjson-embed") as HTMLElement;
		let width = 640;
		Object.defineProperty(host, "clientWidth", { configurable: true, get: () => width });
		moveEmbed(e, popout);
		const frame = e.shadow.querySelector(".frame") as HTMLElement;
		expect(frame.style.getPropertyValue("--deckjson-frame-w")).toBe("640px");
		width = 320;
		there.fire();
		expect(frame.style.getPropertyValue("--deckjson-frame-w")).toBe("320px");
	});
});

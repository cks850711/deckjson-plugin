// @vitest-environment happy-dom
/* P01: the slide show. It covers the window (happy-dom has no full screen; the tests that need one bring a stand-in),
 * takes every key, never changes the deck, and leaves the editor on the page that was seen last. */
import { Window } from "happy-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { followWindow, mount, present, type EditorInstance, type MountOptions } from "../../src/editor/index";
import { openGeomEditor } from "../../src/editor/geom-session";
import { installFakeCanvas } from "../core/render-dom";

installFakeCanvas();

type Json = Record<string, unknown>;
const text = (id: string, run: Json): Json => ({ id, type: "text", x: 100, y: 80, w: 300, h: 60, paras: [{ align: "left", runs: [{ sizePt: 18, ...run }] }] });
/** Pages p1 to p5; p3 is skipped. `more` adds to a page by its number. */
const deck = (more: Record<number, Json> = {}): Json => ({
	format: "deckjson", version: 1, lang: "zh-TW", stage: { w: 1280, h: 720 },
	pages: [1, 2, 3, 4, 5].map((n) => ({ id: `p${String(n)}`, ...(n === 3 ? { skip: true } : {}), elements: [text(`t${String(n)}`, { text: `Page ${String(n)}` })], ...more[n] })),
});

const opened: EditorInstance[] = [];
afterEach(() => {
	for (const ed of opened.splice(0)) ed.destroy();
	document.body.replaceChildren();
	vi.restoreAllMocks();
	vi.useRealTimers();
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const show = () => document.querySelector<HTMLElement>('[data-role="present"]');
const layers = () => Array.from(document.querySelectorAll<HTMLElement>('[data-role="present-page"]'));
/** The pages that are drawn in the show and not hidden, by the text on them. */
const seen = () => layers().filter((n) => n.dataset.waiting === undefined).map((n) => n.textContent);
/** The black page is on. Not without a show: a show that was left is not at its end. */
const over = () => document.querySelector<HTMLElement>('[data-role="present-end"]')?.hidden === false;
const button = (root: Element) => root.querySelector<HTMLButtonElement>('[data-role="present-open"]') as HTMLButtonElement;

function press(k: string, more: KeyboardEventInit = {}): KeyboardEvent {
	const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...more });
	(document.activeElement ?? document.body).dispatchEvent(e);
	return e;
}
const click = (n: Element, more: MouseEventInit = {}) => n.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1, ...more }));
/** Lets the page that was asked for be drawn. */
const drawn = () => wait(20);

async function open(options: Partial<MountOptions> = {}, page?: string) {
	const root = document.body.appendChild(document.createElement("div"));
	const ed = await mount(root, { deck: deck(), lang: "zh", zoom: 1, ...options });
	opened.push(ed);
	if (page) ed.openPage(page);
	await ed.drawsDone();
	return { ed, root };
}
async function start(options: Partial<MountOptions> = {}, page?: string) {
	const o = await open(options, page);
	click(button(o.root));
	await drawn();
	return o;
}

describe("P01 the pages of the show", () => {
	it("P01 the button shows the open page over the whole window, and the keys go on and back past a skipped page", async () => {
		await start({}, "p2");
		expect(show()?.parentElement).toBe(document.body);
		expect(seen()).toEqual(["Page 2"]);
		const steps: [string, string][] = [["ArrowRight", "Page 4"], ["ArrowLeft", "Page 2"], ["ArrowDown", "Page 4"], ["ArrowUp", "Page 2"], [" ", "Page 4"], ["PageUp", "Page 2"], ["PageDown", "Page 4"], ["Backspace", "Page 2"], ["Enter", "Page 4"], ["Home", "Page 1"], ["End", "Page 5"]];
		for (const [k, page] of steps) {
			expect(press(k).defaultPrevented, k).toBe(true);
			await drawn();
			expect(seen(), k).toEqual([page]);
		}
	});

	it("P01 a show started on a skipped page shows it first; going back passes it over", async () => {
		await start({}, "p3");
		expect(seen()).toEqual(["Page 3"]);
		press("ArrowRight");
		await drawn();
		expect(seen()).toEqual(["Page 4"]);
		press("ArrowLeft");
		await drawn();
		expect(seen()).toEqual(["Page 2"]);
	});

	it("P01 a press goes on; the second press of the double-click that opened the show does not", async () => {
		await start();
		const box = show() as HTMLElement;
		click(box, { detail: 2 });
		await drawn();
		expect(seen()).toEqual(["Page 1"]);
		click(box);
		await drawn();
		expect(seen()).toEqual(["Page 2"]);
		click(box, { button: 2 });
		await drawn();
		expect(seen()).toEqual(["Page 2"]);
	});

	it("P01 the key that opened the show, still held, turns no page; held after a new press it does", async () => {
		await start();
		press("Enter", { repeat: true });
		await drawn();
		expect(seen()).toEqual(["Page 1"]);
		press("ArrowRight");
		press("ArrowRight", { repeat: true });
		await drawn();
		expect(seen()).toEqual(["Page 4"]);
	});
});

describe("P01 after the last page", () => {
	async function atEnd() {
		const o = await start({}, "p5");
		press("ArrowRight");
		return o;
	}

	it("P01 a black page says that the show is over, back shows the last page again, the next key leaves", async () => {
		const { ed } = await atEnd();
		expect(over()).toBe(true);
		expect(document.querySelector('[data-role="present-end"]')?.textContent).toBe("放映結束，按任意鍵離開");
		press("ArrowLeft");
		await drawn();
		expect([over(), seen()]).toEqual([false, ["Page 5"]]);
		press("ArrowRight");
		press("Shift");
		press("ArrowRight", { repeat: true });
		press("ArrowRight", { repeat: true });
		expect(show()).not.toBeNull();
		expect(over()).toBe(true);
		press("ArrowRight");
		expect(show()).toBeNull();
		expect(over()).toBe(false);
		expect(ed.pageId).toBe("p5");
	});

	it("P01 any other key and a click leave too", async () => {
		for (const leave of [() => void press("q"), () => void click(show() as HTMLElement)]) {
			await atEnd();
			leave();
			expect(show()).toBeNull();
		}
	});

	it("P01 the line is English in an English editor", async () => {
		await start({ lang: "en" }, "p5");
		press("ArrowRight");
		expect(document.querySelector('[data-role="present-end"]')?.textContent).toBe("End of slide show. Press any key to exit.");
	});
});

describe("P01 leaving", () => {
	it("P01 Escape goes back to the editor on the page that was seen last, with the focus in it", async () => {
		const { ed, root } = await start();
		expect(root.hasAttribute("inert")).toBe(true);
		press("ArrowRight");
		press("ArrowRight");
		press("Escape");
		expect([show(), ed.pageId, root.hasAttribute("inert"), document.activeElement]).toEqual([null, "p4", false, root]);
		expect(root.querySelector('[data-page-id="p4"]')?.getAttribute("data-active")).toBe("true");
	});

	it("P01 the deck and its undo steps are as they were, whatever is pressed", async () => {
		const { ed } = await open();
		ed.setSelection(["t1"]);
		const was = JSON.stringify(ed.deck);
		present(ed);
		for (const k of ["Delete", "Backspace", "ArrowLeft", "x", "Tab", "F5"]) expect(press(k).defaultPrevented, k).toBe(true);
		for (const k of ["z", "d", "b", "v", "s", "a", "w", "ArrowRight"]) for (const mod of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }]) expect(press(k, mod).defaultPrevented, k).toBe(true);
		await drawn();
		expect(seen()).toEqual(["Page 1"]);
		press("Escape");
		await ed.drawsDone();
		expect(JSON.stringify(ed.deck)).toBe(was);
		expect(ed.history.canUndo()).toBe(false);
		/* The key that left the show is still held. */
		for (const k of ["ArrowRight", "ArrowDown", "Backspace"]) ed.handleKey(new KeyboardEvent("keydown", { key: k, repeat: true, cancelable: true }));
		expect([JSON.stringify(ed.deck), ed.pageId]).toEqual([was, "p1"]);
	});

	it("P01 quitting, hiding and minimizing the program stay the system's", async () => {
		await start();
		for (const k of ["q", "h", "m"]) expect(press(k, { metaKey: true }).defaultPrevented, k).toBe(false);
		expect(show()).not.toBeNull();
	});

	it("P01 text being typed is in the deck, and shown", async () => {
		const { ed, root } = await open();
		const box = root.querySelector('[data-role="slide"] [data-id="t1"]') as HTMLElement;
		for (const type of ["pointerdown", "pointerup", "pointerdown", "pointerup"]) box.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 150, clientY: 100, pointerId: 1, button: 0 }));
		await ed.drawsDone();
		expect(ed.editing).toBe("t1");
		const run = root.querySelector('[data-p="0"] [data-r]') as HTMLElement;
		run.textContent = "Typed";
		run.dispatchEvent(new Event("input", { bubbles: true }));
		present(ed);
		await drawn();
		expect([ed.editing, seen()]).toEqual([null, ["Typed"]]);
	});

	it.each([
		["the editor goes away (tab closed, file changed, plugin disabled)", (ed: EditorInstance) => ed.destroy()],
		["the tab moves to another window", (ed: EditorInstance) => {
			const doc = new Window().document as unknown as Document;
			doc.body.appendChild(doc.adoptNode(ed.root));
			followWindow(ed);
		}],
	])("P01 nothing is left when %s", async (_name, end) => {
		const release = vi.fn();
		const { ed } = await open({ services: { holdKeys: () => release }, deck: deck({ 2: { transition: { type: "fade" } } }) });
		const set = vi.spyOn(window, "setTimeout");
		const clear = vi.spyOn(window, "clearTimeout");
		present(ed);
		press("ArrowRight");
		const waiting = () => {
			const gone = new Set(clear.mock.calls.map((c) => c[0]));
			return set.mock.results.map((r) => r.value as unknown).filter((id) => !gone.has(id as never)).length;
		};
		const before = waiting();
		end(ed);
		expect(show()).toBeNull();
		expect(release).toHaveBeenCalledTimes(1);
		expect(ed.root.hasAttribute("inert")).toBe(false);
		expect(waiting()).toBeLessThan(before);
		/* An editor that went on shows the next one in the window it is in now. */
		expect(present(ed)).toBe(!ed.isDestroyed());
		if (!ed.isDestroyed()) expect([show(), ed.viewDoc.querySelectorAll('[data-role="present"]').length]).toEqual([null, 1]);
	});
});

describe("P01 transitions", () => {
	const typed = (type: string, dur?: number) => ({ transition: { type, ...(dur === undefined ? {} : { dur }) } });
	const kind = () => layers().map((n) => n.dataset.move ?? "");

	it("P01 the transition of the page that is entered runs once it is drawn, and leaves one page", async () => {
		await start({ deck: deck({ 2: typed("morph", 150) }) });
		press("ArrowRight");
		await drawn();
		expect([seen(), kind()]).toEqual([["Page 1", "Page 2"], ["", "fade"]]);
		await wait(260);
		expect([seen(), kind()]).toEqual([["Page 2"], [""]]);
	});

	it("P01 push moves the old page too", async () => {
		await start({ deck: deck({ 2: typed("push") }) });
		press("ArrowRight");
		await drawn();
		expect(kind()).toEqual(["push-out", "push"]);
	});

	it("P01 none on the way back, none at the start", async () => {
		await start({ deck: deck({ 1: typed("fade"), 2: typed("fade") }) }, "p2");
		expect(kind()).toEqual([""]);
		press("ArrowLeft");
		await drawn();
		expect([seen(), kind()]).toEqual([["Page 1"], [""]]);
	});

	it("P01 none for people who asked the system for less motion", async () => {
		vi.spyOn(window, "matchMedia").mockImplementation((q) => ({ matches: q.includes("reduce") }) as MediaQueryList);
		await start({ deck: deck({ 2: typed("wipe") }) });
		press("ArrowRight");
		await drawn();
		expect([seen(), kind()]).toEqual([["Page 2"], [""]]);
	});

	it("P01 fast presses end the transition that runs: never more than two pages, and the right one in the end", async () => {
		await start({ deck: deck({ 2: typed("push"), 4: typed("fade"), 5: typed("wipe") }) });
		for (const k of ["ArrowRight", "ArrowRight", "ArrowRight", "ArrowLeft", "ArrowLeft", "ArrowRight", "ArrowRight", "ArrowLeft", "ArrowRight"]) {
			press(k);
			expect(layers().length).toBeLessThanOrEqual(2);
			await wait(5);
		}
		await wait(900);
		expect([seen(), kind()]).toEqual([["Page 5"], [""]]);
	});
});

describe("P01 links on the slides", () => {
	const services = () => ({ openLink: vi.fn<(url: string) => void>() });
	const run = (word: string) => Array.from(show()?.querySelectorAll("span") ?? []).find((n) => n.textContent === word) as HTMLElement;

	it("P01 a link in a text goes to its page, a skipped one too", async () => {
		await start({ deck: deck({ 1: { elements: [text("a", { text: "jump", link: { slide: 3 } })] } }) });
		click(run("jump"));
		await drawn();
		expect(seen()).toEqual(["Page 3"]);
	});

	it("P01 a link on an object hands its address to the shell and turns no page", async () => {
		const s = services();
		await start({ services: s, deck: deck({ 1: { elements: [{ ...text("a", { text: "site" }), link: { url: "https://example.com/" } }, { id: "s", type: "shape", shape: "rect", x: 0, y: 0, w: 50, h: 50, link: { url: "https://example.com/s" } }] } }) });
		click((show() as HTMLElement).querySelector('[data-id="s"]') as Element);
		await drawn();
		expect(s.openLink.mock.calls).toEqual([["https://example.com/s"]]);
		expect(show()?.textContent).toContain("site");
	});

	it("P01 an address that would open a file or a program is not followed", async () => {
		const s = services();
		await start({ services: s, deck: deck({ 1: { elements: [text("a", { text: "file", link: { url: "file:///etc/hosts" } })] } }) });
		click(run("file"));
		await drawn();
		expect(s.openLink).not.toHaveBeenCalled();
		expect(seen()).toEqual(["file"]);
	});
});

describe("P01 the screen and the keys of the program around it", () => {
	function fullScreen(grant: boolean) {
		let on: Element | null = null;
		const change = (el: Element | null) => {
			const at = el ?? on;
			on = el;
			at?.dispatchEvent(new Event("fullscreenchange", { bubbles: true }));
		};
		Object.defineProperty(document, "fullscreenElement", { get: () => on, configurable: true });
		const request = vi.fn(function (this: Element) {
			if (!grant) return Promise.reject(new TypeError("denied"));
			change(this);
			return Promise.resolve();
		});
		Object.defineProperty(HTMLElement.prototype, "requestFullscreen", { value: request, configurable: true });
		const exit = vi.fn(() => (change(null), Promise.resolve()));
		Object.defineProperty(document, "exitFullscreen", { value: exit, configurable: true });
		return { request, exit, change };
	}
	afterEach(() => {
		delete (HTMLElement.prototype as Partial<HTMLElement>).requestFullscreen;
		for (const k of ["exitFullscreen", "fullscreenElement"]) Reflect.deleteProperty(document, k);
	});

	it("P01 it asks for the full screen and gives it back", async () => {
		const f = fullScreen(true);
		await start();
		expect(f.request.mock.contexts).toEqual([show()]);
		press("Escape");
		expect([f.exit.mock.calls.length, show()]).toEqual([1, null]);
	});

	it("P01 the browser's own way out of the full screen ends the show", async () => {
		const f = fullScreen(true);
		const { ed } = await start();
		press("ArrowRight");
		f.change(null);
		expect([show(), ed.pageId]).toEqual([null, "p2"]);
	});

	it("P01 refused, the show covers the window and goes on", async () => {
		const f = fullScreen(false);
		await start();
		press("ArrowRight");
		await drawn();
		expect([f.request.mock.calls.length, f.exit.mock.calls.length, seen()]).toEqual([1, 0, ["Page 2"]]);
	});

	it("P01 the shell's keys come first and count once, also when the page gets them afterwards", async () => {
		let use: ((e: KeyboardEvent) => boolean) | null = null;
		const release = vi.fn();
		await start({ services: { holdKeys: (fn) => ((use = fn), release) } });
		const e = new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true });
		expect((use as unknown as (e: KeyboardEvent) => boolean)(e)).toBe(true);
		show()?.dispatchEvent(e);
		await drawn();
		expect(seen()).toEqual(["Page 2"]);
		press("Escape");
		expect(release).toHaveBeenCalledTimes(1);
	});

	it("P01 no show while the shape editor or a dialog is open; one show at a time", async () => {
		const said: string[] = [];
		const shape = { id: "g", type: "shape", shape: "custGeom", x: 10, y: 10, w: 100, h: 100, points: [{ x: 0, y: 0, moveTo: true }, { x: 100, y: 0 }, { x: 100, y: 100 }, { close: true }] };
		const { ed, root } = await open({ deck: deck({ 1: { elements: [shape] } }), services: { notify: (m) => void said.push(m) } });
		await openGeomEditor(ed, ed.deck.pages[0]?.elements[0] as never);
		expect(ed.debugState().geom.open).toBe(true);
		expect(present(ed)).toBe(false);
		expect([show(), said, ed.debugState().geom.open]).toEqual([null, ["圖形編輯器開著時不能用，請先按「確定」或「取消」"], true]);
		click(root.querySelector('[data-role="geom-cancel"]') as Element);
		expect(ed.debugState().geom.open).toBe(false);
		click(root.querySelector('[data-role="snap-open"]') as Element);
		expect(present(ed)).toBe(false);
		click(root.querySelector('[data-role="snap-close"]') as Element);
		expect(present(ed)).toBe(true);
		expect(present(ed)).toBe(false);
		expect(document.querySelectorAll('[data-role="present"]').length).toBe(1);
	});

	it("P01 from the slide sorter the show starts on the marked page and goes back to the sorter", async () => {
		const { ed, root } = await open({}, "p2");
		click(root.querySelector('[data-role="sorter-toggle"]') as Element);
		present(ed);
		await drawn();
		expect(seen()).toEqual(["Page 2"]);
		press("ArrowRight");
		press("Escape");
		expect([ed.pageId, root.querySelector(".dje-sorting") !== null]).toEqual(["p4", true]);
	});
});

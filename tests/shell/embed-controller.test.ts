// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { deckToBytes } from "../../src/core/io/container";
import { DrawQueue } from "../../src/shell/draw-queue";
import { EmbedController } from "../../src/shell/embed-controller";

// One embed wired up as the Obsidian component does it: insertion reports and file reads are
// stand-ins, the IntersectionObserver is a fake the test drives, the drawing is real. Checks the
// order of events, not pixels.

class FakeObserver {
	static all: FakeObserver[] = [];
	readonly targets = new Set<Element>();
	disconnected = false;
	constructor(readonly callback: (entries: IntersectionObserverEntry[]) => void) {
		FakeObserver.all.push(this);
	}
	observe(el: Element): void {
		this.targets.add(el);
	}
	unobserve(el: Element): void {
		this.targets.delete(el);
	}
	disconnect(): void {
		this.disconnected = true;
	}
	report(isIntersecting: boolean): void {
		for (const target of this.targets) this.callback([{ target, isIntersecting } as unknown as IntersectionObserverEntry]);
	}
}

const win = window as unknown as { IntersectionObserver: unknown; ResizeObserver: unknown };
const saved = { io: win.IntersectionObserver, ro: win.ResizeObserver };
const inserted = new Set<() => void>();

beforeEach(() => {
	FakeObserver.all = [];
	inserted.clear();
	win.IntersectionObserver = FakeObserver;
	win.ResizeObserver = class {
		observe(): void {}
		disconnect(): void {}
	};
});

afterEach(() => {
	win.IntersectionObserver = saved.io;
	win.ResizeObserver = saved.ro;
	document.body.replaceChildren();
});

const pages = (label: string) => ({ pages: [1, 2, 3].map((n) => ({ id: `p${n}`, elements: [{ id: `t${n}`, type: "text", x: 0, y: 0, w: 300, h: 40, text: `${label} ${n}` }] })) });

async function setup(page: number, first?: Uint8Array) {
	let bytes: Uint8Array = first ?? (await deckToBytes(pages("v1")));
	const reads: number[] = [];
	const queue = new DrawQueue(() => new Promise((r) => setTimeout(r, 0)), (e) => {
		throw e;
	});
	const containerEl = document.createElement("div");
	const controller = new EmbedController({
		containerEl,
		lang: "en",
		idPrefix: "t",
		queue,
		onInserted: (_el, cb) => {
			inserted.add(cb);
			return () => inserted.delete(cb);
		},
		readFile: async () => {
			reads.push(reads.length + 1);
			return bytes.slice().buffer;
		},
	}, page);
	controller.start();
	const shadow = () => containerEl.querySelector(".deckjson-embed")?.shadowRoot ?? null;
	return {
		controller, containerEl, queue, reads, shadow,
		text: () => shadow()?.querySelector("[data-id]")?.textContent ?? null,
		insert: () => {
			document.body.appendChild(containerEl);
			inserted.forEach((cb) => cb());
		},
		io: () => FakeObserver.all[0] as FakeObserver,
		change: async (label: string) => {
			bytes = await deckToBytes(pages(label));
			controller.fileChanged();
		},
	};
}

describe("E02 drawing waits for the screen", () => {
	it("E02 the file is read and drawn only once the embed is in the page and on screen", async () => {
		const t = await setup(2);
		await t.queue.idle();
		expect(FakeObserver.all).toEqual([]);
		expect(t.shadow()?.querySelector(".placeholder")).not.toBeNull();
		t.insert();
		expect(t.io().targets.size).toBe(1);
		t.io().report(false);
		await t.queue.idle();
		expect(t.reads).toEqual([]);
		t.io().report(true);
		await t.queue.idle();
		expect(t.reads).toEqual([1]);
		expect(t.text()).toBe("v1 2");
		expect(t.containerEl.classList.contains("deckjson-embed-host")).toBe(true);
	});
});

describe("E05 an idle embed stays idle", () => {
	it("E05 more on-screen reports and a second start draw nothing", async () => {
		const t = await setup(1);
		t.insert();
		t.io().report(true);
		await t.queue.idle();
		t.io().report(true);
		t.controller.start();
		await t.queue.idle();
		expect(t.reads).toEqual([1]);
		expect(t.containerEl.querySelectorAll(".deckjson-embed").length).toBe(1);
	});

	it("E05 stopping disconnects the observer, removes the embed and ignores later changes", async () => {
		const t = await setup(1);
		t.insert();
		t.io().report(true);
		await t.queue.idle();
		t.controller.stop();
		expect(t.io().disconnected).toBe(true);
		expect(inserted.size).toBe(0);
		expect(t.shadow()).toBeNull();
		await t.change("v2");
		t.io().report(true);
		await t.queue.idle();
		expect(t.reads).toEqual([1]);
		t.controller.start();
		expect(t.shadow()).toBeNull();
	});

	it("E05 stopping during a draw leaves nothing behind", async () => {
		const t = await setup(1);
		t.insert();
		t.io().report(true);
		t.controller.stop();
		await t.queue.idle();
		expect(t.reads).toEqual([]);
		expect(t.shadow()).toBeNull();
	});
});

describe("E01 back on screen and file changes", () => {
	it("E01 scrolled away and back, the slide is still there and is not read again", async () => {
		const t = await setup(3);
		t.insert();
		t.io().report(true);
		await t.queue.idle();
		t.io().report(false);
		t.io().report(true);
		await t.queue.idle();
		expect(t.reads).toEqual([1]);
		expect(t.text()).toBe("v1 3");
	});

	it("E01 a change on screen redraws at once; a change off screen waits for the return", async () => {
		const t = await setup(1);
		t.insert();
		t.io().report(true);
		await t.queue.idle();
		await t.change("v2");
		await t.queue.idle();
		expect(t.text()).toBe("v2 1");
		t.io().report(false);
		await t.change("v3");
		await t.queue.idle();
		expect(t.reads).toEqual([1, 2]);
		t.io().report(true);
		await t.queue.idle();
		expect(t.reads).toEqual([1, 2, 3]);
		expect(t.text()).toBe("v3 1");
	});

	it("E01 a file that cannot be read shows a message until the file is fixed", async () => {
		const t = await setup(1, new Uint8Array([1, 2, 3]));
		t.insert();
		t.io().report(true);
		await t.queue.idle();
		expect(t.shadow()?.querySelector(".error")?.textContent).toMatch(/^Cannot show this deck: /);
		t.io().report(false);
		t.io().report(true);
		await t.queue.idle();
		expect(t.reads).toEqual([1]);
		await t.change("v2");
		await t.queue.idle();
		expect(t.reads).toEqual([1, 2]);
		expect(t.text()).toBe("v2 1");
	});

	it("E01 the size alias Obsidian sets on the element after start scales the slide", async () => {
		const t = await setup(1);
		t.containerEl.setAttribute("width", "640");
		t.insert();
		t.io().report(true);
		await t.queue.idle();
		const frame = t.shadow()?.querySelector<HTMLElement>(".frame");
		expect(frame?.style.getPropertyValue("--deckjson-frame-w")).toBe("640px");
	});
});

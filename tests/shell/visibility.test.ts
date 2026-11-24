// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { VisibilityWatch } from "../../src/shell/visibility";

// The observer is started only once the element is in a page, and afresh after every insertion.
// A fake IntersectionObserver records what it is asked to watch; tests report entries by hand.

class FakeObserver {
	static all: FakeObserver[] = [];
	readonly targets = new Set<Element>();
	observeCalls = 0;
	disconnected = false;
	constructor(readonly callback: (entries: IntersectionObserverEntry[]) => void) {
		FakeObserver.all.push(this);
	}
	observe(el: Element): void {
		this.observeCalls++;
		this.targets.add(el);
	}
	unobserve(el: Element): void {
		this.targets.delete(el);
	}
	disconnect(): void {
		this.disconnected = true;
		this.targets.clear();
	}
	report(target: Element, isIntersecting: boolean): void {
		this.callback([entry(target, isIntersecting)]);
	}
}

function entry(target: Element, isIntersecting: boolean): IntersectionObserverEntry {
	return { target, isIntersecting } as unknown as IntersectionObserverEntry;
}

/** Stands in for Obsidian's onNodeInserted: the test calls `insert()` after putting the element in. */
function insertions() {
	const listeners = new Set<() => void>();
	return {
		onInserted: (_el: HTMLElement, cb: () => void) => {
			listeners.add(cb);
			return () => listeners.delete(cb);
		},
		insert: () => listeners.forEach((cb) => cb()),
		get count() {
			return listeners.size;
		},
	};
}

const win = window as unknown as { IntersectionObserver: unknown };
let saved: unknown;

beforeEach(() => {
	saved = win.IntersectionObserver;
	win.IntersectionObserver = FakeObserver;
	FakeObserver.all = [];
});

afterEach(() => {
	win.IntersectionObserver = saved;
	document.body.replaceChildren();
});

const turn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe("E02 observing only an element in the page", () => {
	it("E02 an element built before it is in the page is observed once it is put in", async () => {
		const el = document.createElement("div");
		const ins = insertions();
		const seen: boolean[] = [];
		const watch = new VisibilityWatch(el, (v) => seen.push(v), ins.onInserted);
		watch.start();
		await turn();
		expect(FakeObserver.all).toEqual([]);
		document.body.appendChild(el);
		ins.insert();
		expect(FakeObserver.all.length).toBe(1);
		const io = FakeObserver.all[0] as FakeObserver;
		expect(io.targets.has(el)).toBe(true);
		io.report(el, true);
		expect(seen).toEqual([true]);
	});

	it("E02 an element already in the page is observed at once", () => {
		const el = document.body.appendChild(document.createElement("div"));
		const watch = new VisibilityWatch(el, () => undefined, insertions().onInserted);
		watch.start();
		expect(FakeObserver.all[0]?.targets.has(el)).toBe(true);
	});

	it("E02 without an insertion report, one look on the next turn still finds it", async () => {
		const el = document.createElement("div");
		const watch = new VisibilityWatch(el, () => undefined, insertions().onInserted);
		watch.start();
		document.body.appendChild(el);
		await turn();
		expect(FakeObserver.all[0]?.targets.has(el)).toBe(true);
	});
});

describe("E01 taken out of the page and put back", () => {
	it("E01 every insertion observes the element afresh", () => {
		const el = document.body.appendChild(document.createElement("div"));
		const ins = insertions();
		const watch = new VisibilityWatch(el, () => undefined, ins.onInserted);
		watch.start();
		el.remove();
		ins.insert();
		const io = FakeObserver.all[0] as FakeObserver;
		expect(io.observeCalls).toBe(1);
		document.body.appendChild(el);
		ins.insert();
		expect(FakeObserver.all.length).toBe(1);
		expect(io.observeCalls).toBe(2);
		expect(io.targets.has(el)).toBe(true);
	});

	it("E01 reports the latest entry for the element and ignores other targets", () => {
		const el = document.body.appendChild(document.createElement("div"));
		const other = document.createElement("div");
		const seen: boolean[] = [];
		new VisibilityWatch(el, (v) => seen.push(v), insertions().onInserted).start();
		const io = FakeObserver.all[0] as FakeObserver;
		io.callback([
			entry(el, true),
			entry(other, true),
			entry(el, false),
		]);
		io.report(other, true);
		expect(seen).toEqual([false]);
	});
});

describe("E05 stopping", () => {
	it("E05 stop disconnects the observer and the insertion listener, and nothing is reported after", () => {
		const el = document.body.appendChild(document.createElement("div"));
		const ins = insertions();
		const seen: boolean[] = [];
		const watch = new VisibilityWatch(el, (v) => seen.push(v), ins.onInserted);
		watch.start();
		expect(watch.observing).toBe(true);
		expect(ins.count).toBe(1);
		const io = FakeObserver.all[0] as FakeObserver;
		watch.stop();
		expect(io.disconnected).toBe(true);
		expect(watch.observing).toBe(false);
		expect(ins.count).toBe(0);
		io.report(el, true);
		ins.insert();
		expect(seen).toEqual([]);
		expect(FakeObserver.all.length).toBe(1);
	});

	it("E05 start after stop, or a second start, does nothing", () => {
		const el = document.body.appendChild(document.createElement("div"));
		const ins = insertions();
		const watch = new VisibilityWatch(el, () => undefined, ins.onInserted);
		watch.start();
		watch.start();
		expect(ins.count).toBe(1);
		expect(FakeObserver.all.length).toBe(1);
		watch.stop();
		watch.start();
		expect(ins.count).toBe(0);
		expect(FakeObserver.all.length).toBe(1);
	});
});

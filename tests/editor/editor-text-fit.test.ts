// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanUp, dbl, el, open, press, role, run, select, tab, tick } from "./text-panel-helpers";

cleanUp();

type Rec = Record<string, unknown>;
const texts = (ed: { elements(): unknown[] }, id: string): [string, unknown][] =>
	((ed.elements().find((e) => (e as Rec).id === id) as Rec).paras as { runs: { text: string; sup?: boolean; sub?: boolean }[] }[])[0]?.runs.map((r) => [r.text, r.sup ? "sup" : r.sub ? "sub" : undefined]) ?? [];

describe("superscript and subscript buttons", () => {
	it("K15 with characters selected while editing, superscript applies to those characters only and the editing goes on", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 5, 0, 11);
		await press(root, "text-sup");
		expect(texts(ed, "t1")).toEqual([["Hello", undefined], [" world", "sup"]]);
		expect(ed.debugState().editing).toBe("t1");
		expect(role(root, "text-sup")?.getAttribute("aria-pressed")).toBe("true");
		expect(role(root, "text-sub")?.getAttribute("aria-pressed")).toBe("false");
	});

	it("K15 pressing superscript and then subscript on the same characters swaps them, and pressing it again takes it off", async () => {
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		select(ed, r, 0, 0, 0, 5);
		await press(root, "text-sup");
		await press(root, "text-sub");
		expect(texts(ed, "t1")[0]).toEqual(["Hello", "sub"]);
		await press(root, "text-sub");
		expect(texts(ed, "t1")).toEqual([["Hello world", undefined]]);
		expect(run(ed, "t1")).not.toHaveProperty("sub");
		expect(run(ed, "t1")).not.toHaveProperty("sup");
	});

	it("K15 with the box selected and no editing, it applies to the whole box", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t2"]);
		await press(root, "text-sub");
		expect(texts(ed, "t2")).toEqual([["First", "sub"]]);
		expect(((el(ed, "t2").paras as { runs: Rec[] }[])[1] as { runs: Rec[] }).runs[0]?.sub).toBe(true);
	});

	it("K15 one press is one undo step, and undo puts the characters back", async () => {
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		await press(root, "text-sup");
		expect(run(ed, "t1").sup).toBe(true);
		ed.undo();
		await tick();
		expect(run(ed, "t1")).not.toHaveProperty("sup");
		expect(ed.history.canUndo()).toBe(false);
	});
});

/* happy-dom does no layout, so the sizes a browser would measure are given by hand: `want` says,
   for a node, which of its sizes to report. */
const sizes: { fn: (n: HTMLElement) => Partial<Record<"scrollHeight" | "scrollWidth" | "offsetHeight" | "offsetWidth", number>> } = { fn: () => ({}) };
const restore: (() => void)[] = [];
function stubLayout(): void {
	for (const prop of ["scrollHeight", "scrollWidth", "offsetHeight", "offsetWidth"] as const) {
		const old = Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop);
		Object.defineProperty(HTMLElement.prototype, prop, { configurable: true, get(this: HTMLElement) { return sizes.fn(this)[prop] ?? 0; } });
		restore.push(() => (old ? Object.defineProperty(HTMLElement.prototype, prop, old) : Reflect.deleteProperty(HTMLElement.prototype, prop)));
	}
}
afterEach(() => {
	for (const f of restore.splice(0)) f();
	sizes.fn = () => ({});
});
const idOf = (n: HTMLElement): string | undefined => n.closest<HTMLElement>("[data-id]")?.dataset.id;
const frame = (root: Element, id: string): boolean => !!root.querySelector(`.el[data-id="${id}"]`)?.classList.contains("dje-overflow");

describe("the red frame for text that does not fit", () => {
	it("K15 a text box whose text is more than 2 px taller than the box gets the frame, one that is not does not", async () => {
		stubLayout();
		sizes.fn = (n) => (n.classList.contains("txt") ? { scrollHeight: idOf(n) === "t1" ? 63 : 62 } : {});
		const { root } = await open();
		expect(frame(root, "t1")).toBe(true); // 63 > 60 + 2
		expect(frame(root, "t2")).toBe(false); // 62 is not more than 110 + 2
	});

	it("K15 vertical text is judged by its width: tall is fine, wide is not", async () => {
		stubLayout();
		sizes.fn = (n) => (n.classList.contains("txt") && idOf(n) === "v1" ? { scrollHeight: 999, scrollWidth: 161 } : {});
		const { root } = await open();
		expect(frame(root, "v1")).toBe(false); // 161 is not more than 160 + 2
		sizes.fn = (n) => (n.classList.contains("txt") && idOf(n) === "v1" ? { scrollHeight: 0, scrollWidth: 163 } : {});
		const { root: again } = await open();
		expect(frame(again, "v1")).toBe(true);
	});

	it("K15 a shape with too much text is not marked, as in the reference", async () => {
		stubLayout();
		sizes.fn = (n) => (n.classList.contains("txt") ? { scrollHeight: 500 } : {});
		const { root } = await open();
		expect(frame(root, "s1")).toBe(false);
	});

	it("K15 the frame comes and goes with every input while the text is edited", async () => {
		stubLayout();
		let height = 40;
		sizes.fn = (n) => (n.classList.contains("txt") && idOf(n) === "t1" ? { scrollHeight: height } : {});
		const { ed, root } = await open();
		const r = await dbl(root, "t1");
		expect(frame(root, "t1")).toBe(false);
		height = 90;
		r.dispatchEvent(new Event("input", { bubbles: true }));
		expect(frame(root, "t1")).toBe(true);
		height = 50;
		r.dispatchEvent(new Event("input", { bubbles: true }));
		expect(frame(root, "t1")).toBe(false);
		expect(ed.debugState().editing).toBe("t1");
	});

	it("K15 the frame is not in the deck", async () => {
		stubLayout();
		sizes.fn = (n) => (n.classList.contains("txt") ? { scrollHeight: 900 } : {});
		const { ed } = await open();
		expect(JSON.stringify(ed.debugState().deck)).not.toContain("overflow");
	});
});

describe("fit to text", () => {
	/* The measuring copy is the box with class "measuring": its own size is 3 px of frame around
	   a text block that is `text` px tall, with `extra` px of glyphs sticking out. */
	const measure = (own: number, text: number, extra: number): void => {
		sizes.fn = (n) => {
			if (n.classList.contains("measuring")) return { offsetHeight: own, offsetWidth: own };
			if (n.classList.contains("txt") && n.closest(".measuring")) return { offsetHeight: text, scrollHeight: text + extra, offsetWidth: text, scrollWidth: text + extra };
			return {};
		};
	};
	const fit = async (root: Element) => {
		await tab(root, "layout");
		await press(root, "fit-content");
		await new Promise((r) => setTimeout(r, 0));
	};

	it("K15 a horizontal box takes the height of its text plus what sticks out, and keeps its width", async () => {
		stubLayout();
		measure(44, 40, 5);
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		await fit(root);
		expect(el(ed, "t1")).toMatchObject({ w: 300, h: 49, x: 100, y: 80 });
	});

	it("K15 a vertical box takes the width and keeps its height", async () => {
		stubLayout();
		measure(70, 66, 0);
		const { ed, root } = await open();
		ed.setSelection(["v1"]);
		await fit(root);
		expect(el(ed, "v1")).toMatchObject({ w: 70, h: 260 });
	});

	it("K15 pressing it again changes nothing and adds no undo step; the first press was one step", async () => {
		stubLayout();
		measure(44, 40, 0);
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		await fit(root);
		expect(el(ed, "t1").h).toBe(44);
		ed.undo();
		await tick();
		expect(el(ed, "t1").h).toBe(60);
		expect(ed.history.canUndo()).toBe(false);
		ed.redo();
		await tick();
		await fit(root);
		await fit(root);
		expect(el(ed, "t1").h).toBe(44);
		ed.undo();
		await tick();
		expect(el(ed, "t1").h).toBe(60); // both presses together were one step
	});

	it("K15 a box that already has the size makes no step", async () => {
		stubLayout();
		measure(60, 56, 0);
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		await fit(root);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K15 the measuring copy leaves nothing behind in the slide", async () => {
		stubLayout();
		measure(44, 40, 0);
		const { ed, root } = await open();
		ed.setSelection(["t1"]);
		const count = (): number => root.querySelectorAll('[data-role="slide"] .el, [data-role="slide"] .measuring').length;
		const before = count();
		await fit(root);
		expect(root.querySelectorAll(".measuring")).toHaveLength(0);
		expect(count()).toBe(before);
	});

	it("K15 a locked box is not resized", async () => {
		stubLayout();
		measure(44, 40, 0);
		const { ed, root } = await open();
		(el(ed, "t1")).locked = true;
		ed.setSelection(["t1"]);
		await fit(root);
		expect(el(ed, "t1").h).toBe(60);
	});
});

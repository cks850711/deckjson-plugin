// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { dbl } from "./format-helpers";
import { cleanUp, click, dragRow, names, open, openPanel, order, panel, role, rowIds, rowOf, rows, sub, tick } from "./layers-helpers";

cleanUp();

const TOP_FIRST = ["v", "t", "k", "h", "g2", "g1", "d", "c", "b", "a"];
const shown = (root: Element): string[] => Array.from(root.querySelectorAll<HTMLElement>("[data-role=slide] .el[data-id]")).map((n) => n.dataset.id ?? "");

describe("K27 opening the panel", () => {
	it("K27 the toolbar has a layers button, and the panel is closed until it is pressed", async () => {
		const { root } = await open();
		expect(role(root, "layers-toggle")).not.toBeNull();
		expect(panel(root)?.hidden).toBe(true);
		await openPanel(root);
		expect(panel(root)?.hidden).toBe(false);
	});

	it("K27 the button opens and closes it, and so does the close button", async () => {
		const { root } = await open();
		await openPanel(root);
		await openPanel(root);
		expect(panel(root)?.hidden).toBe(true);
		await openPanel(root);
		click(role(root, "layers-close"));
		expect(panel(root)?.hidden).toBe(true);
	});

	it("K27 lists every element of the page, the top one first, hidden and locked ones too", async () => {
		const { root } = await open();
		await openPanel(root);
		expect(rowIds(root)).toEqual(TOP_FIRST);
	});

	it("K27 the names: text cut at 18 characters, shape with text, shape names, a group sign", async () => {
		const { root } = await open();
		await openPanel(root);
		expect(names(root)).toEqual(["A very long line o", "Label inside", "矩形", "矩形", "⧉ 圓角矩形", "⧉ Group A", "直線", "橢圓", "矩形", "Title"]);
	});

	it("K27 a picture, a table, a chart and a video are named by their type", async () => {
		const root = document.createElement("div");
		document.body.appendChild(root);
		const { mount } = await import("../../src/editor/index");
		const els = [
			{ id: "i", type: "image", x: 0, y: 0, w: 10, h: 10, dataUrl: "data:image/png;base64,AAAA" },
			{ id: "tb", type: "table", x: 0, y: 20, colW: [50], rowH: [20], cells: [[{ paras: [{ runs: [{ text: "x" }] }] }]] },
			{ id: "ch", type: "chart", x: 0, y: 50, w: 100, h: 50, option: {} },
			{ id: "vd", type: "video", x: 0, y: 100, w: 100, h: 50, src: "https://example.com/a.mp4" },
		];
		const ed = await mount(root, { deck: { format: "deckjson", version: 1, lang: "zh-TW", pages: [{ id: "p1", elements: els }] }, lang: "en", idPrefix: "t", zoom: 1 });
		await openPanel(root);
		expect(names(root)).toEqual(["Video", "Chart", "Table", "Image"]);
		ed.destroy();
	});

	it("K27 the flags of the rows: hidden, locked, and nothing is selected", async () => {
		const { root } = await open();
		await openPanel(root);
		expect(rowOf(root, "h").dataset.hidden).toBe("true");
		expect(rowOf(root, "k").dataset.locked).toBe("true");
		expect(rowOf(root, "a").dataset.hidden).not.toBe("true");
		expect(rows(root).some((r) => r.dataset.selected === "true")).toBe(false);
	});

	it("K27 the labels are English in an English editor", async () => {
		const { root } = await open("en");
		expect(role(root, "layers-toggle")?.textContent).toBe("Layers");
		await openPanel(root);
		expect(sub(rowOf(root, "a"), "layer-eye").title).toBe("Show / hide");
	});
});

describe("K27 the list follows the page", () => {
	it("K27 a selection on the slide highlights its rows, also when the panel is opened afterwards", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		ed.setSelection(["b", "c"]);
		expect(rows(root).filter((r) => r.dataset.selected === "true").map((r) => r.dataset.id)).toEqual(["c", "b"]);
		ed.setSelection(["a"]);
		expect(rows(root).filter((r) => r.dataset.selected === "true").map((r) => r.dataset.id)).toEqual(["a"]);
	});

	it("K27 opening the panel with elements selected highlights them", async () => {
		const { ed, root } = await open();
		ed.setSelection(["b"]);
		await openPanel(root);
		expect(rowOf(root, "b").dataset.selected).toBe("true");
	});

	it("K27 another page lists its own elements", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		ed.openPage("p2");
		await tick();
		expect(rowIds(root)).toEqual(["q1"]);
	});

	it("K27 an element that is inserted becomes the top row and a deleted one is gone", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		click(role(root, "add-text"));
		await tick();
		expect(rows(root)).toHaveLength(11);
		expect(rowIds(root)[0]).toBe(ed.elements().at(-1)?.id);
		ed.setSelection(["a"]);
		ed.root.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
		ed.handleKey(new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true }));
		await tick();
		expect(rowIds(root)).not.toContain("a");
	});

	it("K27 a row node is kept while only its marks change", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		const before = rowOf(root, "b");
		ed.setSelection(["b"]);
		expect(rowOf(root, "b")).toBe(before);
	});

	it("K27 while the master is edited the panel lists the master's elements", async () => {
		const { root } = await open("zh", { master: { on: true, elements: [{ id: "m1", type: "shape", shape: "rect", x: 0, y: 0, w: 10, h: 10 }, { id: "m2", type: "shape", shape: "rect", x: 0, y: 0, w: 10, h: 10 }] } });
		await openPanel(root);
		expect(rowIds(root)).toEqual(TOP_FIRST);
		click(role(root, "master-item"));
		await tick();
		expect(rowIds(root)).toEqual(["m2", "m1"]);
		click(role(root, "master-item"));
		await tick();
		expect(rowIds(root)).toEqual(TOP_FIRST);
	});
});

describe("K27 picking a row", () => {
	it("K27 a row selects its element, without starting to edit its text", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		click(rowOf(root, "t"));
		expect(ed.selIds).toEqual(["t"]);
		click(rowOf(root, "a"));
		expect(ed.selIds).toEqual(["a"]);
		expect(ed.editing).toBeNull();
	});

	it("K27 a row of a group selects the whole group", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		click(rowOf(root, "g1"));
		expect(ed.selIds.slice().sort()).toEqual(["g1", "g2"]);
		click(rowOf(root, "a"));
		click(rowOf(root, "g2"));
		expect(ed.selIds.slice().sort()).toEqual(["g1", "g2"]);
	});

	it("K27 a locked row can be selected, a hidden row cannot (nothing to see on the slide)", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		click(rowOf(root, "k"));
		expect(ed.selIds).toEqual(["k"]);
		click(rowOf(root, "h"));
		expect(ed.selIds).toEqual(["k"]);
	});

	it("K27 picking a row does not change the deck or leave an undo step", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		click(rowOf(root, "b"));
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K27 picking a row ends text editing and keeps the text", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		await dbl(root, "a");
		expect(ed.editing).toBe("a");
		click(rowOf(root, "b"));
		await tick();
		expect(ed.editing).toBeNull();
		expect(ed.selIds).toEqual(["b"]);
	});
});

describe("K27 the eye", () => {
	it("K27 hides the element: the flag is true, it is not drawn, the row shows it, one undo step", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		click(sub(rowOf(root, "v"), "layer-eye"));
		await tick();
		const v = ed.elements().find((e) => e.id === "v");
		expect(v?.hidden).toBe(true);
		expect(shown(root)).not.toContain("v");
		expect(rowOf(root, "v").dataset.hidden).toBe("true");
		ed.undo();
		await tick();
		expect(ed.elements().find((e) => e.id === "v")?.hidden).toBeUndefined();
		expect(shown(root)).toContain("v");
		expect(rowOf(root, "v").dataset.hidden).not.toBe("true");
	});

	it("K27 the eye of a hidden element shows it and removes the flag", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		click(sub(rowOf(root, "h"), "layer-eye"));
		await tick();
		const h = ed.elements().find((e) => e.id === "h") as unknown as Record<string, unknown>;
		expect("hidden" in h).toBe(false);
		expect(shown(root)).toContain("h");
	});

	it("K27 hiding a selected element keeps it selected, and pressing an eye selects nothing", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		ed.setSelection(["b"]);
		click(sub(rowOf(root, "b"), "layer-eye"));
		await tick();
		expect(ed.selIds).toEqual(["b"]);
		click(sub(rowOf(root, "c"), "layer-eye"));
		await tick();
		expect(ed.selIds).toEqual(["b"]);
	});

	it("K27 hiding while a text is being edited ends the editing first and keeps the text", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		await dbl(root, "a");
		click(sub(rowOf(root, "b"), "layer-eye"));
		await tick();
		expect(ed.editing).toBeNull();
		expect(ed.elements().find((e) => e.id === "b")?.hidden).toBe(true);
	});

	it("K27 hiding a locked element, and the eye does not touch the lock", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		click(sub(rowOf(root, "k"), "layer-eye"));
		await tick();
		const k = ed.elements().find((e) => e.id === "k");
		expect(k?.hidden).toBe(true);
		expect(k?.locked).toBe(true);
	});
});

describe("K27 the lock", () => {
	it("K27 locks and unlocks, one undo step each, and the row shows it", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		click(sub(rowOf(root, "b"), "layer-lock"));
		await tick();
		expect(ed.elements().find((e) => e.id === "b")?.locked).toBe(true);
		expect(rowOf(root, "b").dataset.locked).toBe("true");
		click(sub(rowOf(root, "b"), "layer-lock"));
		await tick();
		expect(ed.elements().find((e) => e.id === "b")?.locked).toBeUndefined();
		ed.undo();
		await tick();
		expect(ed.elements().find((e) => e.id === "b")?.locked).toBe(true);
	});

	it("K27 locking the selected element takes it out of the selection, the other selected stays", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		ed.setSelection(["b", "c"]);
		click(sub(rowOf(root, "b"), "layer-lock"));
		await tick();
		expect(ed.selIds).toEqual(["c"]);
	});

	it("K27 locking one member of a selected group takes the whole group out of the selection", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		click(rowOf(root, "g1"));
		click(sub(rowOf(root, "g1"), "layer-lock"));
		await tick();
		expect(ed.selIds).toEqual([]);
	});

	it("K27 a locked element cannot be picked on the slide", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		click(sub(rowOf(root, "b"), "layer-lock"));
		await tick();
		const box = Array.from(root.querySelectorAll<HTMLElement>(".el[data-id]")).find((n) => n.dataset.id === "b") as HTMLElement;
		for (const type of ["pointerdown", "pointerup"]) box.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: 60, clientY: 120, pointerId: 1 }));
		await tick();
		expect(ed.selIds).toEqual([]);
	});

	it("K27 pressing the lock does not select the row's element", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		click(sub(rowOf(root, "c"), "layer-lock"));
		await tick();
		expect(ed.selIds).toEqual([]);
	});
});

describe("K27 reordering by dragging a row", () => {
	it("K27 the upper half of a row puts the element over that one, as one undo step", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		await dragRow(root, 9, 105);
		expect(order(ed)).toEqual(["b", "c", "d", "g1", "g2", "h", "k", "t", "v", "a"]);
		expect(rowIds(root)?.[0]).toBe("a");
		ed.undo();
		await tick();
		expect(order(ed)).toEqual(["a", "b", "c", "d", "g1", "g2", "h", "k", "t", "v"]);
		expect(rowIds(root)).toEqual(TOP_FIRST);
	});

	it("K27 the lower half of a row puts the element under that one", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		await dragRow(root, 0, 100 + 9 * 30 + 25);
		expect(order(ed)).toEqual(["v", "a", "b", "c", "d", "g1", "g2", "h", "k", "t"]);
	});

	it("K27 hidden, locked and group rows drag like the others, and a group member moves alone", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		await dragRow(root, 3, 100 + 9 * 30 + 25);
		expect(order(ed)).toEqual(["h", "a", "b", "c", "d", "g1", "g2", "k", "t", "v"]);
		await dragRow(root, 4, 105);
		expect(order(ed).at(-1)).toBe("g1");
		expect(ed.elements().find((e) => e.id === "g1")?.groupId).toBe("G");
	});

	it("K27 dropping a row on itself changes nothing and leaves no undo step", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		await dragRow(root, 3, 100 + 3 * 30 + 10);
		expect(order(ed)).toEqual(["a", "b", "c", "d", "g1", "g2", "h", "k", "t", "v"]);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K27 letting go outside the rows changes nothing", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		await dragRow(root, 3, 5);
		expect(order(ed)).toEqual(["a", "b", "c", "d", "g1", "g2", "h", "k", "t", "v"]);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K27 the selection is kept and the slide draws the new order", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		ed.setSelection(["c"]);
		await dragRow(root, 9, 105);
		expect(ed.selIds).toEqual(["c"]);
		expect(shown(root).at(-1)).toBe("a");
	});

	it("K27 a line shows where the row would land while dragging, and the click after a drag selects nothing", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		const list = role(root, "layers-list") as HTMLElement;
		const { ev, layout } = await import("./layers-helpers");
		layout(root);
		(rows(root)[5] as HTMLElement).dispatchEvent(ev("pointerdown", 265));
		list.dispatchEvent(ev("pointermove", 200));
		list.dispatchEvent(ev("pointermove", 105));
		expect(root.querySelector(".dje-layer-over-top")).not.toBeNull();
		list.dispatchEvent(ev("pointerup", 105));
		click(rows(root)[0] as HTMLElement);
		await tick();
		expect(root.querySelector(".dje-layer-over-top")).toBeNull();
		expect(ed.selIds).toEqual([]);
	});

	it("K27 a press that does not move is a click, which selects", async () => {
		const { ed, root } = await open();
		await openPanel(root);
		const { ev, layout } = await import("./layers-helpers");
		layout(root);
		const list = role(root, "layers-list") as HTMLElement;
		(rows(root)[9] as HTMLElement).dispatchEvent(ev("pointerdown", 385));
		list.dispatchEvent(ev("pointerup", 385));
		click(rows(root)[9] as HTMLElement);
		expect(ed.selIds).toEqual(["a"]);
		expect(order(ed)).toEqual(["a", "b", "c", "d", "g1", "g2", "h", "k", "t", "v"]);
	});
});

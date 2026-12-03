// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cellSel, cleanUp, field, open, role, selectTable, sweep, tab, table, tick } from "./table-cell-helpers";
import { click } from "./format-helpers";

cleanUp();

describe("K20 the cell tab", () => {
	it("K20 a table has a layout, a table and a cell tab, in that order", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		expect(Array.from(root.querySelectorAll<HTMLElement>('[data-role="prop-tab"]')).map((n) => n.dataset.tab)).toEqual(["layout", "structure", "cells"]);
	});

	it("K20 the panel says whether it works on the whole table or on how many highlighted cells", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await tab(root, "cells");
		const note = () => root.querySelector('[data-role="cell-scope"]')?.textContent ?? "";
		expect(note()).toContain("整張表");
		await sweep(root, ed, "ta", [0, 0], [1, 2]);
		expect(note()).toContain("6");
	});

	it("K20 bold, italic, a font size, a line spacing and alignments apply only to the highlighted cells", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await tab(root, "cells");
		await sweep(root, ed, "ta", [1, 1], [2, 2]);
		click(role(root, "text-bold"));
		click(role(root, "text-italic"));
		click(role(root, "text-align", ["data-align", "center"]));
		click(role(root, "text-valign", ["data-valign", "bottom"]));
		const size = role<HTMLInputElement>(root, "font-size") as HTMLInputElement;
		size.value = "20";
		size.dispatchEvent(new Event("change", { bubbles: true }));
		const sp = role<HTMLInputElement>(root, "line-spacing") as HTMLInputElement;
		sp.value = "1.5";
		sp.dispatchEvent(new Event("change", { bubbles: true }));
		await tick();
		const hot = (key: string, on: unknown, off: unknown): unknown[][] => [0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => (r >= 1 && r <= 2 && c >= 1 && c <= 2 ? on : off)));
		expect(field(ed, "ta", "bold")).toEqual(hot("bold", true, false));
		expect(field(ed, "ta", "italic")).toEqual(hot("italic", true, false));
		expect(field(ed, "ta", "align")).toEqual(hot("align", "center", "left"));
		expect(field(ed, "ta", "valign")).toEqual(hot("valign", "bottom", "middle"));
		expect(field(ed, "ta", "sizePt")).toEqual(hot("sizePt", 20, 12));
		expect(field(ed, "ta", "lineSpacing")).toEqual(hot("lineSpacing", 1.5, undefined));
		expect(cellSel(ed)).toEqual({ r0: 1, c0: 1, r1: 2, c1: 2 });
	});

	it("K20 bold and italic switch to the opposite of what the first highlighted cell has", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await tab(root, "cells");
		await sweep(root, ed, "ta", [0, 0], [0, 1]);
		click(role(root, "text-bold"));
		await tick();
		expect(field(ed, "ta", "bold")[0]).toEqual([true, true, false, false]);
		click(role(root, "text-bold"));
		await tick();
		expect(field(ed, "ta", "bold")[0]).toEqual([false, false, false, false]);
	});

	it("K20 text colour and fill colour take a colour from the palette, and the none button clears only the highlighted fill", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await tab(root, "cells");
		await sweep(root, ed, "ta", [0, 0], [3, 3]);
		click(role(root, "fill-color"));
		click(role(root, "palette-swatch", ["data-color", "E9C46A"]));
		await tick();
		await sweep(root, ed, "ta", [1, 1], [2, 2]);
		click(role(root, "text-color"));
		click(role(root, "palette-swatch", ["data-color", "E63946"]));
		await tick();
		click(role(root, "fill-none"));
		await tick();
		expect(field(ed, "ta", "fill")[0]).toEqual(["E9C46A", "E9C46A", "E9C46A", "E9C46A"]);
		expect(field(ed, "ta", "fill")[1]).toEqual(["E9C46A", null, null, "E9C46A"]);
		expect(field(ed, "ta", "color")[1]).toEqual(["1A1A1A", "E63946", "E63946", "1A1A1A"]);
	});

	it("K20 with no highlight a style applies to the whole table", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await tab(root, "cells");
		click(role(root, "text-bold"));
		await tick();
		expect(field(ed, "ta", "bold").flat().every((v) => v === true)).toBe(true);
	});

	it("K20 a style skips the cells a merged cell covers and styles a merged cell once", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "tm");
		await tab(root, "cells");
		await sweep(root, ed, "tm", [0, 0], [2, 4]);
		click(role(root, "text-bold"));
		await tick();
		const bold = field(ed, "tm", "bold");
		const covered = field(ed, "tm", "covered");
		for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) expect(bold[r]?.[c]).toBe(r <= 2 && !covered[r]?.[c]);
	});

	it("K20 the panel shows the style of the first highlighted cell, and a second highlight leaves the first cells as they were", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await tab(root, "cells");
		await sweep(root, ed, "ta", [0, 0], [0, 1]);
		click(role(root, "text-bold"));
		await tick();
		await sweep(root, ed, "ta", [3, 2], [3, 3]);
		expect(role(root, "text-bold")?.getAttribute("aria-pressed")).toBe("false");
		click(role(root, "text-italic"));
		await tick();
		expect(field(ed, "ta", "bold")[0]).toEqual([true, true, false, false]);
		expect(field(ed, "ta", "italic")[3]).toEqual([false, false, true, true]);
		await sweep(root, ed, "ta", [0, 0], [0, 0]);
		expect(role(root, "text-bold")?.getAttribute("aria-pressed")).toBe("true");
	});

	it("K20 a style change is one undo step", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await tab(root, "cells");
		await sweep(root, ed, "ta", [0, 0], [1, 1]);
		click(role(root, "text-bold"));
		await tick();
		ed.undo();
		await tick();
		expect(field(ed, "ta", "bold").flat().some(Boolean)).toBe(false);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K20 a font size that is not a number above 0 puts the old value back", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await tab(root, "cells");
		const size = role<HTMLInputElement>(root, "font-size") as HTMLInputElement;
		size.value = "abc";
		size.dispatchEvent(new Event("change", { bubbles: true }));
		await tick();
		expect(field(ed, "ta", "sizePt").flat().every((v) => v === 12)).toBe(true);
		expect((role(root, "font-size") as HTMLInputElement).value).toBe("12");
		expect(ed.history.canUndo()).toBe(false);
	});
});

const RED = { pt: 2.5, color: "E63946", dash: true };
const side = (ed: Parameters<typeof field>[0], r: number, c: number, s: string): unknown => (table(ed, "ta").cells[r]?.[c]?.border as Record<string, unknown> | undefined)?.[s];
const mode = (root: Element, m: string) => click(role(root, "table-border", ["data-mode", m]));

describe("K20 borders", () => {
	it("K20 all borders on a highlight write its cells and the facing sides of the neighbours, with the pen's width, colour and dash", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await tab(root, "cells");
		const ownBorder = table(ed, "ta").border;
		await sweep(root, ed, "ta", [1, 1], [2, 2]);
		const w = role<HTMLInputElement>(root, "table-pen-width") as HTMLInputElement;
		w.value = "2.5";
		w.dispatchEvent(new Event("change", { bubbles: true }));
		click(role(root, "table-pen-color"));
		click(role(root, "palette-swatch", ["data-color", "E63946"]));
		const d = role<HTMLInputElement>(root, "table-pen-dash") as HTMLInputElement;
		d.checked = true;
		d.dispatchEvent(new Event("change", { bubbles: true }));
		await tick();
		expect(ed.history.canUndo()).toBe(false);
		mode(root, "all");
		await tick();
		expect(side(ed, 1, 1, "t")).toEqual({ pt: 2.5, color: "E63946", dash: true });
		expect(side(ed, 2, 2, "r")).toEqual({ pt: 2.5, color: "E63946", dash: true });
		expect(side(ed, 0, 1, "b")).toEqual(RED);
		expect(side(ed, 1, 3, "l")).toEqual(RED);
		expect(side(ed, 0, 0, "b")).toBeUndefined();
		expect(table(ed, "ta").border).toEqual(ownBorder);
		expect(cellSel(ed)).toEqual({ r0: 1, c0: 1, r1: 2, c1: 2 });
	});

	it("K20 changing the pen alone changes no cell and leaves no undo step", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await tab(root, "cells");
		const before = JSON.stringify(ed.deck);
		const w = role<HTMLInputElement>(root, "table-pen-width") as HTMLInputElement;
		w.value = "3";
		w.dispatchEvent(new Event("change", { bubbles: true }));
		click(role(root, "table-pen-color"));
		click(role(root, "palette-swatch", ["data-color", "2D6A4F"]));
		await tick();
		expect(JSON.stringify(ed.deck)).toBe(before);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K20 a pen width below 0.25 is brought up to it, and a width that is not a number is the default", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await tab(root, "cells");
		const w = role<HTMLInputElement>(root, "table-pen-width") as HTMLInputElement;
		w.value = "0.01";
		w.dispatchEvent(new Event("change", { bubbles: true }));
		mode(root, "outer");
		await tick();
		expect(side(ed, 0, 0, "t")).toEqual({ pt: 0.25, color: "999999" });
		w.value = "x";
		w.dispatchEvent(new Event("change", { bubbles: true }));
		mode(root, "all");
		await tick();
		expect(side(ed, 0, 0, "t")).toEqual({ pt: 0.75, color: "999999" });
	});

	it("K20 with no highlight all borders also set the table's own border and none clears every border and it", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await tab(root, "cells");
		mode(root, "all");
		await tick();
		expect(table(ed, "ta").border).toEqual({ pt: 0.75, color: "999999" });
		expect(side(ed, 3, 3, "b")).toEqual({ pt: 0.75, color: "999999" });
		mode(root, "none");
		await tick();
		expect(table(ed, "ta").border).toBeNull();
		expect(side(ed, 3, 3, "b")).toBeNull();
	});

	it("K20 outer, inner, top, bottom, left and right each draw their part of the range", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await tab(root, "cells");
		await sweep(root, ed, "ta", [1, 1], [2, 2]);
		mode(root, "inner");
		await tick();
		expect(side(ed, 1, 1, "t")).toBeUndefined();
		expect(side(ed, 1, 1, "r")).toEqual({ pt: 0.75, color: "999999" });
		mode(root, "top");
		await tick();
		expect(side(ed, 1, 2, "t")).toEqual({ pt: 0.75, color: "999999" });
		expect(side(ed, 0, 2, "b")).toEqual({ pt: 0.75, color: "999999" });
		mode(root, "right");
		await tick();
		expect(side(ed, 2, 2, "r")).toEqual({ pt: 0.75, color: "999999" });
		expect(side(ed, 2, 3, "l")).toEqual({ pt: 0.75, color: "999999" });
	});

	it("K20 a border is one undo step", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await tab(root, "cells");
		await sweep(root, ed, "ta", [1, 1], [2, 2]);
		mode(root, "all");
		await tick();
		ed.undo();
		await tick();
		expect(table(ed, "ta").cells.every((row) => row.every((c) => c.border === undefined))).toBe(true);
		expect(ed.history.canUndo()).toBe(false);
	});

	it("K20 the pen is kept for the next table, as a setting of the panel", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await tab(root, "cells");
		const w = role<HTMLInputElement>(root, "table-pen-width") as HTMLInputElement;
		w.value = "4";
		w.dispatchEvent(new Event("change", { bubbles: true }));
		await selectTable(root, ed, "tm");
		expect((role(root, "table-pen-width") as HTMLInputElement).value).toBe("4");
	});
});

describe("K20 English", () => {
	it("K20 the cell tab and the cell controls have English names", async () => {
		const root = document.createElement("div");
		document.body.appendChild(root);
		const { mount } = await import("../../src/editor/index");
		const { deck } = await import("./table-cell-helpers");
		const ed = await mount(root, { deck: structuredClone(deck), lang: "en", idPrefix: "t", zoom: 1 });
		ed.setSelection(["ta"]);
		await tick();
		const names = Array.from(root.querySelectorAll('[data-role="prop-tab"]')).map((n) => n.textContent);
		expect(names).toEqual(["Layout", "Table", "Cells"]);
		await tab(root, "cells");
		expect(role(root, "table-border", ["data-mode", "outer"])?.textContent).toBe("Outside");
		ed.destroy();
	});
});

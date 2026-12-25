// @vitest-environment happy-dom
/* K69: with the setting on, merging cells asks first when text would be hidden. K68: the four buttons that add
 * beside the selected cells are laid out around a square that stands for them. */
import { describe, expect, it } from "vitest";
import { mount } from "../../src/editor/index";
import { cellSel, cleanUp, deck, field, open, press, role, selectTable, sweep, tab, tick } from "./table-cell-helpers";

cleanUp();

/** An editor with the setting and an answer to the question; the first two cells of `ta` are selected. */
async function withQuestion(confirmMerge: unknown, answer: boolean, lang = "zh") {
	const root = document.createElement("div");
	document.body.appendChild(root);
	const asked: string[] = [];
	const ed = await mount(root, { deck: structuredClone(deck), lang, idPrefix: "q", zoom: 1, settings: { confirmMerge }, services: { confirm: (m) => { asked.push(m); return Promise.resolve(answer); } } });
	ed.setSelection(["ta"]);
	ed.cellSel = { id: "ta", r0: 0, c0: 0, r1: 1, c1: 1 };
	ed.setSelection(["ta"]);
	const go = async (r: string) => {
		const b = role<HTMLElement>(root, r) as HTMLElement;
		b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 1 }));
		b.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
		await tick();
		await tick();
	};
	return { ed, root, asked, go, merged: () => (field(ed, "ta", "colspan"))[0]?.[0] === 2 };
}

describe("K69 asking before a merge", () => {
	it("K69 off, as it is to start with, nothing is asked", async () => {
		for (const off of [undefined, false]) {
			const t = await withQuestion(off, false);
			await t.go("cell-merge");
			expect(t.asked).toEqual([]);
			expect(t.merged()).toBe(true);
			t.ed.destroy();
		}
	});

	it("K69 on, it says how many cells' text would be hidden; no leaves the table and the history as they were", async () => {
		const t = await withQuestion(true, false);
		const before = JSON.stringify(t.ed.debugState().deck);
		await t.go("cell-merge");
		expect(t.asked).toHaveLength(1);
		expect(t.asked[0]).toContain("另外 3 格的字會藏起來");
		expect(JSON.stringify(t.ed.debugState().deck)).toBe(before);
		expect(t.ed.history.canUndo()).toBe(false);
		t.ed.destroy();
	});

	it("K69 yes merges as one undo step, and unmerging does not ask and brings the text back", async () => {
		const t = await withQuestion(true, true, "en");
		await t.go("cell-merge");
		expect(t.asked[0]).toContain("The text of 3 other cell(s)");
		expect(t.merged()).toBe(true);
		await t.go("cell-unmerge");
		expect(t.asked).toHaveLength(1);
		expect(field(t.ed, "ta", "text")[1]?.[1]).toBe("11");
		t.ed.destroy();
	});

	it("K69 with no text in the other cells there is nothing to ask", async () => {
		const t = await withQuestion(true, false);
		const cells = (t.ed.elements().find((e) => e.id === "ta") as unknown as { cells: { text: string; runs?: unknown }[][] }).cells;
		for (const [r, c] of [[0, 1], [1, 0], [1, 1]] as const) {
			const cell = cells[r]?.[c];
			if (cell) {
				cell.text = "";
				delete cell.runs;
			}
		}
		await t.go("cell-merge");
		expect(t.asked).toEqual([]);
		expect(t.merged()).toBe(true);
		t.ed.destroy();
	});
});

describe("K68 the buttons around the selected cells", () => {
	it("K68 they sit above, left, right and below a square that stands for the cells, and Tab goes through them in that order", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await tab(root, "structure");
		expect(role(root, "table-beside")).toBeNull();
		await sweep(root, ed, "ta", [1, 1], [2, 2]);
		const box = role(root, "table-beside") as HTMLElement;
		expect(Array.from(box.children).map((c) => (c as HTMLElement).dataset.role)).toEqual(["table-row-above", "table-col-left", "table-beside-cell", "table-col-right", "table-row-below"]);
		expect(role(root, "table-beside-cell")?.title).toBe("選取的格");
		await press(root, "table-row-below");
		expect(cellSel(ed)).toEqual({ r0: 1, c0: 1, r1: 2, c1: 2 });
		expect(role(root, "table-beside")).toBeTruthy();
	});
});

// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cellPoint, cellSel, cleanUp, down, field, hit, open, pressOverlay, role, selectTable, slideOf, sweep, table, tick } from "./table-cell-helpers";

cleanUp();

const BOX = '[data-role="selection-box"]';
const frame = (root: Element): HTMLElement | null => root.querySelector<HTMLElement>(`${BOX} [data-role="cell-selection"]`);
const buttons = (root: Element): string[] => ["cell-merge", "cell-unmerge"].filter((r) => root.querySelector(`${BOX} [data-role="${r}"]`));
const ptr = (type: string, [x, y]: [number, number]) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1 });

describe("K20 highlighting cells by dragging", () => {
	it("K20 the first press on a table only selects it, with no highlight and no frame", async () => {
		const { ed, root } = await open();
		await hit(root, ed, "ta", 1, 1);
		expect(ed.selIds).toEqual(["ta"]);
		expect(cellSel(ed)).toBeNull();
		expect(frame(root)).toBeNull();
	});

	it("K20 in a selected table a drag from one cell to another highlights the rectangle between them, drawn as a frame", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await sweep(root, ed, "ta", [0, 1], [2, 2]);
		expect(cellSel(ed)).toEqual({ r0: 0, c0: 1, r1: 2, c1: 2 });
		const f = frame(root);
		expect([f?.style.left, f?.style.top, f?.style.width, f?.style.height]).toEqual(["100px", "0px", "200px", "120px"]);
	});

	it("K20 dragging backwards highlights the same rectangle", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await sweep(root, ed, "ta", [2, 2], [0, 1]);
		expect(cellSel(ed)).toEqual({ r0: 0, c0: 1, r1: 2, c1: 2 });
	});

	it("K20 a press on a cell of the selected table highlights just that cell, and a single cell has no button", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await hit(root, ed, "ta", 2, 1);
		expect(cellSel(ed)).toEqual({ r0: 2, c0: 1, r1: 2, c1: 1 });
		expect(buttons(root)).toEqual([]);
	});

	it("K20 a new drag replaces the highlight", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await sweep(root, ed, "ta", [0, 0], [1, 1]);
		await sweep(root, ed, "ta", [2, 2], [3, 3]);
		expect(cellSel(ed)).toEqual({ r0: 2, c0: 2, r1: 3, c1: 3 });
	});

	it("K20 the highlight follows the pointer while it moves, before the button is let go", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		down(root, ed, "ta", cellPoint(ed, "ta", 0, 0));
		slideOf(root).dispatchEvent(ptr("pointermove", cellPoint(ed, "ta", 1, 1)));
		expect(cellSel(ed)).toEqual({ r0: 0, c0: 0, r1: 1, c1: 1 });
		slideOf(root).dispatchEvent(ptr("pointermove", cellPoint(ed, "ta", 2, 3)));
		expect(cellSel(ed)).toEqual({ r0: 0, c0: 0, r1: 2, c1: 3 });
		slideOf(root).dispatchEvent(ptr("pointerup", cellPoint(ed, "ta", 2, 3)));
	});

	it("K20 a press in the border band of the selected table moves it instead and keeps no highlight", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		const [x, y] = cellPoint(ed, "ta", 0, 1, [0.5, 0.05]);
		down(root, ed, "ta", [x, y]);
		slideOf(root).dispatchEvent(ptr("pointermove", [x + 50, y + 30]));
		slideOf(root).dispatchEvent(ptr("pointerup", [x + 50, y + 30]));
		await tick();
		expect([table(ed, "ta").x, table(ed, "ta").y]).toEqual([150, 70]);
		expect(cellSel(ed)).toBeNull();
	});

	it("K20 a drag in a table that is not selected moves it, without a highlight", async () => {
		const { ed, root } = await open();
		const from = cellPoint(ed, "ta", 1, 1);
		down(root, ed, "ta", from);
		slideOf(root).dispatchEvent(ptr("pointermove", [from[0] + 60, from[1] + 40]));
		slideOf(root).dispatchEvent(ptr("pointerup", [from[0] + 60, from[1] + 40]));
		await tick();
		expect([table(ed, "ta").x, table(ed, "ta").y]).toEqual([160, 80]);
		expect(cellSel(ed)).toBeNull();
	});

	it("K20 a press with Shift, Cmd or Ctrl held toggles the selection and highlights nothing", async () => {
		for (const mod of ["shiftKey", "metaKey", "ctrlKey"]) {
			const { ed, root } = await open();
			await selectTable(root, ed, "ta");
			const p = cellPoint(ed, "ta", 1, 1);
			const target = (ed.doc as unknown as { elementsFromPoint: (x: number, y: number) => Element[] }).elementsFromPoint(p[0], p[1])[0] as Element;
			target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: p[0], clientY: p[1], pointerId: 1, [mod]: true }));
			expect(cellSel(ed)).toBeNull();
			expect(ed.selIds).toEqual([]);
		}
	});

	it("K20 the highlight goes when another element is selected, on a click on blank space, and on Escape, and it is not kept for later", async () => {
		const { ed, root } = await open();
		for (const clear of [() => root.querySelector('.el[data-id="t1"]')?.dispatchEvent(ptr("pointerdown", [710, 90])), () => slideOf(root).dispatchEvent(ptr("pointerdown", [1100, 650])), () => ed.handleKey(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }))]) {
			await selectTable(root, ed, "ta");
			await sweep(root, ed, "ta", [0, 0], [1, 1]);
			expect(cellSel(ed)).not.toBeNull();
			clear();
			await tick();
			expect(cellSel(ed)).toBeNull();
			expect(frame(root)).toBeNull();
		}
		await selectTable(root, ed, "ta");
		expect(cellSel(ed)).toBeNull();
	});

	it("K20 the highlight stays on the same cells after a column handle is dragged", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await sweep(root, ed, "ta", [0, 1], [1, 2]);
		const grip = role(root, "table-col-handle", ["data-index", "0"]) as HTMLElement;
		grip.dispatchEvent(ptr("pointerdown", [0, 0]));
		slideOf(root).dispatchEvent(ptr("pointermove", [30, 0]));
		slideOf(root).dispatchEvent(ptr("pointerup", [30, 0]));
		await tick();
		await tick();
		expect(cellSel(ed)).toEqual({ r0: 0, c0: 1, r1: 1, c1: 2 });
		expect(frame(root)?.style.left).toBe("130px");
	});

	it("K20 a table that is not the only thing selected is not highlighted by a press", async () => {
		const { ed, root } = await open();
		ed.setSelection(["ta", "t1"]);
		const p = cellPoint(ed, "ta", 1, 1);
		down(root, ed, "ta", p);
		slideOf(root).dispatchEvent(ptr("pointerup", p));
		expect(cellSel(ed)).toBeNull();
	});
});

describe("K20 highlight limits", () => {
	it("K20 a locked table is not highlighted by a press", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		(ed.elements().find((e) => e.id === "ta") as { locked?: boolean }).locked = true;
		const p = cellPoint(ed, "ta", 1, 1);
		down(root, ed, "ta", p);
		slideOf(root).dispatchEvent(ptr("pointerup", p));
		expect(cellSel(ed)).toBeNull();
	});

	it("K20 a highlight that no longer fits the table after a column is deleted is dropped, not drawn", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await sweep(root, ed, "ta", [0, 3], [1, 3]);
		const area = role(root, "table-col-delete", ["data-index", "0"]) as HTMLElement;
		area.dispatchEvent(ptr("pointerdown", [0, 0]));
		area.dispatchEvent(ptr("pointerup", [0, 0]));
		area.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
		await tick();
		expect(table(ed, "ta").cells[0]).toHaveLength(3);
		expect(cellSel(ed)).toBeNull();
		expect(frame(root)).toBeNull();
	});

	it("K20 while dragging, a pointer that is over no cell (off the table) leaves the highlight as it was", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		down(root, ed, "ta", cellPoint(ed, "ta", 2, 2));
		slideOf(root).dispatchEvent(ptr("pointermove", cellPoint(ed, "ta", 3, 3)));
		slideOf(root).dispatchEvent(ptr("pointermove", [5, 5]));
		expect(cellSel(ed)).toEqual({ r0: 2, c0: 2, r1: 3, c1: 3 });
		slideOf(root).dispatchEvent(ptr("pointerup", [5, 5]));
	});
});

describe("K20 merged cells and the highlight", () => {
	it("K20 a drag that touches half a merged cell grows to the whole cell, also over a chain of them", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "tm");
		await sweep(root, ed, "tm", [1, 0], [1, 1]);
		expect(cellSel(ed)).toEqual({ r0: 1, c0: 0, r1: 2, c1: 2 });
		await sweep(root, ed, "tm", [0, 2], [0, 3]);
		/* (0,2) to M3 (column 3, rows 0-1) reaches row 1, which holds M2; with M2 it reaches M1 and M4. */
		expect(cellSel(ed)).toEqual({ r0: 0, c0: 0, r1: 2, c1: 4 });
	});

	it("K20 a press anywhere in a merged cell highlights the whole block, and a covered part counts as the block", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "tm");
		await hit(root, ed, "tm", 1, 1, [0.9, 0.9]);
		expect(cellSel(ed)).toEqual({ r0: 1, c0: 1, r1: 2, c1: 2 });
		await sweep(root, ed, "tm", [3, 4], [2, 4]);
		expect(cellSel(ed)).toEqual({ r0: 2, c0: 3, r1: 3, c1: 4 });
	});

	it("K20 a range that does not touch a merged cell is not grown", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "tm");
		await sweep(root, ed, "tm", [3, 0], [3, 2]);
		expect(cellSel(ed)).toEqual({ r0: 3, c0: 0, r1: 3, c1: 2 });
	});
});

describe("K20 merge and unmerge", () => {
	it("K20 two cells or more show the merge button next to the frame, above it when there is room", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await sweep(root, ed, "ta", [2, 0], [3, 1]);
		expect(buttons(root)).toEqual(["cell-merge"]);
		const b = root.querySelector<HTMLElement>('[data-role="cell-merge"]');
		expect([b?.style.left, b?.style.top]).toEqual(["0px", "58px"]);
		await sweep(root, ed, "ta", [0, 0], [1, 1]);
		expect(root.querySelector<HTMLElement>('[data-role="cell-merge"]')?.style.top).toBe("3px");
	});

	it("K20 the merge button merges the range into its first cell and the button turns into unmerge", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await sweep(root, ed, "ta", [2, 0], [3, 1]);
		await pressOverlay(root, "cell-merge");
		expect(field(ed, "ta", "colspan")[2]).toEqual([2, 1, 1, 1]);
		expect(field(ed, "ta", "rowspan")[2]).toEqual([2, 1, 1, 1]);
		expect(field(ed, "ta", "covered").slice(2)).toEqual([[false, true, false, false], [true, true, false, false]]);
		expect(field(ed, "ta", "text")[3]).toEqual(["30", "31", "32", "33"]);
		expect(cellSel(ed)).toEqual({ r0: 2, c0: 0, r1: 3, c1: 1 });
		expect(buttons(root)).toEqual(["cell-unmerge"]);
	});

	it("K20 unmerge gives the cells back and leaves just the anchor highlighted, with no button", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "tm");
		await hit(root, ed, "tm", 1, 1);
		expect(buttons(root)).toEqual(["cell-unmerge"]);
		await pressOverlay(root, "cell-unmerge");
		expect(field(ed, "tm", "covered")[2]).toEqual([false, false, false, false, true]);
		expect(field(ed, "tm", "covered")[1]).toEqual([false, false, false, true, false]);
		expect(cellSel(ed)).toEqual({ r0: 1, c0: 1, r1: 1, c1: 1 });
		expect(buttons(root)).toEqual([]);
	});

	it("K20 merging and unmerging are one undo step each", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await sweep(root, ed, "ta", [0, 0], [1, 1]);
		await pressOverlay(root, "cell-merge");
		expect(ed.history.canUndo()).toBe(true);
		ed.undo();
		await tick();
		expect(field(ed, "ta", "covered").flat().some(Boolean)).toBe(false);
		expect(ed.history.canUndo()).toBe(false);
		await selectTable(root, ed, "tm");
		await hit(root, ed, "tm", 1, 1);
		await pressOverlay(root, "cell-unmerge");
		ed.undo();
		await tick();
		expect(field(ed, "tm", "colspan")[1]?.[1]).toBe(2);
	});

	it("K20 pressing the merge button does not start a drag or change the selection before the click", async () => {
		const { ed, root } = await open();
		await selectTable(root, ed, "ta");
		await sweep(root, ed, "ta", [0, 0], [1, 1]);
		const b = role(root, "cell-merge") as HTMLElement;
		b.dispatchEvent(ptr("pointerdown", [0, 0]));
		expect(ed.drag).toBeNull();
		expect(ed.selIds).toEqual(["ta"]);
		expect(cellSel(ed)).not.toBeNull();
		expect(ed.history.canUndo()).toBe(false);
	});
});

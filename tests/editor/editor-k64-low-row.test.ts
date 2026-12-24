// @vitest-environment happy-dom
/* K64: in a table drawn small, the first and last row and column can be highlighted by a press on their
 * middle; the band along the border that moves the table never takes more than a third of a cell. */
import { describe, expect, it } from "vitest";
import type { EditorInstance } from "../../src/editor/index";
import { cellPoint, cellSel, cleanUp, deck, down, hit, open, selectTable, slideOf, table, tick } from "./table-cell-helpers";

cleanUp();

/** The deck of the K20 tests with rows of `rowH` and columns of `colW` pixels, as a small window draws them. */
async function openSmall(rowH: number, colW: number): Promise<{ ed: EditorInstance; root: HTMLDivElement }> {
	const d = structuredClone(deck);
	const ta = d.pages[0]?.elements[0] as { rowH: number[]; colW: number[] };
	ta.rowH = ta.rowH.map(() => rowH);
	ta.colW = ta.colW.map(() => colW);
	const opened = await open(d);
	const proto = opened.ed.win.HTMLTableCellElement.prototype as unknown as { getBoundingClientRect: () => DOMRect };
	proto.getBoundingClientRect = () => ({ width: colW, height: rowH }) as DOMRect;
	return opened;
}

const ptr = (type: string, x: number, y: number) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1 });

describe("K64 cells of a table drawn small", () => {
	it.each([[0, 1], [3, 1], [1, 0], [1, 3], [0, 0], [3, 3]])("K64 a press on the middle of cell %i,%i highlights it where a row is 18 px high", async (r, c) => {
		const { ed, root } = await openSmall(18, 30);
		await selectTable(root, ed, "ta");
		await hit(root, ed, "ta", 2, 2);
		await hit(root, ed, "ta", r, c);
		expect(cellSel(ed)).toEqual({ r0: r, c0: c, r1: r, c1: c });
	});

	it("K64 the outer part of the first row still moves the table", async () => {
		const { ed, root } = await openSmall(18, 100);
		await selectTable(root, ed, "ta");
		const [x, y] = cellPoint(ed, "ta", 0, 1, [0.5, 0.2]);
		down(root, ed, "ta", [x, y]);
		slideOf(root).dispatchEvent(ptr("pointermove", x + 50, y + 30));
		slideOf(root).dispatchEvent(ptr("pointerup", x + 50, y + 30));
		await tick();
		expect([table(ed, "ta").x, table(ed, "ta").y]).toEqual([150, 70]);
	});
});

// @vitest-environment happy-dom
/* K72: a table from outside that has pictures in its cells, pasted into the cells of a table. */
import { expect, it } from "vitest";
import { cleanUp, clipEvent, el, els, open, type Rec } from "./clipboard-helpers";
import { IMG_A, sleep, table as html, td, useFakeLayout } from "./paste-table-helpers";
import { tick } from "./table-cell-helpers";

useFakeLayout();
cleanUp();

/** Pastes into `tb1` (at (100, 400), columns of 60 and rows of 24) from (r, c) on and returns the new elements. */
async function paste(markup: string, r: number, c: number) {
	const h = await open();
	h.ed.setSelection(["tb1"]);
	h.ed.cellSel = { id: "tb1", r0: r, c0: c, r1: r, c1: c };
	const n = els(h.ed).length;
	h.root.dispatchEvent(clipEvent("paste", { "text/html": markup }));
	for (let i = 0; i < 200 && els(h.ed).length === n; i++) await sleep(5);
	await tick();
	return { ...h, n, added: els(h.ed).slice(n) as (Rec & { x: number; y: number; w: number; h: number })[] };
}

it("K72 pictures in the cells land on the cells they were pasted into, in one group with the table", async () => {
	const { ed, n, added } = await paste(html([[td("A"), td(IMG_A)]]), 1, 0);
	expect(added.map((e) => e.type)).toEqual(["image"]);
	/* Column 1, row 1: from (160, 424). The picture is 48 x 32 and sat 2 px below the top of its cell. */
	expect(added[0]).toMatchObject({ x: 166, y: 426, w: 48, h: 32 });
	expect((el(ed, "tb1").cells as Rec[][])[1]?.map((x) => x.text)).toEqual(["A", ""]);
	expect(added[0]?.groupId).toBeTruthy();
	expect(el(ed, "tb1").groupId).toBe(added[0]?.groupId);
	ed.undo();
	await tick();
	expect(els(ed)).toHaveLength(n);
	expect(el(ed, "tb1").groupId).toBeUndefined();
});

it("K72 a picture wider than the column it lands on is made smaller, its shape kept", async () => {
	const { added } = await paste(html([[td(IMG_A.replace('width="48" height="32"', 'width="120" height="80"')), td("B")]]), 0, 0);
	expect(added[0]).toMatchObject({ x: 100, w: 60, h: 40 });
});

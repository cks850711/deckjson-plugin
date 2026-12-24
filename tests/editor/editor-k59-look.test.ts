// @vitest-environment happy-dom
/* K59: every way the editor has to add a row or a column gives it the look of its neighbour. */
import { describe, expect, it } from "vitest";
import type { EditorInstance } from "../../src/editor/index";
import { cellOf, cleanUp, dblCell, editRoot, key, open, tick } from "./cell-edit-helpers";
import { hit, press, selectTable, tab, table } from "./table-cell-helpers";

cleanUp();

const HEAD = { bold: true, fill: "1F3864", color: "FFFFFF", align: "center", sizePt: 16 };
const BODY = { bold: false, fill: "F2F2F2", color: "C00000", align: "right", sizePt: 14 };

/** `ta` with a header row and a styled body, selected, its table tab open. */
async function styled(rows = 4) {
	const got = await open();
	const t = table(got.ed, "ta") as unknown as { cells: object[][]; rowH: number[] };
	t.cells.splice(rows);
	t.rowH.splice(rows);
	t.cells.forEach((row, r) => row.forEach((c) => Object.assign(c, r === 0 ? HEAD : BODY)));
	await got.ed.render();
	await selectTable(got.root, got.ed, "ta");
	await tab(got.root, "structure");
	return got;
}
const row = (ed: EditorInstance, r: number, look: object): void => {
	for (let c = 0; c < 4; c++) expect(cellOf(ed, "ta", r, c)).toMatchObject({ ...look, text: "" });
};
const col = (ed: EditorInstance, c: number): void => {
	for (let r = 0; r < 4; r++) expect(cellOf(ed, "ta", r, c)).toMatchObject({ ...(r === 0 ? HEAD : BODY), text: "" });
};

describe("K59 the look of a new column or row", () => {
	it("K59 the plus buttons", async () => {
		const { ed, root } = await styled();
		await press(root, "table-add-row");
		row(ed, 4, BODY);
		await press(root, "table-add-col");
		col(ed, 4);
	});

	it("K59 the buttons beside the selected cell", async () => {
		const { ed, root } = await styled();
		await hit(root, ed, "ta", 0, 0);
		await press(root, "table-col-left");
		col(ed, 0);
		await press(root, "table-col-right");
		col(ed, 2);
		await press(root, "table-row-below");
		row(ed, 1, BODY);
		expect(cellOf(ed, "ta", 0, 1)).toMatchObject({ ...HEAD, text: "00" });
	});

	it("K59 Tab in the last cell, and under a header alone the row is plain", async () => {
		const { ed, root } = await styled();
		await dblCell(root, ed, "ta", 3, 3);
		key(editRoot(root) as HTMLElement, "Tab");
		await tick();
		row(ed, 4, BODY);
		const one = await styled(1);
		await dblCell(one.root, one.ed, "ta", 0, 3);
		key(editRoot(one.root) as HTMLElement, "Tab");
		await tick();
		row(one.ed, 1, { bold: false, fill: null, color: "1A1A1A", align: "left", sizePt: 12 });
	});
});

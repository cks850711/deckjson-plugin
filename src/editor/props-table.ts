/* The table tab of a table's panel (K19): the plus buttons that add a column or a row at the end, and,
 * while cells are selected, the ones that add one beside them (K58). Deleting and resizing are on the
 * slide, at the handles (table-grips.ts), and the note below the buttons says so. The tab after it, the
 * cell tab (K20), is props-cells.ts. */
import { isTableEl, tableAddCol, tableAddRow } from "../core/model/table-structure";
import { h } from "./dom";
import { selOf } from "./props-cells";
import { mutate } from "./props-layout";
import { sub } from "./props-tabs";
import { button, row, type Builder } from "./props-widgets";
import type { EditorInstance } from "./instance";
import { insertBeside, type Beside } from "./table-insert";
import type { Editable } from "./text-edit";

const BESIDE: ReadonlyMap<string, Beside> = new Map([["table-row-above", "above"], ["table-row-below", "below"], ["table-col-left", "left"], ["table-col-right", "right"]]);

/** The panel is built again when the selected cells change, so the buttons come and go with them. */
function besideRows(b: Builder, el: Editable): HTMLElement[] {
	const one = (role: string, label: string): HTMLElement => button(b, { role, title: label, text: b.ed.t(label) });
	if (selOf(b.ed, el)) {
		/* Laid out as they act (K68): each on its side of a cell that stands for the selected ones. */
		const cell = h(b.ed.doc, "span", { cls: "dje-beside-cell", role: "table-beside-cell", attrs: { role: "img", title: b.ed.t("選取的格"), "aria-label": b.ed.t("選取的格") } });
		return [h(b.ed.doc, "div", { cls: "dje-beside", role: "table-beside" }, [one("table-row-above", "上方加列"), one("table-col-left", "左側加欄"), cell, one("table-col-right", "右側加欄"), one("table-row-below", "下方加列")])];
	}
	return [note(b, "要加在中間：先在表格裡點一格，這裡會出現加在它上下左右的按鈕。")];
}

const note = (b: Builder, text: string): HTMLElement => h(b.ed.doc, "div", { cls: "dje-prop-row" }, [h(b.ed.doc, "span", { cls: "dje-prop-unit", text: b.ed.t(text) })]);

export function structureRows(b: Builder, el: Editable): HTMLElement[] {
	return [
		sub(b, "結構"),
		row(b, "新增", button(b, { role: "table-add-col", title: "＋欄", text: b.ed.t("＋欄") }), button(b, { role: "table-add-row", title: "＋列", text: b.ed.t("＋列") })),
		...besideRows(b, el),
		note(b, "要刪掉整欄或整列：滑到表格上緣（欄）或左緣（列）的灰色區段，變紅之後點一下。"),
	];
}

/** What a pressed button of the table tab does; false for buttons that are not its own. */
export function tablePressed(ed: EditorInstance, role: string): boolean {
	const beside = BESIDE.get(role);
	const add = role === "table-add-col" ? tableAddCol : role === "table-add-row" ? tableAddRow : null;
	if (!add && !beside) return false;
	mutate(ed, (e) => {
		if (!isTableEl(e)) return;
		const sel = selOf(ed, e);
		if (add) add(e);
		else if (beside && sel) insertBeside(ed, e, sel, beside);
	});
	return true;
}

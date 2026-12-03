/* The table tab of a table's panel (K19): the plus buttons that add a column or a row. Deleting
 * and resizing are on the slide, at the handles (table-grips.ts), and the note below the buttons
 * says so. The tab after it, the cell tab (K20), is built here as well when it comes. */
import { isTableEl, tableAddCol, tableAddRow } from "../core/model/table-structure";
import { h } from "./dom";
import { mutate } from "./props-layout";
import { sub } from "./props-tabs";
import { button, row, type Builder } from "./props-widgets";
import type { EditorInstance } from "./instance";

export function structureRows(b: Builder): HTMLElement[] {
	const note = h(b.ed.doc, "div", { cls: "dje-prop-row" }, [
		h(b.ed.doc, "span", { cls: "dje-prop-unit", text: b.ed.t("要刪掉整欄或整列：滑到表格上緣（欄）或左緣（列）的灰色區段，變紅之後點一下。") }),
	]);
	return [sub(b, "結構"), row(b, "新增", button(b, { role: "table-add-col", title: "＋欄", text: b.ed.t("＋欄") }), button(b, { role: "table-add-row", title: "＋列", text: b.ed.t("＋列") })), note];
}

/** What a pressed button of the table tab does; false for buttons that are not its own. */
export function tablePressed(ed: EditorInstance, role: string): boolean {
	const add = role === "table-add-col" ? tableAddCol : role === "table-add-row" ? tableAddRow : null;
	if (!add) return false;
	mutate(ed, (e) => {
		if (isTableEl(e)) add(e);
	});
	return true;
}

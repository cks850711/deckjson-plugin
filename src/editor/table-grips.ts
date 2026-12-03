/* The handles of a selected table (K19), drawn inside its selection box: a blue width handle on the
 * right edge of each column and a height handle on the bottom edge of each row (dragging them is in
 * table-drag.ts), and between them a grey area per column and per row that deletes it when clicked.
 * Sizes and offsets copy the reference implementation's stylesheet (.tch, .trh, .tcd, .trd). Rows
 * are placed where they are drawn: a row grows when its text wraps. */
import { tableEdges, type DrawnRow } from "../core/model/table-structure";
import type { TableElement } from "../core/model/types";
import { h } from "./dom";
import type { EditorInstance } from "./instance";

/** The rows of the drawn table of `id`, or null when it is not drawn. */
export function drawnRows(ed: EditorInstance, id: string): DrawnRow[] | null {
	const table = ed.boxOf(id)?.querySelector("table");
	if (!table) return null;
	return Array.from(table.querySelectorAll("tr")).map((tr) => ({ top: tr.offsetTop, h: tr.offsetHeight }));
}

function node(ed: EditorInstance, role: string, index: number, cls: string, title?: string): HTMLElement {
	const attrs: Record<string, string> = { "data-index": String(index) };
	if (title !== undefined) attrs.title = ed.t(title);
	return h(ed.doc, "div", { cls, role, attrs, ...(title !== undefined ? { text: "✕" } : {}) });
}

/** Adds the width and height handles and the delete areas of table `el` to its selection box. */
export function drawTableGrips(ed: EditorInstance, box: HTMLElement, el: TableElement): void {
	const edges = tableEdges(el, drawnRows(ed, el.id));
	const many = (n: number): boolean => n > 1;
	edges.colLeft.forEach((left, i) => {
		const w = edges.colW[i] ?? 0;
		if (many(edges.colW.length)) {
			const d = node(ed, "table-col-delete", i, "dje-tcd", "刪除此欄（其他欄寬不變）");
			d.style.left = `${String(left + 6)}px`;
			d.style.width = `${String(Math.max(8, w - 12))}px`;
			box.appendChild(d);
		}
		const g = node(ed, "table-col-handle", i, "dje-tch");
		g.style.left = `${String(left + w)}px`;
		box.appendChild(g);
	});
	edges.rowTop.forEach((top, i) => {
		const rh = edges.rowH[i] ?? 0;
		if (many(edges.rowH.length)) {
			const d = node(ed, "table-row-delete", i, "dje-trd", "刪除此列（其他列高不變）");
			d.style.top = `${String(top + 5)}px`;
			d.style.height = `${String(Math.max(8, rh - 10))}px`;
			box.appendChild(d);
		}
		const g = node(ed, "table-row-handle", i, "dje-trh");
		g.style.top = `${String(top + rh)}px`;
		box.appendChild(g);
	});
}

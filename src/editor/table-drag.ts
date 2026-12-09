/* Working a selected table's handles (K19; they are drawn in table-grips.ts). Pressing a width or
 * height handle starts a drag that changes that one column or row, with the right or bottom edge
 * sticking to the slide's guides; one drag is one undo step. A click on a grey area between the
 * handles deletes that column or row. */
import { colDragWidth, isTableEl, rowDragHeight, tableDeleteCol, tableDeleteRow } from "../core/model/table-structure";
import type { TableElement } from "../core/model/types";
import type { EditorInstance } from "./instance";
import { capturePointer, snapGuides } from "./pointer";
import { isElement } from "./realm";

export type TableDrag =
	| { type: "tcol"; pointerId: number; sx: number; id: string; index: number; size: number; moved: boolean }
	| { type: "trow"; pointerId: number; sy: number; id: string; index: number; size: number; moved: boolean };

export const GRIP_ROLES = ["table-col-handle", "table-row-handle"] as const;
export const DELETE_ROLES = ["table-col-delete", "table-row-delete"] as const;

/** The selected table, when it is the only thing selected. */
function selectedTable(ed: EditorInstance): TableElement | null {
	const sel = ed.selected();
	const only = sel.length === 1 ? sel[0] : undefined;
	return only && isTableEl(only) ? only : null;
}

const indexOf = (node: HTMLElement): number => Number(node.dataset.index);

/** Pressing a width or height handle of the selected table. */
export function startTableDrag(ed: EditorInstance, e: PointerEvent, grip: HTMLElement): void {
	e.preventDefault();
	const el = selectedTable(ed);
	const index = indexOf(grip);
	if (!el) return;
	const col = grip.dataset.role === "table-col-handle";
	const size = col ? el.colW[index] : el.rowH[index];
	if (size === undefined) return;
	ed.drag = col
		? { type: "tcol", pointerId: e.pointerId, sx: e.clientX, id: el.id, index, size, moved: false }
		: { type: "trow", pointerId: e.pointerId, sy: e.clientY, id: el.id, index, size, moved: false };
	capturePointer(ed, e);
}

/** The pointer moved while a width or height handle is held. The new size comes from the size at the
 *  press and the whole move so far, so a small move back undoes a large one. */
export function tableDragMove(ed: EditorInstance, d: TableDrag, e: PointerEvent): void {
	const el = ed.elements().find((x) => x.id === d.id);
	if (!el || !isTableEl(el)) return;
	if (!d.moved) ed.commitUndo();
	d.moved = true;
	if (d.type === "tcol") el.colW[d.index] = colDragWidth(el, d.index, d.size, (e.clientX - d.sx) / ed.zoom, snapGuides(ed), ed.zoom);
	else el.rowH[d.index] = rowDragHeight(el, d.index, d.size, (e.clientY - d.sy) / ed.zoom, snapGuides(ed), ed.zoom);
	ed.setSelection(ed.selIds);
	ed.renderLive();
}

/** The grey area that was pressed last, so a click counts only when it began on the same one (and
 *  not, say, as the press that put the format painter down). */
const pressed = new WeakMap<EditorInstance, HTMLElement>();

/** A press on a grey area: it acts when the click comes, so nothing is selected or dragged now. */
export function pressDeleteArea(ed: EditorInstance, e: PointerEvent, area: HTMLElement): void {
	e.preventDefault();
	ed.focusEditor();
	pressed.set(ed, area);
}

function onClick(ed: EditorInstance, e: MouseEvent): void {
	const node = isElement(e.target) ? e.target.closest<HTMLElement>(DELETE_ROLES.map((r) => `[data-role="${r}"]`).join(",")) : null;
	if (!node || pressed.get(ed) !== node) return;
	pressed.delete(ed);
	const el = selectedTable(ed);
	if (!el) return;
	ed.commitUndo();
	if (node.dataset.role === "table-col-delete") tableDeleteCol(el, indexOf(node));
	else tableDeleteRow(el, indexOf(node));
	void ed.render();
}

export function attachTableGrips(ed: EditorInstance): void {
	ed.listen(ed.layout.slide, "click", (e) => onClick(ed, e));
}

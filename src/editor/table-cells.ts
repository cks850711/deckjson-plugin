/* Highlighting cells in a selected table (K20). Once a table is the one thing selected, a press on a
 * cell away from its border band starts a highlight that follows the pointer to another cell; a
 * press in the band still moves the table. The highlight is the rectangle between the two cells,
 * grown to hold every merged cell it touches (core table-cells.ts). A frame is drawn over the cells
 * inside the table's selection box, and next to it, for two cells or more, the button that merges
 * them, or for one merged cell the button that splits it. */
import { hiddenByMerge, mergeKind, mergeSel, normalizeCellSel, unmergeSel, type CellSel } from "../core/model/table-cells";
import { isTableEl, tableEdges } from "../core/model/table-structure";
import type { TableElement } from "../core/model/types";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { capturePointer } from "./pointer";
import { drawnRows } from "./table-grips";
import { isElement, isHtml } from "./realm";

export type CellDrag = { type: "cellsel"; pointerId: number; id: string; r0: number; c0: number; moved: false };

export const CELL_BUTTONS = ["cell-merge", "cell-unmerge"] as const;
const BUTTON_SELECTOR = CELL_BUTTONS.map((r) => `[data-role="${r}"]`).join(",");

/** The band along a table's border where a press moves the table: 16 screen pixels, but never more
 *  than 30% of the table's size on an axis, so a table drawn small still has cells to press, and never
 *  more than a third of the cell pressed, or the middle of a low first row would move the table (K64). */
const BAND_PX = 16;
const BAND_SHARE = 0.3;
const BAND_CELL_SHARE = 1 / 3;

function nearEdge(box: HTMLElement, td: HTMLElement | null, x: number, y: number): boolean {
	const r = box.getBoundingClientRect();
	const cell = td?.getBoundingClientRect();
	const band = (size: number, cellSize: number | undefined): number => Math.min(BAND_PX, size * BAND_SHARE, cellSize ? cellSize * BAND_CELL_SHARE : BAND_PX);
	const mx = band(r.width, cell?.width);
	const my = band(r.height, cell?.height);
	return x - r.left < mx || r.right - x < mx || y - r.top < my || r.bottom - y < my;
}

type Point = { clientX: number; clientY: number; target: EventTarget | null };

/** The drawn cell of table `id` under a client position, by the browser's own hit test, so rotation and
 *  zoom need no arithmetic. A cell a merged cell covers has no td: the press lands on the td that spans it. */
function tdAt(ed: EditorInstance, id: string, e: Point): HTMLElement | null {
	const box = ed.boxOf(id);
	/* Without a hit test (a document that does no layout) the element the event went to stands in. */
	const stack = (ed.doc as Partial<Document>).elementsFromPoint?.(e.clientX, e.clientY) ?? (isElement(e.target) ? [e.target] : []);
	const td = stack.find((n) => n.tagName === "TD" && !!box?.contains(n));
	return isHtml(td) ? td : null;
}

/** The row and column of the cell under a client position (of a merged cell: its first ones). */
export function cellAt(ed: EditorInstance, id: string, e: Point): { r: number; c: number } | null {
	const td = tdAt(ed, id, e);
	if (!td) return null;
	const r = Number(td.dataset.r);
	const c = Number(td.dataset.c);
	return Number.isFinite(r) && Number.isFinite(c) ? { r, c } : null;
}

const tableById = (ed: EditorInstance, id: string): TableElement | null => {
	const el = ed.elements().find((x) => x.id === id);
	return el && isTableEl(el) ? el : null;
};

/** A press on `id` (the element under the pointer): starts a highlight when that is the selected
 *  table and the press is on a cell away from the border band. Returns whether it took the press. */
export function startCellSel(ed: EditorInstance, e: PointerEvent, id: string | null): boolean {
	if (id === null || e.shiftKey || e.metaKey || e.ctrlKey || ed.selIds.length !== 1 || ed.selIds[0] !== id) return false;
	const el = tableById(ed, id);
	const box = ed.boxOf(id);
	if (!el || el.locked || !box || nearEdge(box, tdAt(ed, id, e), e.clientX, e.clientY)) return false;
	const at = cellAt(ed, id, e);
	if (!at) return false;
	/* Without this the press moves focus to the body. */
	e.preventDefault();
	ed.focusEditor();
	ed.cellSel = normalizeCellSel(el, at.r, at.c, at.r, at.c);
	ed.drag = { type: "cellsel", pointerId: e.pointerId, id, r0: at.r, c0: at.c, moved: false };
	capturePointer(ed, e);
	/* Draws the frame, and the panel, which says what its controls now reach. */
	ed.setSelection(ed.selIds);
	return true;
}

/** The pointer moved while a highlight is dragged: the range runs from the cell pressed to the cell under it. */
export function cellSelMove(ed: EditorInstance, d: CellDrag, e: PointerEvent): void {
	const el = tableById(ed, d.id);
	const at = cellAt(ed, d.id, e);
	if (!el || !at) return;
	const next = normalizeCellSel(el, d.r0, d.c0, at.r, at.c);
	const cur = ed.cellSel;
	if (cur && cur.r0 === next.r0 && cur.c0 === next.c0 && cur.r1 === next.r1 && cur.c1 === next.c1) return;
	ed.cellSel = next;
	ed.setSelection(ed.selIds);
}

/** The merge or unmerge button that was pressed last, so a click counts only when it began on it. */
const pressed = new WeakMap<EditorInstance, HTMLElement>();

/** The button of a pressed node, if it is one of the two buttons next to the highlight. */
export const cellButtonOf = (node: Element | null): HTMLElement | null => node?.closest<HTMLElement>(BUTTON_SELECTOR) ?? null;

/** A press on the merge or unmerge button: it acts when the click comes, so nothing is selected or dragged now. */
export function pressCellButton(ed: EditorInstance, e: PointerEvent, button: HTMLElement): void {
	e.preventDefault();
	ed.focusEditor();
	pressed.set(ed, button);
}

function onClick(ed: EditorInstance, e: MouseEvent): void {
	const node = isElement(e.target) ? cellButtonOf(e.target) : null;
	if (!node || pressed.get(ed) !== node) return;
	pressed.delete(ed);
	const sel = ed.cellSel;
	const el = sel ? tableById(ed, sel.id) : null;
	if (!sel || !el || mergeKind(el, sel) === null) return;
	if (node.dataset.role === "cell-merge") {
		void mergeAsked(ed, sel);
		return;
	}
	ed.commitUndo();
	ed.cellSel = unmergeSel(el, sel);
	void ed.render();
}

/** Merges the range. With `settings.confirmMerge` on (K69) it asks first when text would be hidden; the answer
 *  counts only while the same cells are still selected. */
async function mergeAsked(ed: EditorInstance, sel: CellSel): Promise<void> {
	const before = tableById(ed, sel.id);
	const hidden = before && ed.settings.confirmMerge === true ? hiddenByMerge(before, sel) : 0;
	if (hidden && ed.services.confirm) {
		const text = ed.t("合併後只看得到左上角那一格的字，另外 {0} 格的字會藏起來；取消合併就會回來。要合併嗎？", hidden);
		if (!(await ed.services.confirm(text)) || ed.isDestroyed() || ed.cellSel !== sel) return;
	}
	const el = tableById(ed, sel.id);
	if (!el) return;
	ed.commitUndo();
	mergeSel(el, sel);
	await ed.render();
}

export function attachCellButtons(ed: EditorInstance): void {
	ed.listen(ed.layout.slide, "click", (e) => onClick(ed, e));
}

/** Draws the frame over the highlighted cells and the button beside it, inside the table's selection
 *  box. A highlight that no longer fits the table (a column or row was deleted) is dropped. */
export function drawCellSelection(ed: EditorInstance, box: HTMLElement, el: TableElement): void {
	const sel = ed.cellSel;
	if (!sel || sel.id !== el.id) return;
	if (sel.r1 >= el.rowH.length || sel.c1 >= el.colW.length) {
		ed.cellSel = null;
		return;
	}
	const edges = tableEdges(el, drawnRows(ed, el.id));
	const left = edges.colLeft[sel.c0] ?? 0;
	const top = edges.rowTop[sel.r0] ?? 0;
	const right = (edges.colLeft[sel.c1] ?? 0) + (edges.colW[sel.c1] ?? 0);
	const bottom = (edges.rowTop[sel.r1] ?? 0) + (edges.rowH[sel.r1] ?? 0);
	const frame = h(ed.doc, "div", { cls: "dje-csel", role: "cell-selection" });
	frame.style.left = `${String(left)}px`;
	frame.style.top = `${String(top)}px`;
	frame.style.width = `${String(right - left)}px`;
	frame.style.height = `${String(bottom - top)}px`;
	box.appendChild(frame);
	const kind = mergeKind(el, sel);
	if (!kind) return;
	const label = kind === "merge" ? "合併儲存格" : "⤢ 取消合併";
	const btn = h(ed.doc, "button", { cls: `dje-cselbtn${kind === "unmerge" ? " dje-unmerge" : ""}`, role: `cell-${kind}`, text: ed.t(label), attrs: { type: "button" } });
	/* Above the frame's top edge; inside it when the frame touches the table's top, where it would be cut off. */
	btn.style.left = `${String(left)}px`;
	btn.style.top = `${String(top >= 22 ? top - 22 : top + 3)}px`;
	box.appendChild(btn);
}

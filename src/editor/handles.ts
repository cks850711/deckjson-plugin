/* The two handles that are not resize handles (K09): the end points of a line, and the yellow dots
 * of a shape or an elbow line. Pressing one starts a drag that keeps going through pointer capture
 * on the slide (the handle itself is drawn again on every move). One drag is one undo step. */
import { adjDots } from "../core/model/adjust";
import { dragAdjDot, lineEndDrag, lineEndPatch, type LineEndDrag } from "../core/model/handle-drag";
import { isLineEl } from "../core/model/shapes";
import type { PageElement } from "../core/model/types";
import type { EditorInstance } from "./instance";
import { capturePointer, slidePoint, snapGuides } from "./pointer";

export type HandleDrag =
	| { type: "lineEnd"; pointerId: number; sx: number; sy: number; id: string; start: LineEndDrag; moved: boolean }
	| { type: "adj"; pointerId: number; sx: number; sy: number; id: string; index: number; moved: boolean };

const num = (v: unknown): number => (typeof v === "number" ? v : Number(v));

/** The single selected element, if it is the one a handle press may act on. */
function target(ed: EditorInstance): PageElement | null {
	const sel = ed.selected();
	return sel.length === 1 ? (sel[0] ?? null) : null;
}

/** Pressing an end handle of the selected line. */
export function startLineEnd(ed: EditorInstance, e: PointerEvent, handle: HTMLElement): void {
	e.preventDefault();
	const el = target(ed);
	if (!el || !isLineEl(el)) return;
	const r = el as unknown as Record<string, unknown>;
	const geom = { x: num(r.x), y: num(r.y), w: num(r.w), h: num(r.h), flipH: !!r.flipH, flipV: !!r.flipV };
	const start = lineEndDrag(geom, handle.dataset.end === "1");
	ed.drag = { type: "lineEnd", pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, id: el.id, start, moved: false };
	capturePointer(ed, e);
}

/** Pressing a yellow dot of the selected shape (or elbow line). */
export function startAdj(ed: EditorInstance, e: PointerEvent, handle: HTMLElement): void {
	e.preventDefault();
	const el = target(ed);
	const index = Number(handle.dataset.index);
	if (!el || el.type !== "shape" || !adjDots(el as unknown as Record<string, unknown>).length || !Number.isInteger(index)) return;
	ed.drag = { type: "adj", pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, id: el.id, index, moved: false };
	capturePointer(ed, e);
}

/** The pointer moved while a line end or a yellow dot is held. */
export function handleMove(ed: EditorInstance, d: HandleDrag, e: PointerEvent): void {
	const el = ed.elements().find((x) => x.id === d.id);
	if (!el) return;
	if (!d.moved) ed.commitUndo();
	d.moved = true;
	if (d.type === "lineEnd") {
		const dx = (e.clientX - d.sx) / ed.zoom;
		const dy = (e.clientY - d.sy) / ed.zoom;
		Object.assign(el, lineEndPatch(d.start, dx, dy, snapGuides(ed), ed.zoom));
		ed.placeBoxes([el]);
	} else {
		const size = ed.sizeOf(el);
		const frame = el as unknown as Parameters<typeof dragAdjDot>[0];
		dragAdjDot(frame, d.index, slidePoint(ed, e), size, isLineEl(el));
	}
	ed.setSelection(ed.selIds);
	ed.renderLive();
}

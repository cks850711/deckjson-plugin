/* Pointer input on the slide: pressing selects (Shift, Cmd or Ctrl toggles), pressing on blank
 * space starts a marquee. Listeners sit on the instance's slide node; a drag keeps receiving moves
 * outside it through pointer capture instead of listeners on the document.
 *
 * Extension points, filled by later items: dragging a selection ("move"/"gmove", K07), handles
 * (K08), double-click to edit text (K13; the reference detects it by hand because preventDefault()
 * on pointerdown swallows the native dblclick), cell selection in a selected table. */
import { marqueeRect, marqueeSelection, pointerDownAction, type Box } from "../core/model/selection";
import type { EditorInstance } from "./instance";
import { drawMarquee } from "./overlay";

export type DragState =
	| { type: "marquee"; pointerId: number; ox: number; oy: number; add: boolean; base: string[]; rect: Box | null }
	| { type: "move" | "gmove"; pointerId: number; sx: number; sy: number };

/** Pointer position in slide pixels. */
export function slidePoint(ed: EditorInstance, e: { clientX: number; clientY: number }): { x: number; y: number } {
	const r = ed.layout.slide.getBoundingClientRect();
	return { x: (e.clientX - r.left) / ed.zoom, y: (e.clientY - r.top) / ed.zoom };
}

function capture(ed: EditorInstance, e: PointerEvent): void {
	try {
		ed.layout.slide.setPointerCapture(e.pointerId);
	} catch {
		/* Without capture the drag still works while the pointer stays over the slide. */
	}
}

/** Id of the page element under the event target, or null for blank space. */
function hitId(ed: EditorInstance, target: EventTarget | null): string | null {
	const node = target instanceof ed.win.Element ? target : null;
	const box = node?.closest<HTMLElement>(".el[data-id]");
	if (!box || !ed.layout.host.contains(box)) return null;
	return box.dataset.id ?? null;
}

function onDown(ed: EditorInstance, e: PointerEvent): void {
	if (ed.editing !== null) return;
	const target = e.target instanceof ed.win.Element ? e.target : null;
	if (target?.closest('[data-role="handle"]')) {
		e.preventDefault(); // K08 starts resizing here
		return;
	}
	const action = pointerDownAction({ hitId: hitId(ed, e.target), selIds: ed.selIds, elements: ed.elements(), shift: e.shiftKey, meta: e.metaKey, ctrl: e.ctrlKey });
	if (action.kind === "toggle") {
		ed.setSelection(action.selection);
		return;
	}
	if (action.kind === "select") {
		ed.setSelection(action.selection);
		ed.drag = { type: action.drag, pointerId: e.pointerId, sx: e.clientX, sy: e.clientY };
	} else {
		const p = slidePoint(ed, e);
		const base = action.selection;
		ed.setSelection(action.selection);
		ed.drag = { type: "marquee", pointerId: e.pointerId, ox: p.x, oy: p.y, add: action.add, base, rect: null };
	}
	/* Without this the press moves focus to the body (and would end in-place editing). */
	e.preventDefault();
	capture(ed, e);
}

function onMove(ed: EditorInstance, e: PointerEvent): void {
	const d = ed.drag;
	if (!d || d.pointerId !== e.pointerId) return;
	if (d.type === "marquee") {
		const p = slidePoint(ed, e);
		d.rect = marqueeRect(d.ox, d.oy, p.x, p.y);
		drawMarquee(ed, d.rect);
	}
}

function onUp(ed: EditorInstance, e: PointerEvent, apply: boolean): void {
	const d = ed.drag;
	if (!d || d.pointerId !== e.pointerId) return;
	ed.drag = null;
	if (d.type !== "marquee") return;
	drawMarquee(ed, null);
	if (!apply || !d.rect) return;
	const sel = marqueeSelection({ rect: d.rect, base: d.base, add: d.add, elements: ed.elements(), sizeOf: ed.sizeOf });
	if (sel) ed.setSelection(sel);
}

export function attachCanvas(ed: EditorInstance): void {
	const slide = ed.layout.slide;
	ed.listen(slide, "pointerdown", (e) => onDown(ed, e));
	ed.listen(slide, "pointermove", (e) => onMove(ed, e));
	ed.listen(slide, "pointerup", (e) => onUp(ed, e, true));
	ed.listen(slide, "pointercancel", (e) => onUp(ed, e, false));
}

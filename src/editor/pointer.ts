/* Small helpers shared by the pointer code of the canvas (canvas.ts) and of the line-end and
 * yellow-dot handles (handles.ts). */
import type { SnapGuides } from "../core/model/snap";
import { gridStepOf } from "./grid";
import type { EditorInstance } from "./instance";
import { isElement } from "./realm";

/** Pointer position in slide pixels. */
export function slidePoint(ed: EditorInstance, e: { clientX: number; clientY: number }): { x: number; y: number } {
	const r = ed.layout.slide.getBoundingClientRect();
	return { x: (e.clientX - r.left) / ed.zoom, y: (e.clientY - r.top) / ed.zoom };
}

/** Id of the page element under the event target, or null for blank space. */
export function hitId(ed: EditorInstance, target: EventTarget | null): string | null {
	const node = isElement(target) ? target : null;
	const box = node?.closest<HTMLElement>(".el[data-id]");
	if (!box || !ed.layout.host.contains(box)) return null;
	return box.dataset.id ?? null;
}

/** Keeps the drag's pointer events coming to the slide even when the pointer leaves it. */
export function capturePointer(ed: EditorInstance, e: PointerEvent): void {
	try {
		ed.layout.slide.setPointerCapture(e.pointerId);
	} catch {
		/* Without capture the drag still works while the pointer stays over the slide. */
	}
}

/** What a dragged element snaps to: the slide's edges and centre lines, and the reserved zones, then the
 *  lines of the grid while it is drawn and snapping is on (K30; the core lets a guide win). */
export function snapGuides(ed: EditorInstance): SnapGuides {
	const { stage, zones } = ed.deck;
	return { stage: { w: stage.w, h: stage.h }, zones, gridStep: gridStepOf(ed) };
}

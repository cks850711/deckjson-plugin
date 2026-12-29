/* The two drags of the layer panel (K27): a row onto another row (reorders the elements) and the
 * title bar (moves the panel). Row drags start once the pointer has moved a few pixels, so a plain
 * press is still a click; while dragging, a line on the row under the pointer shows whether the
 * element would go over or under it. Letting go moves the element as one undo step. Listeners are on
 * the list and the title bar, and pointer capture keeps the moves coming when the pointer leaves them.
 * Moving the panel itself is shared with the chart window (panel-drag.ts). */
import { dropRow, reorderLayer } from "../core/model/layers";
import type { EditorInstance } from "./instance";
import { attachPanelDrag } from "./panel-drag";
import { watchPress } from "./press-watch";
import { isElement } from "./realm";

const DRAG_START_PX = 4;

export interface RowDrag {
	id: string;
	pointerId: number;
	y0: number;
	started: boolean;
	target: { id: string; upper: boolean } | null;
}

const OVER = ["dje-layer-over-top", "dje-layer-over-bottom"];

const rowNodes = (ed: EditorInstance): HTMLElement[] => Array.from(ed.layersState.list?.querySelectorAll<HTMLElement>('[data-role="layer-row"]') ?? []);

function clearMarks(ed: EditorInstance): void {
	for (const n of rowNodes(ed)) n.classList.remove("dje-layer-dragging", ...OVER);
}

/** Ends the row drag in progress without moving anything. */
export function endRowDrag(ed: EditorInstance): void {
	const drag = ed.layersState.drag;
	if (!drag) return;
	clearMarks(ed);
	try {
		if (drag.started) ed.layersState.list?.releasePointerCapture(drag.pointerId);
	} catch {
		/* Capture was already released. */
	}
	ed.layersState.drag = null;
}

function rowMove(ed: EditorInstance, e: PointerEvent): void {
	const drag = ed.layersState.drag;
	if (!drag || e.pointerId !== drag.pointerId) return;
	if (!drag.started) {
		if (Math.abs(e.clientY - drag.y0) < DRAG_START_PX) return;
		drag.started = true;
		try {
			ed.layersState.list?.setPointerCapture(e.pointerId);
		} catch {
			/* Without capture the drag still works while the pointer stays over the list. */
		}
		for (const n of rowNodes(ed)) n.classList.toggle("dje-layer-dragging", n.dataset.id === drag.id);
	}
	const nodes = rowNodes(ed);
	const at = dropRow(nodes.map((n) => n.getBoundingClientRect()), e.clientY);
	const node = at ? nodes[at.index] : undefined;
	drag.target = at && node?.dataset.id !== undefined ? { id: node.dataset.id, upper: at.upper } : null;
	for (const n of nodes) {
		n.classList.toggle(OVER[0] as string, n === node && at?.upper === true);
		n.classList.toggle(OVER[1] as string, n === node && at?.upper === false);
	}
}

function rowEnd(ed: EditorInstance, e: PointerEvent, cancelled: boolean): void {
	const st = ed.layersState;
	const drag = st.drag;
	if (!drag || e.pointerId !== drag.pointerId) return;
	const { started, id, target } = drag;
	endRowDrag(ed);
	if (!started) return;
	/* The click the browser sends after the release must not pick the row under the pointer. */
	st.swallowClick = true;
	ed.win.setTimeout(() => {
		st.swallowClick = false;
	}, 0);
	if (cancelled || !target) return;
	const before = ed.snapshot();
	if (reorderLayer(ed.elements(), id, target.id, target.upper)) {
		ed.commitUndo(before);
		void ed.render();
	}
}

export function attachLayersDrag(ed: EditorInstance, head: HTMLElement, list: HTMLElement): void {
	watchPress(ed, list, () => ed.layersState.drag, () => endRowDrag(ed));
	ed.listen(list, "pointerdown", (e) => {
		if (e.button !== 0 || ed.layersState.drag) return;
		const target = isElement(e.target) ? e.target : null;
		if (target?.closest(".dje-layer-btn")) return;
		const id = target?.closest<HTMLElement>('[data-role="layer-row"]')?.dataset.id;
		if (id === undefined) return;
		ed.layersState.drag = { id, pointerId: e.pointerId, y0: e.clientY, started: false, target: null };
	});
	ed.listen(list, "pointermove", (e) => {
		rowMove(ed, e);
	});
	ed.listen(list, "pointerup", (e) => {
		rowEnd(ed, e, false);
	});
	ed.listen(list, "pointercancel", (e) => {
		rowEnd(ed, e, true);
	});
	const panel = ed.layersState.panel;
	if (panel) attachPanelDrag(ed, head, panel, "dje-layers-moved");
}

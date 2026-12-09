/* The two drags of the layer panel (K27): a row onto another row (reorders the elements) and the
 * title bar (moves the panel). Row drags start once the pointer has moved a few pixels, so a plain
 * press is still a click; while dragging, a line on the row under the pointer shows whether the
 * element would go over or under it. Letting go moves the element as one undo step. Listeners are on
 * the list and the title bar, and pointer capture keeps the moves coming when the pointer leaves them.
 * The panel's place is clamped to the window, each side on its own: a panel dragged out of the window
 * could never be got back. */
import { clampPanel, dropRow, reorderLayer } from "../core/model/layers";
import type { EditorInstance } from "./instance";
import { isElement, isNode } from "./realm";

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

interface PanelDrag {
	pointerId: number;
	dx: number;
	dy: number;
	w: number;
	h: number;
}

function attachPanelMove(ed: EditorInstance, head: HTMLElement, close: HTMLElement): void {
	let drag: PanelDrag | null = null;
	const panel = ed.layersState.panel;
	if (!panel) return;
	ed.listen(head, "pointerdown", (e) => {
		if (e.button !== 0 || (isNode(e.target) && close.contains(e.target))) return;
		const r = panel.getBoundingClientRect();
		drag = { pointerId: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height };
		/* From here on only left and top place it (the stylesheet's default is right and top). */
		panel.classList.add("dje-layers-moved");
		panel.style.left = `${String(r.left)}px`;
		panel.style.top = `${String(r.top)}px`;
		try {
			head.setPointerCapture(e.pointerId);
		} catch {
			/* Without capture the drag still works while the pointer stays over the title bar. */
		}
	});
	ed.listen(head, "pointermove", (e) => {
		if (!drag || e.pointerId !== drag.pointerId) return;
		const at = clampPanel({ left: e.clientX - drag.dx, top: e.clientY - drag.dy }, { w: drag.w, h: drag.h }, { w: ed.win.innerWidth, h: ed.win.innerHeight });
		panel.style.left = `${String(at.left)}px`;
		panel.style.top = `${String(at.top)}px`;
	});
	const end = (e: PointerEvent): void => {
		if (drag && e.pointerId === drag.pointerId) drag = null;
	};
	ed.listen(head, "pointerup", end);
	ed.listen(head, "pointercancel", end);
}

export function attachLayersDrag(ed: EditorInstance, head: HTMLElement, list: HTMLElement, close: HTMLElement): void {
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
	attachPanelMove(ed, head, close);
}

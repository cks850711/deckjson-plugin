/* Reordering pages by dragging a row (K24). The drag starts when the pointer has moved a few pixels,
 * so a plain press is still a click. While dragging, a line shows where the row would land (the rows
 * themselves stay put, so the drop position never shifts under the pointer); letting go moves the
 * page as one undo step. Listeners are on the list node; pointer capture keeps the moves coming when
 * the pointer leaves it. */
import { dropSlot, movePage } from "../core/model/pages";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { watchPress } from "./press-watch";
import { isElement } from "./realm";

/** How far the pointer must travel before a press becomes a drag. */
const DRAG_START_PX = 4;

export interface PageDrag {
	id: string;
	pointerId: number;
	y0: number;
	started: boolean;
	/** Where the row would land: the number of other pages before it. */
	slot: number;
	line: HTMLElement | null;
}

/** The other rows' middles and boxes, top to bottom (the dragged row is left out). */
function others(ed: EditorInstance, id: string): { mids: number[]; rects: DOMRect[] } {
	const rects = Array.from(ed.layout.pages.querySelectorAll<HTMLElement>('[data-role="page-item"]'))
		.filter((n) => n.dataset.pageId !== id)
		.map((n) => n.getBoundingClientRect());
	return { mids: rects.map((r) => r.top + r.height / 2), rects };
}

function placeLine(ed: EditorInstance, drag: PageDrag, rects: readonly DOMRect[]): void {
	const list = ed.layout.pages;
	drag.line ??= h(ed.doc, "div", { cls: "dje-drop-line", role: "page-drop-line" });
	if (!drag.line.isConnected) list.appendChild(drag.line);
	const edge = drag.slot < rects.length ? (rects[drag.slot]?.top ?? 0) - 4 : (rects.at(-1)?.bottom ?? 0) + 4;
	drag.line.style.top = `${String(edge - list.getBoundingClientRect().top + list.scrollTop)}px`;
}

/** Ends the drag in progress without moving anything. */
export function endPageDrag(ed: EditorInstance): void {
	const drag = ed.pagesState.drag;
	if (!drag) return;
	drag.line?.remove();
	ed.layout.pages.querySelector(".dje-dragging")?.classList.remove("dje-dragging");
	try {
		if (drag.started) ed.layout.pages.releasePointerCapture(drag.pointerId);
	} catch {
		/* Capture was already released. */
	}
	ed.pagesState.drag = null;
}

function dragMove(ed: EditorInstance, e: PointerEvent): void {
	const drag = ed.pagesState.drag;
	if (!drag || e.pointerId !== drag.pointerId) return;
	if (!drag.started) {
		if (Math.abs(e.clientY - drag.y0) < DRAG_START_PX) return;
		drag.started = true;
		for (const n of Array.from(ed.layout.pages.querySelectorAll<HTMLElement>('[data-role="page-item"]'))) n.classList.toggle("dje-dragging", n.dataset.pageId === drag.id);
		try {
			ed.layout.pages.setPointerCapture(e.pointerId);
		} catch {
			/* Without capture the drag still works while the pointer stays over the list. */
		}
	}
	const { mids, rects } = others(ed, drag.id);
	drag.slot = dropSlot(mids, e.clientY);
	placeLine(ed, drag, rects);
}

function dragEnd(ed: EditorInstance, e: PointerEvent, cancelled: boolean): void {
	const drag = ed.pagesState.drag;
	if (!drag || e.pointerId !== drag.pointerId) return;
	const { started, id, slot } = drag;
	endPageDrag(ed);
	if (!started) return;
	/* The click the browser sends after the release must not open the page under the pointer. */
	ed.pagesState.swallowClick = true;
	ed.win.setTimeout(() => {
		ed.pagesState.swallowClick = false;
	}, 0);
	if (cancelled) return;
	const before = ed.snapshot();
	if (movePage(ed.deck.pages, id, slot)) ed.commitUndo(before);
	void ed.render();
}

export function attachPageDrag(ed: EditorInstance): void {
	const list = ed.layout.pages;
	watchPress(ed, list, () => ed.pagesState.drag, () => endPageDrag(ed));
	ed.listen(list, "pointerdown", (e) => {
		if (e.button !== 0 || ed.pagesState.drag) return;
		const target = isElement(e.target) ? e.target : null;
		if (target?.closest(".dje-page-btn")) return;
		const id = target?.closest<HTMLElement>('[data-role="page-item"]')?.dataset.pageId;
		if (id === undefined) return;
		ed.pagesState.drag = { id, pointerId: e.pointerId, y0: e.clientY, started: false, slot: 0, line: null };
	});
	ed.listen(list, "pointermove", (e) => {
		dragMove(ed, e);
	});
	ed.listen(list, "pointerup", (e) => {
		dragEnd(ed, e, false);
	});
	ed.listen(list, "pointercancel", (e) => {
		dragEnd(ed, e, true);
	});
}

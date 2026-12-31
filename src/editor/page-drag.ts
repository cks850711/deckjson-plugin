/* Reordering pages by dragging a row (K24). The drag starts when the pointer has moved a few pixels,
 * so a plain press is still a click. While dragging, a line shows where the row would land (the rows
 * themselves stay put, so the drop position never shifts under the pointer); letting go moves the
 * page as one undo step. Listeners are on the list node; pointer capture keeps the moves coming when
 * the pointer leaves it. In the slide sorter the rows are a grid, and sorter-drag.ts says where a page lands (K95).
 *
 * Near the top or bottom edge of a list that does not show all its pages, the list scrolls by itself for as
 * long as the pointer is there, moving or not (K92). */
import { dropSlot, edgeScroll, movePage } from "../core/model/pages";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { watchPress } from "./press-watch";
import { isElement } from "./realm";
import { aimInGrid, farEnough, sorterPressed, watchGrid } from "./sorter-drag";
import { sorterOpen } from "./sorter-state";
import { drop, later, type Timer } from "./timers";

/** Time between two steps of the list scrolling by itself. */
const STEP_MS = 16;
/** How high the line is that shows where the row would land (editor.css). */
const LINE_PX = 3;

export interface PageDrag {
	id: string;
	pointerId: number;
	/** Where the pointer was pressed, and where it is now. */
	x0: number;
	y0: number;
	x: number;
	y: number;
	started: boolean;
	/** Where the row would land: the number of other pages before it. */
	slot: number;
	line: HTMLElement | null;
	/** The next step of the list scrolling by itself; null while it stands still. */
	step: Timer | null;
	/** Tells when the slide sorter gets another size; null in the list. */
	watch: ResizeObserver | null;
}

/** The other rows' middles and boxes, top to bottom (the dragged row is left out). */
function others(ed: EditorInstance, id: string): { mids: number[]; rects: DOMRect[] } {
	const rects = Array.from(ed.layout.pages.querySelectorAll<HTMLElement>('[data-role="page-item"]'))
		.filter((n) => n.dataset.pageId !== id)
		.map((n) => n.getBoundingClientRect());
	return { mids: rects.map((r) => r.top + r.height / 2), rects };
}

/** Where the upper edge of the line for a drop into `slot` is, in the window. */
const lineAt = (rects: readonly DOMRect[], slot: number): number => (slot < rects.length ? (rects[slot]?.top ?? 0) - 4 : (rects.at(-1)?.bottom ?? 0) + 4);

/** `slot`, or the nearest one whose whole line can be seen: a page must not land where the list does not show it. A list
 *  that shows all its pages takes every slot. */
function slotInSight(list: HTMLElement, rects: readonly DOMRect[], slot: number): number {
	if (list.scrollHeight <= list.clientHeight) return slot;
	const { top, bottom } = list.getBoundingClientRect();
	let at = slot;
	while (at < rects.length && lineAt(rects, at) < top) at++;
	while (at > 0 && lineAt(rects, at) + LINE_PX > bottom) at--;
	return at;
}

function lineOf(ed: EditorInstance, drag: PageDrag): HTMLElement {
	drag.line ??= h(ed.doc, "div", { cls: "dje-drop-line", role: "page-drop-line" });
	if (!drag.line.isConnected) ed.layout.pages.appendChild(drag.line);
	return drag.line;
}

function placeLine(ed: EditorInstance, drag: PageDrag, rects: readonly DOMRect[]): void {
	const list = ed.layout.pages;
	lineOf(ed, drag).style.top = `${String(lineAt(rects, drag.slot) - list.getBoundingClientRect().top + list.scrollTop)}px`;
}

/** Works out where the row would land now, and shows it. */
function aim(ed: EditorInstance, drag: PageDrag): void {
	if (sorterOpen(ed)) {
		aimInGrid(ed, drag, lineOf(ed, drag));
		return;
	}
	const { mids, rects } = others(ed, drag.id);
	drag.slot = slotInSight(ed.layout.pages, rects, dropSlot(mids, drag.y));
	placeLine(ed, drag, rects);
}

/** How far the list has to go now; 0 when the pointer is not near an edge or there is nothing more that way. */
function due(ed: EditorInstance, drag: PageDrag): number {
	const list = ed.layout.pages;
	const most = list.scrollHeight - list.clientHeight;
	if (most <= 0) return 0;
	const { top, bottom } = list.getBoundingClientRect();
	const by = edgeScroll(top, bottom, drag.y);
	return (by < 0 && list.scrollTop <= 0) || (by > 0 && list.scrollTop >= most) ? 0 : by;
}

/** Keeps the list scrolling while the pointer is near an edge, and stops it as soon as it is not. A step that is
 *  already waited for is left alone, so moving the pointer does not make the list go faster. */
function scrollOn(ed: EditorInstance, drag: PageDrag): void {
	if (due(ed, drag) === 0) {
		drop(drag.step);
		drag.step = null;
		return;
	}
	drag.step ??= later(ed.win, () => {
		drag.step = null;
		if (ed.pagesState.drag !== drag) return;
		/* The tab has gone to another window, and the pointer with its button is not there. */
		if (ed.viewDoc !== ed.doc) {
			endPageDrag(ed);
			return;
		}
		const list = ed.layout.pages;
		const was = list.scrollTop;
		list.scrollTop = was + due(ed, drag);
		aim(ed, drag);
		if (list.scrollTop !== was) scrollOn(ed, drag);
	}, STEP_MS);
}

/** Ends the drag in progress without moving anything. */
export function endPageDrag(ed: EditorInstance): void {
	const drag = ed.pagesState.drag;
	if (!drag) return;
	drop(drag.step);
	drag.watch?.disconnect();
	drag.line?.remove();
	if (drag.started) ed.pagesState.sorter.dragged = true;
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
	drag.x = e.clientX;
	drag.y = e.clientY;
	if (!drag.started) {
		if (!farEnough(ed, drag)) return;
		drag.started = true;
		for (const n of Array.from(ed.layout.pages.querySelectorAll<HTMLElement>('[data-role="page-item"]'))) n.classList.toggle("dje-dragging", n.dataset.pageId === drag.id);
		try {
			ed.layout.pages.setPointerCapture(e.pointerId);
		} catch {
			/* Without capture the drag still works while the pointer stays over the list. */
		}
		drag.watch = watchGrid(ed, () => {
			if (ed.pagesState.drag !== drag) return;
			aim(ed, drag);
			scrollOn(ed, drag);
		});
	}
	aim(ed, drag);
	scrollOn(ed, drag);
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
	/* The slide under the sorter may take a second to be drawn; the order of the pages does not wait for it. */
	if (sorterOpen(ed)) ed.pagesState.sorter.draw();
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
		sorterPressed(ed, id, e.timeStamp);
		ed.pagesState.drag = { id, pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, started: false, slot: 0, line: null, step: null, watch: null };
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
	/* After a release there is no drag any more. Without one, nothing would tell the list to stand still. */
	ed.listen(list, "lostpointercapture", (e) => {
		dragEnd(ed, e, true);
	});
	/* The wheel, during a drag: the rows go by under a pointer that rests. */
	ed.listen(list, "scroll", () => {
		const drag = ed.pagesState.drag;
		if (drag?.started) aim(ed, drag);
	});
}

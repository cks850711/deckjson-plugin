/* Reordering pages by dragging a row (K24). The drag starts when the pointer has moved a few pixels,
 * so a plain press is still a click. While dragging, a line shows where the row would land (the rows
 * themselves stay put, so the drop position never shifts under the pointer); letting go moves the
 * page as one undo step. Listeners are on the list node; pointer capture keeps the moves coming when
 * the pointer leaves it. In the slide sorter the rows are a grid, and sorter-drag.ts says where a page lands (K95).
 *
 * Near the top or bottom edge of a list that does not show all its pages, the list scrolls by itself for as
 * long as the pointer is there, moving or not (K92). */
import { dropSlot, edgeScroll, movePages } from "../core/model/pages";
import { isMenuPress } from "./context-menu";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { watchPress } from "./press-watch";
import { isElement } from "./realm";
import { aimInGrid, farEnough, sorterPressed, watchGrid } from "./sorter-drag";
import { dragged, keyHeld } from "./sorter-pick";
import { barPage, dimSection, draggedSection } from "./sorter-section";
import { sorterOpen } from "./sorter-state";
import { drop, later, type Timer } from "./timers";

/** Time between two steps of the list scrolling by itself. */
const STEP_MS = 16;
/** How high the line is that shows where the row would land (editor.css). */
const LINE_PX = 3;

export interface PageDrag {
	/** The page that was pressed, and once the drag has started all that go with it, in order (G01). */
	id: string;
	ids: readonly string[];
	/** The bar of the section that starts on page `id` was pressed: all its pages go (G02). */
	section: boolean;
	pointerId: number;
	/** Where the pointer was pressed, and where it is now. */
	x0: number;
	y0: number;
	x: number;
	y: number;
	started: boolean;
	/** Where the row would land: the number of other pages before it. Null: nowhere. */
	slot: number | null;
	line: HTMLElement | null;
	/** What is dragged, beside the pointer: a section, or how many pages; null for one page. */
	count: HTMLElement | null;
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

function placeLine(ed: EditorInstance, drag: PageDrag, rects: readonly DOMRect[], slot: number): void {
	const list = ed.layout.pages;
	lineOf(ed, drag).style.top = `${String(lineAt(rects, slot) - list.getBoundingClientRect().top + list.scrollTop)}px`;
}

/** Works out where the row would land now, and shows it. */
function aim(ed: EditorInstance, drag: PageDrag): void {
	if (sorterOpen(ed)) {
		aimInGrid(ed, drag, lineOf(ed, drag));
		return;
	}
	const { mids, rects } = others(ed, drag.id);
	const slot = slotInSight(ed.layout.pages, rects, dropSlot(mids, drag.y));
	drag.slot = slot;
	placeLine(ed, drag, rects, slot);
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

/** Shows the rows `ids`, and no others, as being dragged. */
function dim(ed: EditorInstance, ids: readonly string[]): void {
	for (const [id, { item }] of ed.pagesState.nodes) item.classList.toggle("dje-dragging", ids.includes(id));
	dimSection(ed, ids.length ? ed.pagesState.drag : null);
}

/** Ends the drag in progress without moving anything. */
export function endPageDrag(ed: EditorInstance): void {
	const drag = ed.pagesState.drag;
	if (!drag) return;
	drop(drag.step);
	drag.watch?.disconnect();
	drag.line?.remove();
	drag.count?.remove();
	if (drag.started) ed.pagesState.sorter.dragged = true;
	dim(ed, []);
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
		if (!farEnough(ed, drag, keyHeld(e))) return;
		drag.started = true;
		drag.ids = drag.section ? draggedSection(ed, drag.id) : dragged(ed, drag.id);
		dim(ed, drag.ids);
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
	const { started, ids, slot } = drag;
	endPageDrag(ed);
	if (!started) return;
	/* The click the browser sends after the release must not open the page under the pointer. */
	ed.pagesState.swallowClick = true;
	ed.win.setTimeout(() => {
		ed.pagesState.swallowClick = false;
	}, 0);
	if (cancelled || slot === null) return;
	const before = ed.snapshot();
	if (movePages(ed.deck.pages, ids, slot)) ed.commitUndo(before);
	/* The slide under the sorter may take a second to be drawn; the order of the pages does not wait for it. */
	if (sorterOpen(ed)) ed.pagesState.sorter.draw();
	void ed.render();
}

export function attachPageDrag(ed: EditorInstance): void {
	const list = ed.layout.pages;
	watchPress(ed, list, () => ed.pagesState.drag, () => endPageDrag(ed));
	ed.listen(list, "pointerdown", (e) => {
		if (e.button !== 0 || ed.pagesState.drag || (sorterOpen(ed) && isMenuPress(ed, e))) return;
		ed.pagesState.sorter.dragged = false;
		const target = isElement(e.target) ? e.target : null;
		if (target?.closest(".dje-page-btn")) return;
		const first = barPage(ed, target);
		const id = first ?? target?.closest<HTMLElement>('[data-role="page-item"]')?.dataset.pageId;
		if (id === undefined) return;
		sorterPressed(ed, id, e.timeStamp);
		ed.pagesState.drag = { id, ids: [id], section: first !== undefined, pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, started: false, slot: null, line: null, count: null, step: null, watch: null };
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

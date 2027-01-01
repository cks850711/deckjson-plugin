/* Where a page dragged in the slide sorter (K95) would land, and the line that shows it. The drag itself is the one of
 * the page list (page-drag.ts): the press, the capture, the scrolling near an edge, one undo step.
 *
 * The page lands where the line is, always: a place that cannot be had (between the bar of a section and its first
 * page) is not offered, nor one in a row that is out of sight (core/model/page-grid.ts). */
import { gridDrop, type GridPage } from "../core/model/page-grid";
import { slotAmongOthers } from "../core/model/pages";
import { sectionDrop } from "../core/model/sections";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import type { PageDrag } from "./page-drag";
import { sectionLabel } from "./sorter-section";
import { DOUBLE_CLICK_MS, sorterOpen } from "./sorter-state";

/** How far the pointer must travel before a press becomes a drag. */
const DRAG_START_PX = 4;
/** The same for the second press of a double-click, and for one with a key held: a hand that shakes means to open the
 *  page, or to pick it, not to move it. */
const SECOND_PRESS_PX = 12;
/** From the pointer to the number of pages that are dragged, and the least from that to the edge of the sorter. */
const COUNT_OFF_PX = 16;
const COUNT_EDGE_PX = 4;

/** The pages as they are drawn now, in order. */
export function gridPages(ed: EditorInstance): GridPage[] {
	const out: GridPage[] = [];
	for (const p of ed.deck.pages) {
		const item = ed.pagesState.nodes.get(p.id)?.item;
		if (!item) continue;
		const bar = item.previousElementSibling;
		out.push({ box: item.getBoundingClientRect(), bar: bar?.classList.contains("dje-section-bar") ? bar.getBoundingClientRect() : null });
	}
	return out;
}

/** Notes a press on a page of the sorter. */
export function sorterPressed(ed: EditorInstance, id: string, now: number): void {
	const st = ed.pagesState.sorter;
	st.dragged = false;
	st.press = { id, t: st.press.id === id && now - st.press.t < DOUBLE_CLICK_MS ? -Infinity : now };
}

/** Whether the pointer, with the key `held` or not, has gone far enough for the press to be a drag. */
export function farEnough(ed: EditorInstance, drag: PageDrag, held: boolean): boolean {
	if (!sorterOpen(ed)) return Math.abs(drag.y - drag.y0) >= DRAG_START_PX;
	const second = ed.pagesState.sorter.press.t === -Infinity;
	return Math.hypot(drag.x - drag.x0, drag.y - drag.y0) >= (second || held ? SECOND_PRESS_PX : DRAG_START_PX);
}

/** Calls `moved` when the sorter gets another size during the drag: the pages then stand in other rows, under a pointer
 *  that rests. Null when there is nothing to watch: the list keeps its order from top to bottom at any width. */
export function watchGrid(ed: EditorInstance, moved: () => void): ResizeObserver | null {
	const Observer = ed.win.ResizeObserver as typeof ResizeObserver | undefined;
	if (!sorterOpen(ed) || typeof Observer !== "function") return null;
	const watch = new Observer(moved);
	watch.observe(ed.layout.pages);
	return watch;
}

/** Says beside the pointer which section is dragged, or how many pages, when they are several. Not inside the list: it would make the
 *  list longer at its end, and be cut off at its side. */
function placeCount(ed: EditorInstance, drag: PageDrag): void {
	const host = ed.layout.pages.parentElement;
	if ((drag.ids.length < 2 && !drag.section) || !host) return;
	const label = (drag.count ??= h(ed.doc, "div", { cls: "dje-drag-count", role: "page-drag-count" }, drag.section ? sectionLabel(ed, drag) : [ed.doc.createTextNode(ed.t("{0} 頁", drag.ids.length))]));
	if (label.parentElement !== host) host.appendChild(label);
	const box = host.getBoundingClientRect();
	const at = (pointer: number, size: number, room: number): number => Math.max(COUNT_EDGE_PX, pointer + COUNT_OFF_PX + size + COUNT_EDGE_PX > room ? Math.min(pointer, room) - COUNT_OFF_PX - size : pointer + COUNT_OFF_PX);
	label.style.left = `${String(at(drag.x - box.left, label.offsetWidth, box.width))}px`;
	label.style.top = `${String(at(drag.y - box.top, label.offsetHeight, box.height))}px`;
}

/** Works out where the pages would land now and puts `line` there. */
export function aimInGrid(ed: EditorInstance, drag: PageDrag, line: HTMLElement): void {
	const list = ed.layout.pages;
	const seen = list.getBoundingClientRect();
	const at = drag.section ? sectionDrop(gridPages(ed), drag.y, seen) : gridDrop(gridPages(ed), drag.x, drag.y, seen);
	placeCount(ed, drag);
	line.hidden = !at;
	drag.count?.classList.toggle("dje-nowhere", !at);
	drag.slot = at && slotAmongOthers(ed.deck.pages, drag.ids, at.before);
	if (!at) return; // no row in sight: the pages stay where they are
	line.classList.add("dje-drop-in-grid");
	line.style.left = `${String(at.line.left - seen.left)}px`;
	line.style.top = `${String(at.line.top - seen.top + list.scrollTop)}px`;
	line.style.width = `${String(at.line.width)}px`;
	line.style.height = `${String(at.line.height)}px`;
}

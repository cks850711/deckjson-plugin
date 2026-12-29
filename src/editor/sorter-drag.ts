/* Where a page dragged in the slide sorter (K95) would land, and the line that shows it. The drag itself is the one of
 * the page list (page-drag.ts): the press, the capture, the scrolling near an edge, one undo step.
 *
 * The page lands where the line is, always: a place that cannot be had (between the bar of a section and its first
 * page) is not offered, nor one in a row that is out of sight (core/model/page-grid.ts). */
import { gridDrop, type GridPage } from "../core/model/page-grid";
import type { EditorInstance } from "./instance";
import type { PageDrag } from "./page-drag";
import { DOUBLE_CLICK_MS, sorterOpen } from "./sorter-state";

/** How far the pointer must travel before a press becomes a drag. */
const DRAG_START_PX = 4;
/** The same for the second press of a double-click: a hand that shakes means to open the page, not to move it. */
const SECOND_PRESS_PX = 12;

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

/** Whether the pointer has gone far enough for the press to be a drag. */
export function farEnough(ed: EditorInstance, drag: PageDrag): boolean {
	if (!sorterOpen(ed)) return Math.abs(drag.y - drag.y0) >= DRAG_START_PX;
	const second = ed.pagesState.sorter.press.t === -Infinity;
	return Math.hypot(drag.x - drag.x0, drag.y - drag.y0) >= (second ? SECOND_PRESS_PX : DRAG_START_PX);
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

/** Works out where the page would land now and puts `line` there. */
export function aimInGrid(ed: EditorInstance, drag: PageDrag, line: HTMLElement): void {
	const list = ed.layout.pages;
	const seen = list.getBoundingClientRect();
	const from = ed.deck.pages.findIndex((p) => p.id === drag.id);
	const at = gridDrop(gridPages(ed), drag.x, drag.y, seen);
	line.hidden = !at;
	if (!at) {
		drag.slot = from; // no row in sight: the page stays where it is
		return;
	}
	drag.slot = at.before > from ? at.before - 1 : at.before;
	line.classList.add("dje-drop-in-grid");
	line.style.left = `${String(at.line.left - seen.left)}px`;
	line.style.top = `${String(at.line.top - seen.top + list.scrollTop)}px`;
	line.style.width = `${String(at.line.width)}px`;
	line.style.height = `${String(at.line.height)}px`;
}

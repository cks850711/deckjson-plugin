/* The page list on the left: a thumbnail row per page, a bar before the page each section starts
 * on, a "not shown" mark and a dimmed thumbnail on pages skipped in the slideshow, copy and delete
 * buttons on the row under the pointer, and a new-page button at the bottom (K24). Pressing a row
 * opens its page, and the arrows go on from there (page-keys.ts); dragging a row reorders (page-drag.ts);
 * thumbnails are page-thumbs.ts. The same list, spread out, is the slide sorter (K94, sorter.ts).
 *
 * Row nodes are kept per page id and reused on every draw, so a redraw never rebuilds a thumbnail
 * or loses the row under the pointer. One listener per event type sits on the list node and finds
 * the control by its `data-role`, so redrawing never adds or leaks listeners. */
import { pageRows } from "../core/model/pages";
import type { Page } from "../core/model/types";
import { addNewPage, copyPageAt, deletePageAt } from "./actions";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { buildMasterItem, drawMasterItem } from "./master";
import { attachPageDrag, endPageDrag, type PageDrag } from "./page-drag";
import { attachPageFocus, dropReveal, focusPages, revealPage, showPage } from "./page-keys";
import { dropThumb, newThumbQueue, scheduleThumbs, sizeThumb, stopThumbs, type ThumbNode, type ThumbQueue } from "./page-thumbs";
import { isElement } from "./realm";
import { attachSorter } from "./sorter";
import { attachSorterMenu } from "./sorter-menu";
import { pickClick, showPicked } from "./sorter-pick";
import { attachRename, dropRename, renamedBar } from "./sorter-rename";
import { barTitle, sectionClick } from "./sorter-section";
import { newSorterState, sorterOpen, thumbWidth, type SorterState } from "./sorter-state";

export { selectedNow } from "./page-keys";

interface RowNode {
	item: HTMLElement;
	thumb: ThumbNode;
	name: HTMLElement;
	num: HTMLElement;
	/** The "not shown" mark, present only while the page is skipped. */
	skip: HTMLElement | null;
}

/** What the page list keeps between draws. Lives on the editor instance. */
export interface PagesState {
	nodes: Map<string, RowNode>;
	/** Section bars by place and name, so an unchanged bar is the same node on every draw. */
	bars: Map<string, HTMLElement>;
	queue: ThumbQueue;
	add: HTMLElement | null;
	/** The master button under the list (K26). */
	master: HTMLElement | null;
	drag: PageDrag | null;
	/** Set when a drag ended: the click that follows it must not open a page. */
	swallowClick: boolean;
	/** The next draw brings the open page's row into sight. */
	reveal: boolean;
	sorter: SorterState;
}

export const newPagesState = (): PagesState => ({ nodes: new Map(), bars: new Map(), queue: newThumbQueue(), add: null, master: null, drag: null, swallowClick: false, reveal: false, sorter: newSorterState() });

function buildRow(ed: EditorInstance, page: Page): RowNode {
	const doc = ed.doc;
	const host = h(doc, "div", { cls: "dje-thumb-host" });
	const box = h(doc, "div", { cls: "dje-page-thumb", role: "page-thumb", attrs: { "aria-hidden": "true" } }, [host]);
	const name = h(doc, "div", { cls: "dje-page-name" });
	const num = h(doc, "span", { cls: "dje-page-num" });
	const dup = h(doc, "button", { cls: "dje-page-btn dje-page-dup", role: "page-duplicate", sign: "⧉", attrs: { type: "button", title: ed.t("複製此頁（元素 id 保留，供日後 Morph 配對）") } });
	const del = h(doc, "button", { cls: "dje-page-btn dje-page-del", role: "page-delete", sign: "×", attrs: { type: "button", title: ed.t("刪除此頁（可復原）") } });
	const item = h(doc, "div", { cls: "dje-page-item", role: "page-item", attrs: { "data-page-id": page.id } }, [box, h(doc, "div", { cls: "dje-page-meta" }, [name, num]), dup, del]);
	return { item, thumb: { box, host, sig: "" }, name, num, skip: null };
}

/** Brings a row's text, marks and look up to date for the page it shows. */
function updateRow(ed: EditorInstance, row: RowNode, page: Page, index: number): void {
	const active = page.id === ed.pageId;
	const skipped = page.skip === true;
	row.item.dataset.active = String(active);
	row.item.dataset.skip = String(skipped);
	row.item.classList.toggle("dje-active", active);
	row.item.classList.toggle("dje-skip", skipped);
	row.thumb.box.classList.toggle("dje-dimmed", skipped);
	row.name.textContent = page.name || ed.t("頁 {0}", index + 1);
	row.num.textContent = String(index + 1);
	if (skipped && !row.skip) {
		row.skip = h(ed.doc, "span", { cls: "dje-skip-label", role: "skip-label", text: ed.t("不放映") });
		row.item.appendChild(row.skip);
	} else if (!skipped && row.skip) {
		row.skip.remove();
		row.skip = null;
	}
}

function sectionBar(ed: EditorInstance, name: string, index: number): HTMLElement {
	const key = `${String(index)}|${name}`;
	const known = ed.pagesState.bars.get(key);
	if (known) return known;
	const bar = h(ed.doc, "div", { cls: "dje-section-bar", role: "section-bar", text: `▸ ${name}` });
	ed.pagesState.bars.set(key, bar);
	return bar;
}

/** Puts `children` in the list, and moves none that stands right already: a node that is moved between a press and its
 *  release gets no click, and loses the focus (the field for the name of a section, G03). */
function place(list: HTMLElement, children: readonly Element[]): void {
	const wanted = new Set(children);
	for (const c of Array.from(list.children)) if (!wanted.has(c)) c.remove();
	children.forEach((c, i) => {
		const now = list.children[i] ?? null;
		if (now !== c) list.insertBefore(c, now);
	});
}

/** Redraws the list from the deck. Cheap when nothing changed: rows are reused, and a thumbnail is
 *  only redrawn when its page's content changed. */
export function drawPages(ed: EditorInstance): void {
	const st = ed.pagesState;
	st.add ??= h(ed.doc, "button", { cls: "dje-add-page", role: "add-page", text: ed.t("＋ 新頁"), attrs: { type: "button" } });
	const master = (st.master ??= buildMasterItem(ed));
	if (master.parentElement !== ed.layout.masterSlot) ed.layout.masterSlot.replaceChildren(...[master, st.sorter.button].filter((b) => b !== null));
	drawMasterItem(ed, master);
	const live = new Set(ed.deck.pages.map((p) => p.id));
	for (const [id, row] of st.nodes) {
		if (live.has(id)) continue;
		dropThumb(row.thumb);
		st.nodes.delete(id);
	}
	dropRename(ed);
	const children: Element[] = [];
	const bars = new Map<string, HTMLElement>();
	for (const r of pageRows(ed.deck.pages)) {
		if (r.kind === "section") {
			const open = renamedBar(ed, ed.deck.pages[r.index]?.id);
			if (open) {
				children.push(open);
				continue;
			}
			const bar = sectionBar(ed, r.name, r.index);
			bar.title = barTitle(ed, r.name, r.index);
			bars.set(`${String(r.index)}|${r.name}`, bar);
			children.push(bar);
			continue;
		}
		let row = st.nodes.get(r.page.id);
		if (!row) {
			row = buildRow(ed, r.page);
			sizeThumb(row.thumb, ed.deck.stage, thumbWidth(ed));
			st.nodes.set(r.page.id, row);
		}
		updateRow(ed, row, r.page, r.index);
		children.push(row.item);
	}
	children.push(st.add);
	st.bars = bars;
	/* A drag in progress keeps its drop line in the list: a slide that has only now been drawn must not take it away. */
	const now = Array.from(ed.layout.pages.children).filter((c) => c !== st.drag?.line);
	if (now.length !== children.length || children.some((c, i) => c !== now[i])) place(ed.layout.pages, children);
	showPicked(ed);
	ed.layout.pages.classList.toggle("dje-master-on", ed.masterEdit);
	if (st.reveal) revealPage(ed);
	st.reveal = false;
	scheduleThumbs(ed);
}

/** The controls of the list. */
export function attachPages(ed: EditorInstance): void {
	const list = ed.layout.pages;
	const control = (e: Event): { role: string; node: HTMLElement } | null => {
		const node = isElement(e.target) ? e.target.closest<HTMLElement>("[data-role]") : null;
		return node && list.contains(node) && node.dataset.role ? { role: node.dataset.role, node } : null;
	};
	const pageOf = (node: HTMLElement): { id: string; index: number } | null => {
		const id = node.closest<HTMLElement>('[data-role="page-item"]')?.dataset.pageId;
		const index = ed.deck.pages.findIndex((p) => p.id === id);
		return id !== undefined && index >= 0 ? { id, index } : null;
	};
	ed.listen(list, "click", (e) => {
		if (ed.pagesState.swallowClick) {
			ed.pagesState.swallowClick = false;
			return;
		}
		const c = control(e);
		if (!c) return;
		const page = pageOf(c.node);
		const was = ed.pageId;
		/* The sorter marks a page or picks several, and has no buttons on the pages. */
		if (sorterOpen(ed)) {
			if (!ed.pagesState.sorter.dragged && !sectionClick(ed, e) && !pickClick(ed, e, page?.id) && page) showPage(ed, page.id);
			return;
		}
		if (c.role === "add-page") addNewPage(ed);
		else if (c.role === "page-duplicate" && page) copyPageAt(ed, page.index);
		else if (c.role === "page-delete" && page) deletePageAt(ed, page.index);
		else if (c.role === "page-item" && page) showPage(ed, page.id);
		else return;
		/* The row of a new page is only made by the draw. */
		if (ed.pageId !== was) ed.pagesState.reveal = true;
		focusPages(ed);
	});
	attachPageDrag(ed);
	attachPageFocus(ed);
	attachSorter(ed, () => drawPages(ed));
	attachRename(ed);
	attachSorterMenu(ed);
}

/** Stops everything the list started: a drag, and drawing thumbnails. */
export function destroyPages(ed: EditorInstance): void {
	const st = ed.pagesState;
	endPageDrag(ed);
	dropReveal(ed);
	stopThumbs(st.queue);
	for (const row of st.nodes.values()) dropThumb(row.thumb);
	st.nodes.clear();
	st.bars.clear();
}

/* The page list: one item per page; pressing one opens that page. Thumbnails, sections, skipped
 * pages, adding, copying, deleting and reordering come with the page list item (K24). */
import { h } from "./dom";
import type { EditorInstance } from "./instance";

/** Redraws the list when the pages, their names or the open page changed since the last time. */
export function drawPages(ed: EditorInstance): void {
	const key = JSON.stringify([ed.pageId, ed.deck.pages.map((p) => [p.id, p.name ?? ""])]);
	if (key === ed.pagesKey) return;
	ed.pagesKey = key;
	ed.layout.pages.replaceChildren(
		...ed.deck.pages.map((p, i) =>
			h(ed.doc, "div", {
				cls: `dje-page-item${p.id === ed.pageId ? " dje-active" : ""}`,
				role: "page-item",
				attrs: { "data-page-id": p.id, "data-active": p.id === ed.pageId ? "true" : "false" },
				text: `${String(i + 1)}  ${p.name || ed.t("頁 {0}", i + 1)}`,
			}),
		),
	);
}

/** One listener for the whole list, so redrawing the items never adds or leaks listeners. */
export function attachPages(ed: EditorInstance): void {
	ed.listen(ed.layout.pages, "click", (e) => {
		const node = e.target instanceof ed.win.Element ? e.target.closest<HTMLElement>('[data-role="page-item"]') : null;
		const id = node?.dataset.pageId;
		if (id !== undefined && ed.layout.pages.contains(node)) ed.openPage(id);
	});
}

/* Where the pages stand in the slide sorter (K94). */
import type { GridPage } from "../core/model/page-grid";
import type { EditorInstance } from "./instance";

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

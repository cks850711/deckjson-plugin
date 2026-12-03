/* "Fit to text" (K15): the selected text box gets exactly the size its text needs, the height for
 * horizontal text and the width for vertical text. It is measured on a hidden copy drawn on the
 * slide (core render/measure.ts). Pressing it again changes nothing and adds no undo step. */
import { VERT_MODES } from "../core/model/constants";
import { fittedRowHeights, isTableEl } from "../core/model/table-structure";
import { fittedSize } from "../core/model/text-props";
import { own } from "../core/model/util";
import { measureTable, measureText } from "../core/render";
import type { EditorInstance } from "./instance";
import { panelTarget } from "./props-tabs";
import { applyBox, formatTarget, sync } from "./text-edit";

const busy = new WeakSet<EditorInstance>();

/** Resizes the selected, unlocked text box to hold its text exactly. One press at a time. */
export async function fitContent(ed: EditorInstance): Promise<void> {
	const el = formatTarget(ed);
	const slide = ed.layout.host.firstElementChild;
	if (!el || el.type !== "text" || el.locked || !(slide instanceof ed.win.HTMLElement) || busy.has(ed)) return;
	busy.add(ed);
	try {
		sync(ed); // what was typed in the open text block counts
		const opts = { idPrefix: ed.idPrefix, lang: ed.envLang, defaults: ed.defaults };
		const measured = await measureText(ed.deck, el, slide, opts);
		if (!measured || ed.isDestroyed()) return;
		const size = fittedSize(!!own(VERT_MODES, el.vert), { w: Number(el.w), h: Number(el.h) }, measured);
		if (size.w === el.w && size.h === el.h) return; // already fits: no step, no redraw
		applyBox(ed, (box) => {
			box.w = size.w;
			box.h = size.h;
		});
	} finally {
		busy.delete(ed);
	}
}

/** "Fit rows" of a table (K19): every row gets the height its content needs plus 10 px, so a row can
 *  get taller or shorter. Rows that already have those heights change nothing: no undo step, no
 *  redraw. The step is recorded from the state before measuring. */
export async function fitTableRows(ed: EditorInstance): Promise<void> {
	const el = panelTarget(ed);
	const slide = ed.layout.host.firstElementChild;
	if (!el || !isTableEl(el) || el.locked || !(slide instanceof ed.win.HTMLElement) || busy.has(ed)) return;
	busy.add(ed);
	try {
		const before = ed.snapshot();
		const opts = { idPrefix: ed.idPrefix, lang: ed.envLang, defaults: ed.defaults };
		const measured = measureTable(ed.deck, el, slide, opts);
		if (!measured || ed.isDestroyed() || measured.length !== el.rowH.length) return;
		const to = fittedRowHeights(measured);
		if (to.every((h, i) => h === el.rowH[i])) return;
		ed.commitUndo(before);
		el.rowH = to;
		await ed.render();
	} finally {
		busy.delete(ed);
	}
}

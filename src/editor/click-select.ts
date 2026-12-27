/* Clicks in text that is being edited (K75). The browser selects the word of a double-click and the paragraph of a
 * triple-click itself, and nothing here gets in its way: the words of a language are its business. But it ends the
 * paragraph at the start of the next one, and in a cell takes the line break along, so that typing over the
 * selection would join the two. That end is taken back when the button is let go, not before: while it is down the
 * browser may still be extending the selection paragraph by paragraph. */
import { paraText } from "../core/model/carry";
import { runsFromCell } from "../core/render/cell-dom";
import { cellSelection, setSel } from "./cell-edit";
import type { EditorInstance } from "./instance";
import { editEl, readSel, setTextSel } from "./text-edit";

function trimText(ed: EditorInstance): void {
	const s = readSel(ed);
	const paras = editEl(ed)?.paras;
	if (!s || !paras || s.p1 <= s.p0 || s.o1 > 0) return;
	const p1 = s.p1 - 1;
	setTextSel(ed, { ...s, p1, o1: paraText(paras, p1).length });
}

function trimCell(ed: EditorInstance): void {
	const ce = ed.cellEdit;
	const s = cellSelection(ed);
	if (!ce?.root || !s || s.o1 <= s.o0) return;
	const text = runsFromCell(ce.root, ce.src).map((r) => r.text).join("");
	if (text[s.o1 - 1] === "\n") setSel(ed, { o0: s.o0, o1: s.o1 - 1 });
}

export function attachClickSelect(ed: EditorInstance): void {
	ed.listen(ed.layout.slide, "mouseup", (e) => {
		/* detail counts the clicks; Chrome goes on selecting paragraphs from the fourth on. */
		if (e.button !== 0 || e.detail < 3) return;
		if (ed.textEdit) trimText(ed);
		else trimCell(ed);
	});
}

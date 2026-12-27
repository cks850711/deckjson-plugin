/* Deleting across the edge of a paragraph (K77): Backspace at its start joins it to the one in front, Delete at its
 * end takes in the one behind. The joined paragraph has the format of the one in front, bullet and alignment
 * included. The browser would do it too, but not always that way round: next to an empty paragraph it keeps the
 * format of the other one, and Backspace at the very start of the block makes it remove the paragraph div.
 * Everything else that is deleted is left to the browser. */
import { paraText } from "../core/model/carry";
import { deleteRange } from "../core/model/runs";
import type { EditorInstance } from "./instance";
import { collapsed, editEl, modelEdit, readSel, type TextEdit } from "./text-edit";

/** beforeinput in the text being edited. */
export function deleteAtEdge(ed: EditorInstance, te: TextEdit, e: InputEvent): void {
	/* By character, by word or by line: at the edge all of them mean the same. */
	const way = /^delete(?:Content|Word|SoftLine|HardLine)(Backward|Forward)$/.exec(e.inputType)?.[1];
	const s = readSel(ed);
	const paras = editEl(ed)?.paras;
	if (!way || te.composing || !e.cancelable || !s || !collapsed(s) || !paras) return;
	const back = way === "Backward";
	if (back ? s.o0 > 0 : s.o0 < paraText(paras, s.p0).length) return;
	e.preventDefault();
	const p0 = back ? s.p0 - 1 : s.p0;
	if (!paras[p0] || !paras[p0 + 1]) return;
	modelEdit(ed, (ps) => deleteRange(ps, { p0, o0: paraText(ps, p0).length, p1: p0 + 1, o1: 0 }));
}

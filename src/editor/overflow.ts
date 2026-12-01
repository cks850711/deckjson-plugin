/* The red frame on a text box whose text does not fit (K15). It is a class on the drawn box, so it
 * is not part of the deck and is never exported; the page is drawn again from scratch every time,
 * which is why it is set after each draw and after each input while the text is edited. Only text
 * boxes are marked, not shapes with text, as in the reference. */
import { overflows } from "../core/model/text-props";
import { VERT_MODES } from "../core/model/constants";
import { own } from "../core/model/util";
import type { EditorInstance } from "./instance";

export const OVERFLOW_CLASS = "dje-overflow";

/** Marks (and unmarks) every text box of the open page by comparing what its text block needs with
 *  the box. Needs layout, so it runs after the slide is drawn. */
export function markOverflow(ed: EditorInstance): void {
	for (const el of ed.elements()) {
		if (el.type !== "text") continue;
		const box = ed.boxOf(el.id);
		const txt = box?.querySelector<HTMLElement>(".txt");
		if (!box || !txt) continue;
		const vertical = !!own(VERT_MODES, el.vert);
		const over = overflows(vertical, { w: txt.scrollWidth, h: txt.scrollHeight }, { w: Number(el.w), h: Number(el.h) });
		box.classList.toggle(OVERFLOW_CLASS, over);
	}
}

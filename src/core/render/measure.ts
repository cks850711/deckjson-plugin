/* Measuring a text box: how big it has to be to hold its text exactly. The box is drawn once more
 * off to the side of the slide, with the measured side left to size itself, and read back. */
import { VERT_MODES } from "../model/constants";
import type { TextElement } from "../model/types";
import { own } from "../model/util";
import type { RenderContext } from "./context";
import { renderEl } from "./element";
import { runMath } from "./math";

/** The size of `e` that holds its text exactly: horizontal text keeps the width and takes the height,
 *  vertical text the reverse. `slide` is the drawn slide: the stylesheet and the font variables are
 *  attached to it, and a copy anywhere else would be set in the default font and come out too
 *  small. The frame counts, since sizes include it. The copy has no `data-id`, so nothing that
 *  looks elements up by id finds it, and is hidden.
 *
 *  Beyond the box itself, the text may stick out of it (a line spacing under the font's own height
 *  lets glyphs overhang the line box); that part counts too, or the box would still show as
 *  overflowing after it was fitted. */
export async function measureTextBox(ctx: RenderContext, e: TextElement, slide: HTMLElement): Promise<{ w: number; h: number }> {
	const vertical = !!own(VERT_MODES, e.vert);
	const box = renderEl(ctx, e, "el");
	box.removeAttribute("data-id");
	box.classList.add("measuring", vertical ? "fitW" : "fitH");
	box.style.removeProperty(vertical ? "width" : "height");
	const txt = box.querySelector<HTMLElement>(".txt");
	slide.appendChild(box);
	try {
		await runMath(ctx);
		const over = (full: number, shown: number): number => Math.max(0, full - shown);
		const w = vertical && txt ? Math.ceil(box.offsetWidth + over(txt.scrollWidth, txt.offsetWidth)) : e.w;
		const h = !vertical && txt ? Math.ceil(box.offsetHeight + over(txt.scrollHeight, txt.offsetHeight)) : e.h;
		return { w, h };
	} finally {
		box.remove();
	}
}

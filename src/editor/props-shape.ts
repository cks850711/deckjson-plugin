/* The colours of a shape, a line or a text box in the panel's content tab (K29 needs the buttons
 * that open the palette; K18 adds line width and style, the gradient switch and the rest of the
 * shape's rows around them). A line has its line colour; a shape or text box has a fill with a
 * "none" button, the colour stops of a gradient it already has, and an outline with a "none" button.
 * Colours are the deck's six upper-case hex digits; "none" is null. */
import { isLineEl } from "../core/model/shapes";
import type { Gradient } from "../core/model/types";
import type { EditorInstance } from "./instance";
import { mutate } from "./props-layout";
import type { ColorRole, PropsState } from "./props-state";
import { colorRow } from "./props-tabs";
import { button, type Builder } from "./props-widgets";
import type { Editable } from "./text-edit";

type Colored = { fill?: string | null; lineColor?: string | null; grad?: Gradient };
const colored = (el: Editable): Colored => el as Colored;

/** The colour a stop shows when it was written without one (the reference writes white). */
const STOP_DEFAULT = "FFFFFF";

const noneButton = (b: Builder, role: string, off: (el: Editable) => boolean): HTMLElement => button(b, { role, title: "無", text: b.ed.t("無"), on: (_s, el) => off(el) });

/** The rows of colours in the content tab of a shape, a line or a text box. */
export function shapeRows(b: Builder, st: PropsState, el: Editable): HTMLElement[] {
	if (isLineEl(el)) return colorRow(b, st, "line-color", "線色", "線色", (_s, e) => colored(e).lineColor ?? undefined);
	const out = colorRow(b, st, "fill-color", "底色", "底色", (_s, e) => colored(e).fill ?? undefined, [noneButton(b, "fill-none", (e) => colored(e).fill == null)]);
	(colored(el).grad?.stops ?? []).forEach((stop, i) => {
		out.push(...colorRow(b, st, "grad-stop-color", ["色標 {0}", i + 1], "色標", (_s, e) => colored(e).grad?.stops[i]?.color, [], i));
	});
	out.push(...colorRow(b, st, "line-color", "框線", "框線", (_s, e) => colored(e).lineColor ?? undefined, [noneButton(b, "line-none", (e) => colored(e).lineColor == null)]));
	return out;
}

/** Writes a colour to the field the palette was open for; `hex` is undefined for "none". */
export function setShapeColor(ed: EditorInstance, role: ColorRole, hex: string | undefined, index = 0): void {
	mutate(ed, (el) => {
		const c = colored(el);
		if (role === "fill-color") c.fill = hex ?? null;
		else if (role === "line-color") c.lineColor = hex ?? null;
		else if (role === "grad-stop-color") {
			const stop = c.grad?.stops[index];
			if (stop) stop.color = hex ?? STOP_DEFAULT;
		}
	});
}

/** What the "none" buttons do; false for any other role. */
export function shapePressed(ed: EditorInstance, role: string): boolean {
	if (role === "fill-none") setShapeColor(ed, "fill-color", undefined);
	else if (role === "line-none") setShapeColor(ed, "line-color", undefined);
	else return false;
	return true;
}

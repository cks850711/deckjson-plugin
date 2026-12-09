/* The rows of a shape, a line or a text box in the panel's content tab (K18; K29 needs the buttons
 * that open the palette). A line has its colour, width, style and arrows. A shape or text box has a
 * fill with a "none" button, the gradient (props-grad.ts), an outline with a "none" button, the
 * outline's style when it has a colour, and for a shape with yellow dots their sliders
 * (props-adj.ts). Colours are the deck's six upper-case hex digits; "none" is null. */
import { isLineEl } from "../core/model/shapes";
import type { Gradient } from "../core/model/types";
import type { EditorInstance } from "./instance";
import { geomPressed, geometryRows, isCustGeom } from "./geom-props";
import { adjRows } from "./props-adj";
import { GRAD_CHANGES, gradPressed, gradRows } from "./props-grad";
import { LINE_CHANGES, dashRow, lineRows } from "./props-line";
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

/** The rows of the content tab of a shape, a line or a text box (after the text rows, if any). */
export function shapeRows(b: Builder, st: PropsState, el: Editable): HTMLElement[] {
	if (isLineEl(el)) return [...colorRow(b, st, "line-color", "線色", "線色", (_s, e) => colored(e).lineColor ?? undefined), ...lineRows(b), ...geometryRows(b, el, adjRows(b, el))];
	const out = colorRow(b, st, "fill-color", "底色", "底色", (_s, e) => colored(e).fill ?? undefined, [noneButton(b, "fill-none", (e) => colored(e).fill == null)]);
	out.push(...gradRows(b, st, el));
	out.push(...colorRow(b, st, "line-color", "框線", "框線", (_s, e) => colored(e).lineColor ?? undefined, [noneButton(b, "line-none", (e) => colored(e).lineColor == null)]));
	if (colored(el).lineColor != null) out.push(dashRow(b));
	out.push(...geometryRows(b, el, adjRows(b, el)));
	return out;
}

/** What decides which rows the content tab has beyond the element itself, for the panel's key. */
export function shapeKey(el: Editable): string {
	const c = colored(el);
	return `${c.grad?.type ?? ""}:${String(c.grad?.stops.length ?? -1)}:${String(c.lineColor != null)}:${String(isCustGeom(el))}`;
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

/** What the "none" buttons and the gradient's buttons do; false for any other role. */
export function shapePressed(ed: EditorInstance, role: string, node: HTMLElement): boolean {
	if (role === "fill-none") setShapeColor(ed, "fill-color", undefined);
	else if (role === "line-none") setShapeColor(ed, "line-color", undefined);
	else if (!geomPressed(ed, role)) return gradPressed(ed, role, node);
	return true;
}

/** What the fields of the shape rows do when they are changed, by role. */
export const SHAPE_CHANGES: ReadonlyMap<string, (ed: EditorInstance, node: HTMLInputElement | HTMLSelectElement) => void> = new Map([...GRAD_CHANGES, ...LINE_CHANGES]);

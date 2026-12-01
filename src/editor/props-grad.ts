/* The gradient rows of the content tab (K18): the switch, linear or radial, the angle of a linear
 * one, and 2 to 6 stops, each with its colour, position and a delete button. The first stop's colour
 * button opens the palette like any other (props-tabs.ts colorRow). */
import { GRAD_MAX } from "../core/model/constants";
import { SHAPE_FIELDS, addStop, gradAngle, moveStop, newGradient, removeStop } from "../core/model/shape-props";
import { fieldValue } from "../core/model/text-props";
import type { Gradient } from "../core/model/types";
import type { EditorInstance } from "./instance";
import { mutate } from "./props-layout";
import type { PropsState } from "./props-state";
import { colorRow, fieldRow } from "./props-tabs";
import { button, checkField, numberField, row, unit, type Builder } from "./props-widgets";
import type { Editable } from "./text-edit";

type Painted = { fill?: string | null; grad?: Gradient };
const gradOf = (el: Editable): Gradient | undefined => (el as Painted).grad;

function posField(b: Builder, i: number): HTMLInputElement {
	return numberField(b, "grad-stop-pos", "位置（%）", SHAPE_FIELDS.stopPos, (_s, el) => gradOf(el)?.stops[i]?.pos ?? 0, { "data-index": String(i) });
}

function stopRows(b: Builder, st: PropsState, g: Gradient): HTMLElement[] {
	return g.stops.flatMap((_stop, i) => {
		const extra = [posField(b, i), unit(b, "%")];
		if (g.stops.length > 2) extra.push(button(b, { role: "grad-stop-delete", title: "刪除此色標", text: "×", attrs: { "data-index": String(i) } }));
		return colorRow(b, st, "grad-stop-color", ["色標 {0}", i + 1], "色標", (_s, e) => gradOf(e)?.stops[i]?.color, extra, i);
	});
}

/** The rows that go under the fill: the switch, and when the shape has a gradient, the rest. */
export function gradRows(b: Builder, st: PropsState, el: Editable): HTMLElement[] {
	const out = [row(b, null, checkField(b, "grad-toggle", "漸層填色", (_s, e) => !!gradOf(e)))];
	const g = gradOf(el);
	if (!g) return out;
	const type = (value: "linear" | "radial", label: string): HTMLElement => button(b, { role: "grad-type", title: label, text: b.ed.t(label), attrs: { "data-type": value }, on: (_s, e) => gradOf(e)?.type === value });
	out.push(row(b, null, type("linear", "線性"), type("radial", "放射狀")));
	if (g.type === "linear") out.push(fieldRow(b, "漸層角度", numberField(b, "grad-angle", "漸層角度", SHAPE_FIELDS.gradAngle, (_s, e) => gradOf(e)?.angle ?? 0), "°"));
	out.push(...stopRows(b, st, g));
	if (g.stops.length < GRAD_MAX) out.push(row(b, null, button(b, { role: "grad-stop-add", title: "＋ 加色標", text: b.ed.t("＋ 加色標") })));
	return out;
}

const withGrad = (ed: EditorInstance, fn: (g: Gradient) => void): void =>
	mutate(ed, (el) => {
		const g = gradOf(el);
		if (g) fn(g);
	});

const indexOf = (node: HTMLElement): number => Number(node.dataset.index ?? -1);

/** What the gradient's buttons do; false for any other role. */
export function gradPressed(ed: EditorInstance, role: string, node: HTMLElement): boolean {
	if (role === "grad-type" && (node.dataset.type === "linear" || node.dataset.type === "radial")) {
		const type = node.dataset.type;
		withGrad(ed, (g) => void (g.type = type));
	} else if (role === "grad-stop-add") withGrad(ed, (g) => void addStop(g));
	else if (role === "grad-stop-delete") withGrad(ed, (g) => void removeStop(g, indexOf(node)));
	else return false;
	return true;
}

type Change = (ed: EditorInstance, node: HTMLInputElement | HTMLSelectElement) => void;

/** What the gradient's fields and switch do when they are changed, by role. */
export const GRAD_CHANGES: ReadonlyMap<string, Change> = new Map<string, Change>([
	["grad-toggle", (ed, n) => {
		const on = (n as HTMLInputElement).checked;
		mutate(ed, (el) => {
			const e = el as Painted;
			if (on) e.grad = newGradient(e.fill);
			else delete e.grad;
		});
	}],
	["grad-angle", (ed, n) => withGrad(ed, (g) => void (g.angle = gradAngle(fieldValue(n.value, SHAPE_FIELDS.gradAngle))))],
	["grad-stop-pos", (ed, n) => withGrad(ed, (g) => moveStop(g, indexOf(n), fieldValue(n.value, SHAPE_FIELDS.stopPos)))],
]);

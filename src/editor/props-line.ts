/* The line rows of the content tab (K18): the style list of a shape's or text box's outline and of a
 * line, and for a line also its width and its arrowheads. The colours are in props-shape.ts. */
import { DASH_KINDS, dashKind } from "../core/model/constants";
import { ARROW_CHOICES, SHAPE_FIELDS, arrowChoice, setArrowChoice, type ArrowChoice } from "../core/model/shape-props";
import { fieldValue } from "../core/model/text-props";
import type { EditorInstance } from "./instance";
import { mutate } from "./props-layout";
import { fieldRow } from "./props-tabs";
import { numberField, row, selectField, type Builder } from "./props-widgets";
import type { Editable } from "./text-edit";

type Stroked = { linePt?: number; dash?: string; shape?: unknown; arrowBegin?: true };
const stroked = (el: Editable): Stroked => el as Stroked;

const DASH_NAMES: Readonly<Record<string, string>> = { solid: "實線", sysDot: "點線", dash: "虛線", lgDash: "長虛線", dashDot: "點虛線", lgDashDot: "長點虛" };
const ARROW_NAMES: Readonly<Record<ArrowChoice, string>> = { none: "無", begin: "前端", end: "後端", both: "兩端" };

export const dashRow = (b: Builder): HTMLElement => row(b, "線型", selectField(b, "dash-style", DASH_KINDS.map((d): [string, string] => [d.key, DASH_NAMES[d.key] ?? d.key]), (_s, el) => dashKind(stroked(el)).key));

/** Width and arrows of a line; its style list comes with them. */
export function lineRows(b: Builder): HTMLElement[] {
	return [
		fieldRow(b, "線寬", numberField(b, "line-width", "線寬", SHAPE_FIELDS.lineWidth, (_s, el) => stroked(el).linePt || 1.5), "pt"),
		dashRow(b),
		row(b, "箭頭", selectField(b, "line-arrow", ARROW_CHOICES.map((c): [string, string] => [c, ARROW_NAMES[c]]), (_s, el) => arrowChoice(stroked(el)))),
	];
}

type Change = (ed: EditorInstance, node: HTMLInputElement | HTMLSelectElement) => void;

/** What the line fields do when they are changed, by role. */
export const LINE_CHANGES: ReadonlyMap<string, Change> = new Map<string, Change>([
	["line-width", (ed, n) => mutate(ed, (el) => void (stroked(el).linePt = fieldValue(n.value, SHAPE_FIELDS.lineWidth)))],
	["dash-style", (ed, n) => mutate(ed, (el) => {
		if (DASH_KINDS.some((d) => d.key === n.value && d.key !== "solid")) stroked(el).dash = n.value;
		else delete stroked(el).dash;
	})],
	["line-arrow", (ed, n) => {
		const choice = ARROW_CHOICES.find((c) => c === n.value);
		if (choice) mutate(ed, (el) => setArrowChoice(stroked(el), choice));
	}],
]);

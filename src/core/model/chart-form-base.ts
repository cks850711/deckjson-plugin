/* What the visual page of the chart window is made of (C02): sections of rows, a row being fields,
 * hints and the name of a series or slice; each field says what it shows and what writing it does to
 * the option. Texts are Chinese source texts with `{0}` places (the editor translates them), and the
 * window's keys are made from them. The builders here are small; chart-form-top.ts and
 * chart-form-rest.ts put the sections together. */
import { nvHex } from "../export/native-chart";
import type { Text } from "./chart-edit";
import { isObj, own, type Rec } from "./util";

export type { Text } from "./chart-edit";

/** The name of a series or a slice as the person wrote it: shown as it is, never translated. */
export interface Raw {
	readonly raw: string;
}

/** What the window needs from the language and the element to build the page. */
export interface ChartFormCtx {
	/** The chart is set to export as a native chart (and can). */
	nat: boolean;
	/** The stack name written when stacking is switched on (it is data, so it follows the language). */
	stack: string;
	/** The name of a slice that has none. */
	item: (n: number) => string;
	/** The diameter of the largest bubble in a new bubble chart. */
	bubble?: (op: Rec) => number | undefined;
}

interface Common {
	name: Text;
	/** Only the picture has the setting; a native chart does not. */
	png: boolean;
	off: boolean;
	/** Why the field is off: its tooltip while it is. */
	reason: Text | null;
	/** The tooltip while it is on. */
	tip: Text | null;
	/** Whether the window is drawn again after the field changes (the reference does it for ticks, lists and colours only). */
	redraw: boolean;
}

export interface CheckField extends Common {
	type: "check";
	value: boolean;
	write(op: Rec, v: boolean): void;
}
export interface NumberField extends Common {
	type: "number";
	/** What the box shows: the number as text, empty for none. */
	shown: string;
	min?: number;
	max?: number;
	step?: number;
	unit?: string;
	placeholder?: Text;
	width: number;
	/** `undefined` removes the setting. */
	write(op: Rec, v: number | undefined): void;
}
export interface TextField extends Common {
	type: "text";
	value: string;
	width: number;
	write(op: Rec, v: string): void;
}
export interface SelectField extends Common {
	type: "select";
	value: string;
	options: readonly (readonly [string, Text])[];
	write(op: Rec, v: string): void;
	/** The question to ask before `v` is chosen, or null when nothing needs asking. */
	ask?: (op: Rec, v: string) => Text | null;
}
export interface ColorField extends Common {
	type: "color";
	/** Six upper-case hex digits. */
	value: string;
	/** Its name is shown beside it. Without this it is about the field or the name just before it. */
	labelled?: boolean;
	write(op: Rec, hex: string): void;
}
export type Field = CheckField | NumberField | TextField | SelectField | ColorField;

export interface Hint {
	type: "hint";
	text: Text;
}
export interface RowName {
	type: "rowname";
	name: Text | Raw;
}
export type Item = Field | Hint | RowName;

/** A part of a note: a text, bold text, code, or a mark: a line break or the "PNG only" tag. */
export type NotePart = Text | { b: Text } | { code: string } | { mark: "br" | "png" };
export interface Note {
	/** `lock` explains what is locked; `note` is the general text. */
	cls: "note" | "lock";
	parts: NotePart[];
}

export interface Section {
	title: Text;
	rows: Item[][];
	notes: Note[];
}
export interface ChartForm {
	sections: Section[];
}

/** The Chinese source of a text with its places filled, as the reference shows it; the keys of the fields are made of it. */
export function fillText(t: Text | Raw): string {
	if (typeof t === "string") return t;
	if ("raw" in t) return t.raw;
	const [src, ...args] = t;
	return src.replace(/\{(\d+)\}/g, (m, i: string) => {
		const a = args[Number(i)];
		return a === undefined ? m : typeof a === "object" ? fillText(a) : String(a);
	});
}

/** Every source text a text is made of (itself and the texts inside its places), for checking the language packs. */
export function textSources(t: Text): string[] {
	if (typeof t === "string") return [t];
	return [t[0], ...t.slice(1).flatMap((a) => (typeof a === "object" ? textSources(a) : []))];
}

/** Reads `o.a.b` as far as it goes; undefined when a step is not an object or has no such key. */
export function get(o: unknown, path: string): unknown {
	let v: unknown = o;
	for (const k of path.split(".")) {
		if (!isObj(v)) return undefined;
		v = own(v, k);
	}
	return v;
}

/** A colour of the option as six digits, or `d` when it is none. */
export const hexOf = (v: unknown, d: string): string => nvHex(v) ?? d;

const shownNumber = (v: unknown): string => ((typeof v === "number" && !Number.isNaN(v)) || typeof v === "string" ? String(v) : "");

interface Opt {
	/** Switches the field off and says why. */
	lock?: Text;
	/** Switches the field off without a reason. */
	disabled?: boolean;
	tip?: Text;
	png?: boolean;
}

const common = (name: Text, redraw: boolean, o: Opt): Common => ({ name, redraw, png: !!o.png, off: !!o.lock || !!o.disabled, reason: o.lock ?? null, tip: o.tip ?? null });

export const checkF = (name: Text, value: boolean, write: (op: Rec, v: boolean) => void, o: Opt = {}): CheckField => ({ ...common(name, true, o), type: "check", value, write });

export const selectF = (value: string, options: readonly (readonly [string, Text])[], write: (op: Rec, v: string) => void, o: Opt & { ask?: SelectField["ask"] } = {}): SelectField => ({
	...common("", true, o),
	type: "select",
	value,
	options,
	write,
	...(o.ask ? { ask: o.ask } : {}),
});

export const colorF = (title: Text, value: string, write: (op: Rec, hex: string) => void, o: { labelled?: boolean } = {}): ColorField => ({ ...common(title, true, {}), type: "color", value, write, ...(o.labelled ? { labelled: true } : {}) });

export const textF = (name: Text, value: string, write: (op: Rec, v: string) => void, width = 120): TextField => ({ ...common(name, false, {}), type: "text", value, width, write });

interface NumOpt extends Opt {
	min?: number;
	max?: number;
	step?: number;
	unit?: string;
	placeholder?: Text;
	width?: number;
}

export function numberF(name: Text, value: unknown, write: (op: Rec, v: number | undefined) => void, o: NumOpt = {}): NumberField {
	return {
		...common(name, false, o),
		type: "number",
		shown: shownNumber(value),
		width: o.width ?? 64,
		...(o.min !== undefined ? { min: o.min } : {}),
		...(o.max !== undefined ? { max: o.max } : {}),
		...(o.step !== undefined ? { step: o.step } : {}),
		...(o.unit !== undefined ? { unit: o.unit } : {}),
		...(o.placeholder !== undefined ? { placeholder: o.placeholder } : {}),
		write,
	};
}

export const hint = (text: Text): Hint => ({ type: "hint", text });
export const rowName = (name: Text | Raw): RowName => ({ type: "rowname", name });
export const section = (title: Text, rows: Item[][], notes: Note[] = []): Section => ({ title, rows, notes });

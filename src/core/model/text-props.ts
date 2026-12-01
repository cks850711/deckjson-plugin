/* The rules of the text property panel (K15), free of the DOM: what a typed number becomes, how a
 * format button changes a run, how list buttons change a paragraph, and when a box overflows or
 * has been fitted to its text. The editor only wires them to controls. */
import { runOpt } from "./runs";
import type { Bullet, Glow, Run, TextOutline } from "./types";

/** The limits of one numeric field. A field without `min` or `max` is not clamped on that side. */
export interface NumSpec {
	readonly min?: number;
	readonly max?: number;
	readonly step: number;
}

/* Limits as in the reference implementation. Font size and line spacing have none there (the
   `min` and `max` it writes on those fields are only hints), so they are not clamped here either. */
export const NUM_FIELDS = {
	inset: { min: 0, max: 72, step: 1 },
	charSpacing: { min: -5, max: 30, step: 0.5 },
	spaceBefore: { min: 0, max: 72, step: 1 },
	spaceAfter: { min: 0, max: 72, step: 1 },
	outlineWidth: { min: 0.25, max: 8, step: 0.25 },
	glowSize: { min: 1, max: 50, step: 1 },
	lineSpacing: { step: 0.05 },
	/* The shadow of an element (K16), in pt, degrees and percent. */
	shadowBlur: { min: 0, max: 100, step: 1 },
	shadowOffset: { min: 0, max: 100, step: 1 },
	shadowAngle: { min: 0, max: 359, step: 15 },
	shadowOpacity: { min: 0, max: 100, step: 5 },
} as const satisfies Record<string, NumSpec>;

/** The number a numeric field gives to the deck: text that is not a number counts as 0, then the
 *  limits apply (so an empty outline width becomes the smallest width, not "no outline"). */
export function fieldValue(text: string, spec: NumSpec): number {
	let v = parseFloat(text);
	if (!Number.isFinite(v)) v = 0;
	if (spec.min !== undefined) v = Math.max(spec.min, v);
	if (spec.max !== undefined) v = Math.min(spec.max, v);
	return v;
}

/** The line spacing of the default (1.2 times the font size): not written to the deck. */
export const DEFAULT_LINE_SPACING = 1.2;

/** Line spacing typed in the panel: the multiple to write, or undefined to remove the setting
 *  (nothing, 0 and a negative number are not a spacing; neither is the default itself). */
export function lineSpacingValue(text: string): number | undefined {
	const v = parseFloat(text);
	return Number.isFinite(v) && v > 0 && Math.abs(v - DEFAULT_LINE_SPACING) > 1e-6 ? v : undefined;
}

/** A font name typed in the panel: empty means "follow the deck's fonts". */
export const fontFaceValue = (text: string): string | undefined => text.trim() || undefined;

/** What switching outline or glow on writes (as the reference implementation does). */
export const OUTLINE_DEFAULT: Readonly<TextOutline> = { size: 1, color: "FFFFFF" };
export const GLOW_DEFAULT: Readonly<Glow> = { size: 8, color: "FFFF00", opacity: 0.6 };

/** Superscript or subscript on or off. The two exclude each other: switching one on takes the
 *  other off, and off removes only its own key (the deck keeps no `false` keys). */
export function supSub(kind: "sup" | "sub", on: boolean): (run: Run) => void {
	const other = kind === "sup" ? "sub" : "sup";
	return (r) => {
		if (!on) {
			delete r[kind];
			return;
		}
		delete r[other];
		r[kind] = true;
	};
}

/** The buttons of the panel that switch one run style on or off. */
export type ToggleKind = "bold" | "italic" | "underline" | "strike" | "sup" | "sub";

/** The run change of a toggle button turned `on` (or off). */
export function toggleRun(kind: ToggleKind, on: boolean): (run: Run) => void {
	if (kind === "bold" || kind === "italic") {
		return (r) => {
			r[kind] = on;
		};
	}
	if (kind === "underline" || kind === "strike") return runOpt(kind, on || undefined);
	return supSub(kind, on);
}

export const MAX_BULLET_LEVEL = 8;

/** The bullet a list button gives a paragraph: none removes it; the others keep the indent level
 *  of the bullet the panel shows. */
export function bulletOf(type: "none" | "bullet" | "number", shown: Bullet | undefined): Bullet | undefined {
	return type === "none" ? undefined : { type, level: shown?.level || 0 };
}

/** The shown bullet one indent level deeper ("in") or shallower ("out"), within 0 to 8. */
export function shiftBullet(shown: Bullet, dir: "in" | "out"): Bullet {
	const level = shown.level | 0;
	return { ...shown, level: dir === "in" ? Math.min(MAX_BULLET_LEVEL, level + 1) : Math.max(0, level - 1) };
}

/** Text that does not fit its box, as the canvas marks it: the content is more than 2 px taller than
 *  the box (wider, for vertical text, which grows sideways). */
export function overflows(vertical: boolean, content: { w: number; h: number }, box: { w: number; h: number }): boolean {
	return vertical ? content.w > box.w + 2 : content.h > box.h + 2;
}

/** The box size that holds the text exactly: horizontal text keeps the width and takes the height,
 *  vertical text the reverse. Never smaller than 4 px. */
export function fittedSize(vertical: boolean, box: { w: number; h: number }, measured: { w: number; h: number }): { w: number; h: number } {
	return vertical ? { w: Math.max(4, measured.w), h: box.h } : { w: box.w, h: Math.max(4, measured.h) };
}

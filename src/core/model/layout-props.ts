/* The rules of the properties every element has in the panel (K16), free of the DOM: the unit a
 * position or size is shown in, what typing a width or height does to each kind of element, the
 * scale slider's stops, angles, opacity, the object-level link and the native shadow. The editor
 * only wires them to controls. */
import { SHADOW_DEF } from "./constants";
import { dimFactor } from "./image";
import { scaleElements, type ElementPatch, type ResizableElement } from "./resize";
import { scaleChartOption } from "./scale-content";
import { isLineEl } from "./shapes";
import { fieldValue, NUM_FIELDS } from "./text-props";
import type { ElementLink, PageElement, Shadow } from "./types";

/** Pixels per centimetre: a slide pixel is 1/96 inch. */
export const PX2CM = 2.54 / 96;

export type DimUnit = "px" | "pt" | "cm";
export const DIM_UNITS: readonly DimUnit[] = ["px", "pt", "cm"];
export const isDimUnit = (v: unknown): v is DimUnit => DIM_UNITS.includes(v as DimUnit);

interface UnitSpec {
	/** Pixels to the number shown. */
	to(px: number): number;
	/** The number typed to pixels. */
	from(v: number): number;
	/** Decimals shown. */
	dp: number;
	/** Step of the arrow keys in the field. */
	step: number;
}

const UNITS: Readonly<Record<DimUnit, UnitSpec>> = {
	px: { to: (px) => Math.round(px), from: (v) => v, dp: 0, step: 1 },
	pt: { to: (px) => (px * 72) / 96, from: (v) => (v * 96) / 72, dp: 1, step: 0.5 },
	cm: { to: (px) => px * PX2CM, from: (v) => v / PX2CM, dp: 2, step: 0.05 },
};

/** A length in pixels as the field shows it: px whole, pt to 1 decimal, cm to 2. */
export const dimText = (px: number, unit: DimUnit): string => UNITS[unit].to(px).toFixed(UNITS[unit].dp);

/** What a field holds, in pixels; text that is not a number counts as 0. */
export const dimPx = (text: string, unit: DimUnit): number => UNITS[unit].from(parseFloat(text) || 0);

export const dimStep = (unit: DimUnit): number => UNITS[unit].step;

/** Where the stops of the scale slider are, and how close counts as on one. */
export const SCALE_STOPS: readonly number[] = [0.5, 0.8, 1, 1.2, 1.5];
export const SCALE_RANGE = { min: 0.1, max: 2, step: 0.01 } as const;
const STOP_PULL = 0.03;

/** The slider value, pulled onto a stop when it is within 0.03 of one (the "click" of the slider). */
export function snapScale(v: number): number {
	return SCALE_STOPS.find((s) => Math.abs(v - s) < STOP_PULL) ?? v;
}

export const scaleText = (v: number): string => `${v.toFixed(2)}×`;

/** An angle typed in the panel, as 0 up to (not including) 360; not a number counts as 0. */
export const angleValue = (text: string): number => (((parseFloat(text) || 0) % 360) + 360) % 360;

/** The angle after the "clockwise 90 degrees" button. */
export const quarterTurn = (rot: unknown): number => ((Number(rot) || 0) + 90) % 360;

/** The opacity the slider shows: 100 when the element has no setting. */
export const opacityOf = (el: object): number => {
	const v = (el as { opacity?: unknown }).opacity;
	return typeof v === "number" ? v : 100;
};

/** The opacity all of `els` have; null when they differ. */
export function sharedOpacity(els: readonly object[]): number | null {
	const [first = 100, ...rest] = els.map(opacityOf);
	return rest.every((v) => v === first) ? first : null;
}

/** The opacity to keep: 100 and above is "no setting" and is not written. */
export const opacityValue = (v: number): number | undefined => (v >= 100 ? undefined : v);

/** The link as the field shows it: the address, or "#" and the page number. */
export function linkText(link: ElementLink | undefined): string {
	if (!link) return "";
	return link.url || (link.slide !== undefined ? `#${String(link.slide)}` : "");
}

/** The link a typed text makes: "#3" goes to page 3 (at least 1), anything else is an address,
 *  nothing removes the link. A tooltip already there is kept. */
export function parseLink(text: string, tooltip?: string): ElementLink | undefined {
	const v = text.trim();
	if (!v) return undefined;
	const link: ElementLink = v.startsWith("#") ? { slide: Math.max(1, Math.round(+v.slice(1)) || 1) } : { url: v };
	if (tooltip) link.tooltip = tooltip;
	return link;
}

export type ShadowKey = "blur" | "offset" | "angle" | "opacity";
const SHADOW_FIELDS = { blur: NUM_FIELDS.shadowBlur, offset: NUM_FIELDS.shadowOffset, angle: NUM_FIELDS.shadowAngle, opacity: NUM_FIELDS.shadowOpacity } as const;

/** What a shadow field gives the deck, limited to its range: the opacity field is a percentage and
 *  the deck keeps 0 to 1, the direction is a whole number of degrees. */
export function shadowValue(key: ShadowKey, text: string): number {
	const v = fieldValue(text, SHADOW_FIELDS[key]);
	if (key === "angle") return Math.round(v) % 360;
	return key === "opacity" ? v / 100 : v;
}

/** The shadow the switch writes: the native default. */
export const newShadow = (): Shadow => ({ ...SHADOW_DEF });

/** What each kind of element shows in its panel, as the reference does: only a picture, a
 *  plain-looking shape and a chart have a link, a line and a table have no shadow, a line has no
 *  angle or flip, a picture and a line have no ratio lock or font sync. */
export interface LayoutKind {
	rotate: boolean;
	lock: boolean;
	link: boolean;
	shadow: boolean;
}

export function layoutKind(el: PageElement): LayoutKind {
	const line = isLineEl(el);
	const t = el.type;
	return {
		rotate: t === "image" || (t === "shape" && !line),
		lock: t !== "image" && !line,
		link: t === "shape" || t === "image" || t === "chart",
		shadow: t !== "table" && !line,
	};
}

/** The kinds of element the panel has a layout page for. */
export const PANEL_TYPES: readonly string[] = ["text", "shape", "image", "table", "chart", "video"];

export interface DimOptions {
	ratioLock: boolean;
	fontSync: boolean;
}

const nums = (v: unknown): number[] => (Array.isArray(v) ? v.map(Number) : []);

/** What typing one side of an element's size changes (`size` is the size as drawn, a table's drawn
 *  height). A picture and an element with the ratio lock on are scaled about the top-left corner
 *  with both sides, and the font size when it is synced; otherwise only that side changes: a
 *  table's columns or rows by the same factor, a chart's drawing layer with the box. Null when the
 *  current or typed size is not a positive number. */
export function dimPatch(el: ResizableElement, isWidth: boolean, px: number, size: { w: number; h: number }, opts: DimOptions): ElementPatch | null {
	const f = dimFactor(isWidth ? size.w : size.h, px);
	if (f === null) return null;
	if (el.type === "image" || opts.ratioLock) return scaleElements([el], { x: Number(el.x), y: Number(el.y) }, f, f, opts.fontSync)[0]?.patch ?? null;
	if (el.type === "table") {
		return isWidth ? { colW: nums(el.colW).map((w) => Math.max(16, Math.round(w * f))) } : { rowH: nums(el.rowH).map((h) => Math.max(12, Math.round(h * f))) };
	}
	const patch: ElementPatch = isWidth ? { w: Math.max(8, Math.round(px)) } : { h: Math.max(4, Math.round(px)) };
	const ow = Number(el.w);
	const oh = Number(el.h);
	const option = scaleChartOption(el.option, (Number(patch.w ?? ow)) / ow, (Number(patch.h ?? oh)) / oh);
	if (option !== undefined) patch.option = option;
	return patch;
}

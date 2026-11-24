/* Units, defaults and limits shared by normalization, rendering and export. The stage size is not a
 * constant: it is deck data (deck.stage), so everything that depends on it takes the deck or the
 * size as a parameter. 1 px = 1/96 inch = 9525 EMU. */
import type { DateSettings, Deck, PageNumberSettings, Shadow, StageSize } from "./types";
import { own } from "./util";

export const PX2CM = 2.54 / 96;
export const pt2px = (pt: number): number => (pt * 96) / 72;
export const px2in = (px: number): number => px / 96;
export const px2emu = (px: number): number => Math.round(px * 9525);

/** The stage size used when a deck does not say otherwise. */
export const DEFAULT_STAGE: Readonly<StageSize> = { w: 1280, h: 720 };

export interface StagePreset {
	readonly key: string;
	readonly w: number;
	readonly h: number;
	/** OOXML sldSz type; non-standard ratios have none. */
	readonly type: string;
}

export const STAGE_PRESETS: readonly StagePreset[] = [
	{ key: "16x9", w: 1280, h: 720, type: "screen16x9" },
	{ key: "4x3", w: 960, h: 720, type: "screen4x3" },
	{ key: "16x10", w: 1152, h: 720, type: "screen16x10" },
];

export function stagePresetOf(w: number, h: number): StagePreset | null {
	return STAGE_PRESETS.find((p) => p.w === w && p.h === h) ?? null;
}

/* Footer placeholders (slide number and date) share one geometry along the bottom edge, like
   PowerPoint's date / footer / number row. The defaults put the date bottom-left and the number
   bottom-right so the two never overlap out of the box. */
export const PAGENUM_DEF: Readonly<PageNumberSettings> = { pos: "br", sizePt: 10, color: "888888" };
export const DATE_DEF: Readonly<DateSettings> = { pos: "bl", sizePt: 10, color: "888888", fmt: "auto" };
/** `gap` is the margin above the bottom edge. */
export const PAGENUM_SIZE = { w: 160, h: 24, m: 24, gap: 18 } as const;

export interface FooterBox {
	x: number;
	y: number;
	w: number;
	h: number;
	align: string;
	sizePt: number;
	color: string;
}

const FOOTER_ALIGN: Readonly<Record<string, string>> = { bl: "left", bc: "center", br: "right" };

export function hfBox(p: Partial<PageNumberSettings>, def: Readonly<PageNumberSettings>, stage: Readonly<StageSize>): FooterBox {
	const { w, h, m, gap } = PAGENUM_SIZE;
	const pos = p.pos || def.pos;
	const y = stage.h - h - gap;
	const x = pos === "bl" ? m : pos === "bc" ? Math.round((stage.w - w) / 2) : stage.w - m - w;
	return { x, y, w, h, align: own(FOOTER_ALIGN, pos) ?? "right", sizePt: p.sizePt || def.sizePt, color: p.color || def.color };
}

export function pageNumBox(deck: Pick<Deck, "pageNum" | "stage">): FooterBox {
	return hfBox(deck.pageNum ?? PAGENUM_DEF, PAGENUM_DEF, deck.stage);
}

export function dateBox(deck: Pick<Deck, "date" | "stage">): FooterBox {
	return hfBox(deck.date ?? DATE_DEF, DATE_DEF, deck.stage);
}

/* The date text. In "auto" mode PowerPoint shows a datetime field formatted by the locale of the
   computer that opens the file; this is only the preview and the cached value, so it follows
   deck.lang and matches most of the time. The caller passes the clock. */
export function dateText(deck: Pick<Deck, "date" | "lang">, now: Date, fallbackLang: string): string {
	const d = deck.date ?? DATE_DEF;
	if (d.fmt === "fixed") return String(d.text || "").trim();
	try {
		return now.toLocaleDateString(deck.lang || fallbackLang);
	} catch {
		return now.toLocaleDateString();
	}
}

/** Fonts used when neither the deck nor the environment says otherwise. `ea` is environment
 *  dependent (the first installed CJK font); the shell passes the real one to normalizeDeck(). */
export const FALLBACK_FONTS = { ea: "Noto Sans CJK TC", latin: "Arial", tableLatin: "Arial" } as const;
export const FALLBACK_LANG = "en-US";

/* Native PowerPoint outer shadow (<a:outerShdw>). Only outer: the export library writes an invalid
   closing tag for inner shadows. */
export const SHADOW_DEF: Readonly<Shadow> = { blur: 8, offset: 4, angle: 270, color: "808080", opacity: 0.5 };
/** Gradient stop limit. PowerPoint has none; this only keeps hand-edited JSON from flooding the panel. */
export const GRAD_MAX = 6;
/** The visible area of a cropped image may grow to at most 3x the original (beyond is just padding). */
export const CROP_MAX = 3;

/* Page transitions. Morph is written as mc:AlternateContent (PowerPoint 2019+) with a fade
   fallback; it pairs shapes across slides by name, and the shape name is the element id, which is
   why duplicating a page keeps element ids. */
export const TRANSITIONS: Readonly<Record<string, true>> = { morph: true, fade: true, push: true, wipe: true };

export interface WritingModeCss {
	readonly writingMode: string;
	readonly textOrientation: string;
	readonly transform?: string;
}

/* Vertical text, el.vert -> <a:bodyPr vert="...">. The export library writes the value unchecked,
   and a wrong value yields a file PowerPoint cannot open, so this table is the whitelist.
   eaVert uses `mixed`: CJK upright and Latin turned sideways, which is PowerPoint's behavior
   (`upright` would also stand Latin letters up). vert270 has no cross-browser writing-mode
   (sideways-lr is Firefox only), so it is emulated as vertical-rl rotated by 180 degrees. */
export const VERT_MODES: Readonly<Record<string, WritingModeCss>> = {
	eaVert: { writingMode: "vertical-rl", textOrientation: "mixed" },
	vert: { writingMode: "vertical-rl", textOrientation: "sideways" },
	vert270: { writingMode: "vertical-rl", textOrientation: "sideways", transform: "rotate(180deg)" },
	mongolianVert: { writingMode: "vertical-lr", textOrientation: "mixed" },
};

export interface DashKind {
	/** OOXML <a:prstDash val>. */
	readonly key: string;
	/** SVG dash pattern as multiples of the stroke width, so thin lines still look dashed. */
	readonly dash: readonly number[] | null;
	/** Approximation for CSS borders of text boxes. */
	readonly css: string;
}

export const DASH_KINDS: readonly DashKind[] = [
	{ key: "solid", dash: null, css: "solid" },
	{ key: "sysDot", dash: [1, 2], css: "dotted" },
	{ key: "dash", dash: [4, 3], css: "dashed" },
	{ key: "lgDash", dash: [8, 3], css: "dashed" },
	{ key: "dashDot", dash: [4, 3, 1, 3], css: "dashed" },
	{ key: "lgDashDot", dash: [8, 3, 1, 3], css: "dashed" },
];

const SOLID: DashKind = { key: "solid", dash: null, css: "solid" };

export function dashKind(el: { dash?: unknown } | null | undefined): DashKind {
	const key = el ? el.dash : undefined;
	return DASH_KINDS.find((d) => d.key === key) ?? SOLID;
}

/** SVG stroke-dasharray for an element drawn with stroke width `sw`; "" for solid. */
export function dashArray(el: { dash?: unknown } | null | undefined, sw: number): string {
	const d = dashKind(el).dash;
	return d ? d.map((n) => Math.max(1, +(n * sw).toFixed(2))).join(" ") : "";
}

/** Bullet indent per level in pt (PowerPoint's default 0.25 inch). */
export const BULLET_INDENT = 18;
/** Default bullet as a 4-digit code point (U+2022), the form OOXML buChar uses. */
export const BULLET_CHAR = "2022";

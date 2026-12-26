/* What the whole-deck settings dialog changes (K37): stage size, the three font slots, language,
 * file properties, page number and date, markdown shorthand, reserved zones, style mode and the
 * master switch. Every function edits the deck it is given and nothing else; the dialog decides when
 * an undo step is recorded and when the slide is drawn again.
 *
 * Like the reference, each value is clamped rather than refused, except a font name and a language
 * tag, which are refused when empty or malformed (the dialog puts the old value back). Two decisions
 * are this implementation's own: a footer size is a whole number of points, and a reserved zone's
 * x and y are kept between -4000 and 4000 (the reference only wrote -2000 on the field and never
 * checked it). */
import { DATE_DEF, PAGENUM_DEF, STAGE_PRESETS } from "./constants";
import { isLangTag, MAX_ZONES } from "./profile";
import { MD_DEF } from "./text";
import type { Deck, FooterPos, Fonts, MarkdownSettings, MarkdownSyntax, PageNumberSettings } from "./types";
import { hex6 } from "./util";

export const STAGE_W = { min: 160, max: 4000 } as const;
export const STAGE_H = { min: 120, max: 4000 } as const;
export const FOOTER_PT = { min: 6, max: 36 } as const;
export const ZONE_POS = { min: -4000, max: 4000 } as const;
export const DATE_TEXT_MAX = 60;
export const ZONE_NAME_MAX = 20;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** A number as typed into a box: anything that is not a number counts as 0, which the limits then lift. */
export function typedNumber(text: string): number {
	const v = parseFloat(text);
	return Number.isFinite(v) ? v : 0;
}

/* ---- stage size ---- */

export function setStagePreset(deck: Deck, key: string): void {
	const p = STAGE_PRESETS.find((s) => s.key === key.replace(":", "x"));
	if (p) deck.stage = { w: p.w, h: p.h };
}

export function setStageWidth(deck: Deck, typed: number): void {
	deck.stage = { ...deck.stage, w: Math.round(clamp(typed, STAGE_W.min, STAGE_W.max)) };
}

export function setStageHeight(deck: Deck, typed: number): void {
	deck.stage = { ...deck.stage, h: Math.round(clamp(typed, STAGE_H.min, STAGE_H.max)) };
}

/* ---- fonts, language, file properties, style mode ---- */

/** Sets one font slot to the trimmed name; false (nothing changed) when the name is empty. */
export function setFont(deck: Deck, slot: keyof Fonts, typed: string): boolean {
	const name = typed.trim();
	if (!name) return false;
	deck.fonts = { ...deck.fonts, [slot]: name };
	return true;
}

/** Sets the language; false (nothing changed) when the tag is not one the deck accepts. */
export function setLang(deck: Deck, typed: string): boolean {
	const tag = typed.trim();
	if (!isLangTag(tag)) return false;
	deck.lang = tag;
	return true;
}

export type InfoKey = "author" | "company" | "subject";

/** Writes a file property trimmed; an empty one removes just that key. */
export function setInfo(deck: Deck, key: InfoKey, typed: string): void {
	const v = typed.trim();
	if (v) deck[key] = v;
	else delete deck[key];
}

/** The deck's title; it is never empty, so an emptied one becomes `untitled`. */
export function setTitle(deck: Deck, typed: string, untitled: string): void {
	deck.title = typed.trim() || untitled;
}

export function setFontMode(deck: Deck, mode: string): void {
	deck.fontMode = mode === "inherit" ? "inherit" : "locked";
}

/* ---- page number and date ---- */

export type FooterKey = "pageNum" | "date";

export const footerOf = (deck: Deck, key: FooterKey): PageNumberSettings | undefined => (key === "pageNum" ? deck.pageNum : deck.date);

/** Turns the footer on with its defaults, or off (the key goes, position and size with it). */
export function setFooterOn(deck: Deck, key: FooterKey, on: boolean): void {
	if (!on) delete deck[key];
	else if (key === "pageNum") deck.pageNum = { ...PAGENUM_DEF };
	else deck.date = { ...DATE_DEF };
}

export function setFooterPos(deck: Deck, key: FooterKey, pos: FooterPos): void {
	const f = footerOf(deck, key);
	if (f) f.pos = pos;
}

export function setFooterSize(deck: Deck, key: FooterKey, typed: number): void {
	const f = footerOf(deck, key);
	if (f) f.sizePt = Math.round(clamp(typed, FOOTER_PT.min, FOOTER_PT.max));
}

export function setFooterColor(deck: Deck, key: FooterKey, hex: string): void {
	const f = footerOf(deck, key);
	const c = hex6(hex);
	if (f && c) f.color = c;
}

export function setFooterSkip(deck: Deck, key: FooterKey, on: boolean): void {
	const f = footerOf(deck, key);
	if (!f) return;
	if (on) f.skipFirst = true;
	else delete f.skipFirst;
}

/** The date's two modes. Choosing "fixed" without text fills in `today` (the reference does the same). */
export function setDateFmt(deck: Deck, fmt: "auto" | "fixed", today: () => string): void {
	const d = deck.date;
	if (!d) return;
	d.fmt = fmt;
	if (fmt === "fixed" && !d.text) d.text = today();
}

export function setDateText(deck: Deck, typed: string): void {
	if (deck.date) deck.date.text = typed.trim().slice(0, DATE_TEXT_MAX);
}

/* ---- markdown shorthand ---- */

/** Edits deck.markdown and keeps it minimal: empty parts and the whole object go when nothing is left. */
function editMarkdown(deck: Deck, edit: (m: MarkdownSettings) => void): void {
	const m: MarkdownSettings = deck.markdown ?? {};
	edit(m);
	if (m.syntax && !Object.keys(m.syntax).length) delete m.syntax;
	if (Object.keys(m).length) deck.markdown = m;
	else delete deck.markdown;
}

/** Only a switch that differs from the default is stored. */
export function setMdSyntax(deck: Deck, key: keyof MarkdownSyntax, on: boolean): void {
	editMarkdown(deck, (m) => {
		const syn: Partial<MarkdownSyntax> = m.syntax ?? (m.syntax = {});
		if (on === MD_DEF.syntax[key]) delete syn[key];
		else syn[key] = on;
	});
}

/** Choosing the default highlight colour again removes the key. */
export function setMdHighlight(deck: Deck, hex: string): void {
	const c = hex6(hex);
	if (!c) return;
	editMarkdown(deck, (m) => {
		if (c === MD_DEF.highlight) delete m.highlight;
		else m.highlight = c;
	});
}

/* ---- reserved zones ---- */

export type ZoneField = "x" | "y" | "w" | "h";

/** Adds a zone in the top right corner (a quarter of the width in from the right edge, 24% wide, 16% high);
 *  false when the deck already has as many as a file keeps. */
export function addZone(deck: Deck, name: string): boolean {
	if (deck.zones.length >= MAX_ZONES) return false;
	const { w, h } = deck.stage;
	deck.zones = [...deck.zones, { name, x: Math.round(w * 0.75), y: 0, w: Math.round(w * 0.24), h: Math.round(h * 0.16) }];
	return true;
}

export function renameZone(deck: Deck, index: number, typed: string, fallback: string): void {
	const z = deck.zones[index];
	if (z) z.name = (typed.trim() || fallback).slice(0, ZONE_NAME_MAX);
}

/** Width and height are at least 1; every field is at most 4000 (x and y at least -4000). */
export function setZoneField(deck: Deck, index: number, field: ZoneField, typed: number): void {
	const z = deck.zones[index];
	if (!z) return;
	const v = Math.round(typed);
	z[field] = field === "w" || field === "h" ? clamp(v, 1, ZONE_POS.max) : clamp(v, ZONE_POS.min, ZONE_POS.max);
}

export function deleteZone(deck: Deck, index: number): void {
	deck.zones = deck.zones.filter((_, i) => i !== index);
}

/* ---- master ---- */

/** Switches the master on or off; switching it off keeps its elements. Makes an empty master when there is none. */
export function setMasterOn(deck: Deck, on: boolean): void {
	deck.master ??= { on: false, flatten: false, elements: [] };
	deck.master.on = on;
}

/** `flat` draws the master into every slide on export; the master's elements are not touched. */
export function setMasterFlatten(deck: Deck, flat: boolean): void {
	deck.master ??= { on: false, flatten: false, elements: [] };
	deck.master.flatten = flat;
}

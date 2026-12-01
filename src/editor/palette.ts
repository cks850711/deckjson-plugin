/* The colour palette every colour button of the property panel opens (K29): three pages, designer
 * picks, Open Color and the full range. Swatches are buttons named by their 6-digit upper-case
 * colour code, which is also how the deck stores colours; only the page shown has swatches in the
 * document. The panel (props.ts) decides what a press does: it picks the colour for the button that
 * opened the palette. This file only builds the nodes and holds the form of the full range page. */
import { parseHexInput } from "../core/model/palette-color";
import { h } from "./dom";
import type { Translate } from "./i18n";
import { DESIGNER_PICKS, OPEN_COLOR } from "./palette-data";

export type PaletteTab = "designer" | "open" | "full";

export const PALETTE_TABS: readonly (readonly [PaletteTab, string])[] = [
	["designer", "精選"],
	["open", "Open Color"],
	["full", "全色域"],
];

export const isPaletteTab = (v: string | undefined): v is PaletteTab => PALETTE_TABS.some(([t]) => t === v);

/** What the full range page shows for a field that has no colour. */
export const NO_COLOR_SHOWN = "CCCCCC";

export interface PaletteOptions {
	/** The page to show; the designer picks when left out. */
	tab?: PaletteTab;
	/** Translates the labels; the Chinese source text when left out. */
	t?: Translate;
}

function swatches(doc: Document, colors: readonly string[]): HTMLElement[] {
	return colors.map((c) => {
		const sw = h(doc, "button", { cls: "dje-pal-sw", role: "palette-swatch", attrs: { type: "button", title: `#${c}`, "data-color": c } });
		sw.style.background = `#${c}`;
		return sw;
	});
}

function fullPage(doc: Document, t: Translate): HTMLElement[] {
	const picker = h(doc, "input", { cls: "dje-pal-color", role: "palette-color-input", attrs: { type: "color" } });
	const code = h(doc, "input", { cls: "dje-prop-size dje-pal-hex", role: "palette-hex", attrs: { type: "text", maxlength: "7" } });
	const apply = h(doc, "button", { cls: "dje-prop-btn", role: "palette-apply", text: t("套用"), attrs: { type: "button" } });
	return [h(doc, "div", { cls: "dje-pal-full" }, [picker, code, apply])];
}

function page(doc: Document, tab: PaletteTab, t: Translate): HTMLElement[] {
	if (tab === "designer") {
		return DESIGNER_PICKS.map((p) => h(doc, "div", { cls: "dje-pal-row" }, [h(doc, "span", { cls: "dje-pal-name", text: t(p.name), attrs: { title: t(p.name) } }), ...swatches(doc, p.colors)]));
	}
	if (tab === "open") return OPEN_COLOR.map((hue) => h(doc, "div", { cls: "dje-pal-row" }, swatches(doc, hue)));
	return fullPage(doc, t);
}

export function buildPalette(doc: Document, options: PaletteOptions = {}): HTMLElement {
	const tab = options.tab ?? "designer";
	const t = options.t ?? ((key: string): string => key);
	const bar = PALETTE_TABS.map(([name, label]) =>
		h(doc, "button", { cls: `dje-pal-tab${name === tab ? " dje-on" : ""}`, role: "palette-tab", text: t(label), attrs: { type: "button", "data-tab": name, "data-active": String(name === tab) } }),
	);
	return h(doc, "div", { cls: "dje-palette", role: "palette" }, [h(doc, "div", { cls: "dje-pal-tabs" }, bar), ...page(doc, tab, t)]);
}

/** Puts the colour of the field the palette is for into the full range page (colour picker and code
 *  field); a field without a colour shows CCCCCC. Does nothing on the other pages. */
export function seedPalette(pal: ParentNode, current: string | undefined): void {
	const code = pal.querySelector<HTMLInputElement>('[data-role="palette-hex"]');
	const picker = pal.querySelector<HTMLInputElement>('[data-role="palette-color-input"]');
	if (!code || !picker) return;
	const shown = (current && parseHexInput(current)) || NO_COLOR_SHOWN;
	code.value = shown;
	picker.value = `#${shown.toLowerCase()}`;
}

/** The code the page offers for applying: the code field, or the colour picker when it is empty. */
export function typedColor(pal: ParentNode): string | null {
	const code = pal.querySelector<HTMLInputElement>('[data-role="palette-hex"]');
	const picker = pal.querySelector<HTMLInputElement>('[data-role="palette-color-input"]');
	return parseHexInput(code?.value || picker?.value || "");
}

/** The colour picker was moved: its colour goes into the code field, as capitals without the hash sign. */
export function syncCode(picker: HTMLInputElement): void {
	const code = picker.closest('[data-role="palette"]')?.querySelector<HTMLInputElement>('[data-role="palette-hex"]');
	if (code) code.value = picker.value.slice(1).toUpperCase();
}

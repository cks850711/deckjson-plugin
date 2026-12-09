/* What the controls of the whole-deck settings dialog (K37) do. Every change is one undo step (the
 * file properties too, unlike the reference) recorded before the deck is touched, then the dialog is
 * drawn again from the deck and the slide is drawn again. A value that is refused (an empty font name,
 * a language that is not a tag) records nothing: the box just goes back to what the deck holds. */
import { dateText } from "../core/model/constants";
import {
	addZone, deleteZone, renameZone, setDateFmt, setDateText, setFont, setFontMode, setFooterColor, setFooterOn, setFooterPos, setFooterSize, setFooterSkip, setInfo, setLang, setMdHighlight, setMdSyntax,
	setStageHeight, setStagePreset, setStageWidth, setZoneField, typedNumber, type FooterKey, type InfoKey, type ZoneField,
} from "../core/model/deck-settings";
import type { Deck, FooterPos, Fonts, MarkdownSyntax } from "../core/model/types";
import type { EditorInstance } from "./instance";
import { isPaletteTab, typedColor } from "./palette";

/** What the dialog keeps between draws: the palette open under a colour box, and how to draw it all again. */
export interface DeckUi {
	modal: HTMLElement;
	body: HTMLElement;
	/** The settings the body was last drawn from; a change that did not come from the dialog (undo) shows as a different key. */
	key: string;
	palette: { role: string; key: string } | null;
	/** Whether a profile is remembered for new decks (K37 profile section). */
	remembered: boolean;
	redraw(): void;
	/** The deck changed and the body already shows it: only notes the settings, so the next draw does not rebuild the body. */
	mark(): void;
	close(): void;
}

type Node1 = HTMLElement;
type Click = (ed: EditorInstance, ui: DeckUi, node: Node1) => void;
type Change = (ed: EditorInstance, ui: DeckUi, node: HTMLInputElement | HTMLSelectElement) => void;

/** Records an undo step and applies `fn` to the deck; `fn` returns false to refuse the change. */
export function edit(ed: EditorInstance, ui: DeckUi, fn: (deck: Deck) => boolean | void, rebuild = true): void {
	const before = ed.snapshot();
	if (fn(ed.deck) === false) {
		ui.redraw();
		return;
	}
	ed.commitUndo(before);
	if (rebuild) ui.redraw();
	else ui.mark();
	void ed.render();
}

const footerKey = (v: string | undefined): FooterKey => (v === "date" ? "date" : "pageNum");
const num = (n: HTMLInputElement | HTMLSelectElement): number => typedNumber(n.value);
const index = (n: HTMLElement): number => Number(n.dataset.index);

/** Today's date as the preview writes it, for a fixed date that has no text yet. */
const today = (ed: EditorInstance): string => dateText({ lang: ed.deck.lang }, new Date(), ed.envLang ?? "en");

function togglePalette(ui: DeckUi, role: string, key: string): void {
	ui.palette = ui.palette?.role === role && ui.palette.key === key ? null : { role, key };
	ui.redraw();
}

/** The colour chosen in the palette goes to the box it was opened for, and the palette closes. */
function pickColor(ed: EditorInstance, ui: DeckUi, hex: string): void {
	const owner = ui.palette;
	ui.palette = null;
	if (!owner) return;
	if (owner.role === "deck-hf-color") edit(ed, ui, (d) => void setFooterColor(d, footerKey(owner.key), hex));
	else edit(ed, ui, (d) => void setMdHighlight(d, hex));
}

const CLICKS = new Map<string, Click>([
	["deck-close", (_ed, ui) => ui.close()],
	["deck-ok", (_ed, ui) => ui.close()],
	["deck-size-preset", (ed, ui, n) => edit(ed, ui, (d) => void setStagePreset(d, n.dataset.preset ?? ""))],
	["deck-hf-pos", (ed, ui, n) => {
		const [key, pos] = (n.dataset.hfPos ?? ":").split(":");
		edit(ed, ui, (d) => void setFooterPos(d, footerKey(key), (pos ?? "br") as FooterPos));
	}],
	["deck-date-fmt", (ed, ui, n) => edit(ed, ui, (d) => void setDateFmt(d, n.dataset.fmt === "fixed" ? "fixed" : "auto", () => today(ed)))],
	["deck-zone-add", (ed, ui) => edit(ed, ui, (d) => addZone(d, ed.t("預留區{0}", d.zones.length + 1)))],
	["deck-zone-delete", (ed, ui, n) => edit(ed, ui, (d) => void deleteZone(d, index(n)))],
	["deck-hf-color", (_ed, ui, n) => togglePalette(ui, "deck-hf-color", n.dataset.hf ?? "")],
	["deck-md-highlight", (_ed, ui) => togglePalette(ui, "deck-md-highlight", "")],
	["palette-tab", (ed, ui, n) => {
		if (isPaletteTab(n.dataset.tab)) ed.propsState.paletteTab = n.dataset.tab;
		ui.redraw();
	}],
	["palette-swatch", (ed, ui, n) => {
		if (n.dataset.color) pickColor(ed, ui, n.dataset.color);
	}],
	["palette-apply", (ed, ui, n) => {
		const hex = typedColor(n.closest('[data-role="palette"]') ?? n);
		if (hex) pickColor(ed, ui, hex);
		else ed.services.notify?.(ed.t("請輸入 6 位十六進位色碼"));
	}],
]);

const CHANGES = new Map<string, Change>([
	["deck-font-mode", (ed, ui, n) => edit(ed, ui, (d) => void setFontMode(d, n.value))],
	["deck-stage-w", (ed, ui, n) => edit(ed, ui, (d) => void setStageWidth(d, num(n)))],
	["deck-stage-h", (ed, ui, n) => edit(ed, ui, (d) => void setStageHeight(d, num(n)))],
	["deck-font", (ed, ui, n) => edit(ed, ui, (d) => setFont(d, (n.dataset.slot ?? "latin") as keyof Fonts, n.value))],
	["deck-lang", (ed, ui, n) => edit(ed, ui, (d) => {
		if (setLang(d, n.value)) return true;
		ed.services.notify?.(ed.t("語言標記格式應如 zh-TW、en-US、ja-JP"));
		return false;
	})],
	/* The box keeps what was typed (the reference does too); the deck holds it trimmed. */
	["deck-info", (ed, ui, n) => edit(ed, ui, (d) => void setInfo(d, (n.dataset.key ?? "author") as InfoKey, n.value), false)],
	["deck-hf-on", (ed, ui, n) => edit(ed, ui, (d) => void setFooterOn(d, footerKey(n.dataset.hf), (n as HTMLInputElement).checked))],
	["deck-hf-size", (ed, ui, n) => edit(ed, ui, (d) => void setFooterSize(d, footerKey(n.dataset.hf), num(n)))],
	["deck-hf-skip", (ed, ui, n) => edit(ed, ui, (d) => void setFooterSkip(d, footerKey(n.dataset.hf), (n as HTMLInputElement).checked))],
	["deck-date-text", (ed, ui, n) => edit(ed, ui, (d) => void setDateText(d, n.value))],
	["deck-md-syntax", (ed, ui, n) => edit(ed, ui, (d) => void setMdSyntax(d, (n.dataset.key ?? "strike") as keyof MarkdownSyntax, (n as HTMLInputElement).checked))],
	["deck-zone-name", (ed, ui, n) => edit(ed, ui, (d) => void renameZone(d, index(n), n.value, ed.t("預留區")))],
	["deck-zone-field", (ed, ui, n) => {
		const [i, field] = (n.dataset.zoneField ?? ":").split(":");
		edit(ed, ui, (d) => void setZoneField(d, Number(i), field as ZoneField, num(n)));
	}],
]);

export function deckClick(ed: EditorInstance, ui: DeckUi, node: HTMLElement): void {
	CLICKS.get(node.dataset.role ?? "")?.(ed, ui, node);
}

export function deckChange(ed: EditorInstance, ui: DeckUi, node: HTMLInputElement | HTMLSelectElement): void {
	CHANGES.get(node.dataset.role ?? "")?.(ed, ui, node);
}

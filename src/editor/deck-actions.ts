/* What the controls of the whole-deck settings dialog (K37) do. Every change is one undo step (the
 * file properties too, unlike the reference) recorded before the deck is touched, then the dialog is
 * drawn again from the deck and the slide is drawn again. A value that is refused (an empty font name,
 * a language that is not a tag) records nothing: the box just goes back to what the deck holds. */
import { dateText } from "../core/model/constants";
import {
	addZone, deleteZone, renameZone, setDateFmt, setDateText, setFont, setFontMode, setFooterColor, setFooterOn, setFooterPos, setFooterSize, setFooterSkip, setInfo, setLang, setMdHighlight, setMdSyntax,
	setMasterFlatten, setMasterOn, setTitle, setStageHeight, setStagePreset, setStageWidth, setZoneField, typedNumber, type FooterKey, type InfoKey, type ZoneField,
} from "../core/model/deck-settings";
import type { FooterPos, Fonts, MarkdownSyntax } from "../core/model/types";
import { labelsFor } from "../core/render/labels";
import { clearDefault, exportProfile, loadProfile, rememberDefault } from "./deck-profile";
import { edit, type DeckUi } from "./deck-edit";
import type { EditorInstance } from "./instance";
import { isPaletteTab, typedColor } from "./palette";

type Click = (ed: EditorInstance, ui: DeckUi, node: HTMLElement) => void;
type Change = (ed: EditorInstance, ui: DeckUi, node: HTMLInputElement | HTMLSelectElement) => void;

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
	/* The palette goes away with the focus in it; the button it belongs to gets it, not the box after it (K88). */
	const button = ui.body.querySelector<HTMLElement>(`[data-role="${owner.role}"]${owner.key ? `[data-hf="${owner.key}"]` : ""}`);
	button?.focus({ preventScroll: true });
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
	["deck-profile-export", (ed) => void exportProfile(ed)],
	["deck-profile-load", (ed, ui) => void loadProfile(ed, ui)],
	["deck-profile-default", (ed, ui) => void rememberDefault(ed, ui)],
	["deck-profile-clear", (ed, ui) => void clearDefault(ed, ui)],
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
	["deck-master-on", (ed, ui, n) => edit(ed, ui, (d) => void setMasterOn(d, (n as HTMLInputElement).checked))],
	["deck-master-export", (ed, ui, n) => edit(ed, ui, (d) => void setMasterFlatten(d, n.value === "flat"))],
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
	["deck-info", (ed, ui, n) => edit(ed, ui, (d) => {
		if (n.dataset.key === "title") setTitle(d, n.value, labelsFor(ed.envLang ?? d.lang).defaults.untitled);
		else setInfo(d, (n.dataset.key ?? "author") as InfoKey, n.value);
	}, false)],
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

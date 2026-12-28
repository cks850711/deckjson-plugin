/* Whole-deck settings (K37): the toolbar's "Deck settings" button opens a dialog over the whole window
 * with everything that belongs to the deck and not to a page: stage size, fonts and language, file
 * properties, page number and date, reserved zones, style mode, markdown shorthand, the master switch
 * and environment profile files. The slide behind it follows every change at once.
 *
 * The dialog is built the first time it is opened and kept, hidden, after that; its body is filled
 * again from the deck after every change and whenever the deck changed some other way (undo), so a
 * box never shows anything but what the deck holds. Its controls stay the same ones unless rows come
 * or go (refill.ts); the focus is given back then (K88). The state lives in a WeakMap keyed by the
 * instance. Done, the x button, Escape and a press on the dark area close it; Escape first takes
 * the colour palette away when one is open. */
import { mdOptsOf } from "../core/model/text";
import { footerOf } from "../core/model/deck-settings";
import { deckChange, deckClick } from "./deck-actions";
import type { DeckUi } from "./deck-edit";
import { masterSection } from "./deck-master";
import { profileSection } from "./deck-profile";
import { footerSection, fontSection, infoSection, markdownSection, modeSection, sizeSection, zoneSection } from "./deck-sections";
import type { Ctx } from "./deck-widgets";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { keepFocus } from "./keep-focus";
import { buildPalette, seedPalette, syncCode } from "./palette";
import { refill } from "./refill";
import { commitTextEdit } from "./text-edit";
import { isElement, isInput, isSelect } from "./realm";
import { holding, leaveTyped, listenTyped } from "./typed-field";

const uis = new WeakMap<EditorInstance, DeckUi>();

export const deckSettingsOpen = (ed: EditorInstance): boolean => {
	const ui = uis.get(ed);
	return !!ui && !ui.modal.hidden;
};

/** What a body drawn from the deck depends on; a different key means the body is out of date. */
const settingsKey = (ed: EditorInstance): string => {
	const d = ed.deck;
	return JSON.stringify([d.stage, d.zones, d.fonts, d.lang, d.title, d.author, d.company, d.subject, d.pageNum, d.date, d.markdown, d.fontMode, d.master?.on, d.master?.flatten, d.profileName, ed.masterEdit]);
};

function placePalette(ed: EditorInstance, ui: DeckUi, body: HTMLElement): void {
	const o = ui.palette;
	if (!o) return;
	const box = body.querySelector<HTMLElement>(`[data-role="${o.role}"]${o.key ? `[data-hf="${o.key}"]` : ""}`);
	const owner = box?.closest(".dje-prop-row");
	if (!owner) {
		ui.palette = null;
		return;
	}
	const pal = buildPalette(ed.doc, { tab: ed.propsState.paletteTab, t: ed.t });
	seedPalette(pal, o.role === "deck-md-highlight" ? mdOptsOf(ed.deck).highlight : footerOf(ed.deck, o.key === "date" ? "date" : "pageNum")?.color);
	owner.after(pal);
}

function drawBody(ed: EditorInstance, ui: DeckUi): void {
	/* A field that is being typed in stays as it is until it is left. No key: the deck may be what it was (a value that
	   was refused), and the draw that comes then has to fill the body all the same. */
	if (holding(ed, ui.body)) {
		ui.key = "";
		return;
	}
	keepFocus(ed, ui.body, "deck", () => fillBody(ed, ui));
}

/** Whether a list or a checkbox of the dialog has the focus. It has no undo of its own: Cmd/Ctrl+Z is the deck's there. */
export function deckTickFocused(ed: EditorInstance): boolean {
	const a = ed.viewDoc.activeElement;
	return deckSettingsOpen(ed) && !!uis.get(ed)?.modal.contains(a) && (isSelect(a) || (isInput(a) && a.type === "checkbox"));
}

function fillBody(ed: EditorInstance, ui: DeckUi): void {
	const c: Ctx = { ed, d: ed.doc, t: ed.t, deck: ed.deck };
	const scroll = ui.body.scrollTop;
	const next = h(ed.doc, "div", {}, [
		masterSection(c),
		modeSection(c),
		footerSection(c, "pageNum"),
		footerSection(c, "date"),
		infoSection(c),
		markdownSection(c),
		sizeSection(c),
		fontSection(c),
		zoneSection(c),
		profileSection(c, ui.remembered),
	]);
	placePalette(ed, ui, next);
	refill(ed, ui.body, next);
	ui.body.scrollTop = scroll;
	ui.key = settingsKey(ed);
}

/** Follows a change of the deck that did not come from the dialog (undo, redo); called after every draw. */
export function syncDeckSettings(ed: EditorInstance): void {
	const ui = uis.get(ed);
	if (ui && !ui.modal.hidden && ui.key !== settingsKey(ed)) drawBody(ed, ui);
}

/** Closes the dialog (the palette first, when one is open); false when there was nothing to close. */
export function closeDeckSettings(ed: EditorInstance): boolean {
	const ui = uis.get(ed);
	if (!ui || ui.modal.hidden) return false;
	/* Escape leaves the field too, and a hidden one keeps what was typed to itself. */
	leaveTyped(ed);
	if (ui.palette) {
		ui.palette = null;
		drawBody(ed, ui);
		return true;
	}
	ui.modal.hidden = true;
	void ed.render();
	return true;
}

function build(ed: EditorInstance): DeckUi {
	const d = ed.doc;
	const close = h(d, "button", { cls: "dje-json-close", role: "deck-close", sign: "×", attrs: { type: "button", title: ed.t("關閉") } });
	const head = h(d, "div", { cls: "dje-json-head" }, [h(d, "b", { text: ed.t("全簡報設定") }), h(d, "span", { cls: "dje-json-sub", text: ed.t("整份簡報的尺寸、字體、頁碼與日期、預留區等") }), close]);
	const body = h(d, "div", { cls: "dje-ds-body" });
	const ok = h(d, "button", { cls: "dje-json-btn dje-json-primary", role: "deck-ok", text: ed.t("完成"), attrs: { type: "button" } });
	const box = h(d, "div", { cls: "dje-json-box dje-ds-box" }, [head, body, h(d, "div", { cls: "dje-json-foot" }, [ok])]);
	const modal = h(d, "div", { cls: "dje-json-modal", role: "deck-modal", attrs: { hidden: "" } }, [box]);
	const ui: DeckUi = { modal, body, key: "", palette: null, remembered: !!ed.settings.profile, redraw: () => drawBody(ed, ui), mark: () => void (ui.key = settingsKey(ed)), close: () => void closeDeckSettings(ed) };
	ed.root.appendChild(modal);
	ed.listen(modal, "click", (e) => {
		if (e.target === modal) {
			ui.palette = null;
			closeDeckSettings(ed);
			return;
		}
		const node = isElement(e.target) ? e.target.closest<HTMLElement>("button[data-role]") : null;
		if (node) deckClick(ed, ui, node);
	});
	listenTyped(ed, modal, (t) => {
		if (isInput(t) || isSelect(t)) deckChange(ed, ui, t);
	}, () => syncDeckSettings(ed));
	ed.listen(modal, "input", (e) => {
		if (isInput(e.target) && e.target.dataset.role === "palette-color-input") syncCode(e.target);
	});
	return ui;
}

export function openDeckSettings(ed: EditorInstance): void {
	commitTextEdit(ed, false);
	const ui = uis.get(ed) ?? build(ed);
	uis.set(ed, ui);
	ui.palette = null;
	drawBody(ed, ui);
	ui.modal.hidden = false;
}

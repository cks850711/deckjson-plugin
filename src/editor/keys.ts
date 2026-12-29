/* Keys the shell passes in while this editor's tab is active (Obsidian's Scope, or a test page
 * listening on its document). Keys typed into a field, or while text is edited in place, belong
 * to that field and are left alone. */
import { nudgeOffset } from "../core/model/selection";
import { deleteSelected, duplicateSelected } from "./actions";
import { escapeTaken } from "./cell-edit";
import { cellStep } from "./cell-undo";
import { chartDataFocus, chartEscape, chartHasFocus, chartUndoOk, syncChartModal } from "./chart-modal";
import { cropKey } from "./crop";
import { closeDeckSettings, deckSettingsOpen, deckTickFocused, syncDeckSettings } from "./deck-settings";
import { backToBlock } from "./edit-blocks";
import { geomKey } from "./geom-session";
import { geomOpen } from "./geom-state";
import { closeGallery } from "./gallery";
import { closeHelp, helpOpen } from "./help/panel";
import { closeJsonView, jsonViewOpen } from "./json-view";
import type { EditorInstance } from "./instance";
import { menuKey } from "./menu-box";
import { pageKey } from "./page-keys";
import { cancelPainter } from "./painter";
import { closePalette } from "./props";
import { endSliderDrag } from "./props-range";
import { closeSnapshot, snapshotOpen } from "./snapshot";
import { sorterKey, syncSorter } from "./sorter";
import { closeVideo, videoOpen } from "./video";
import { closeTemplates, templatesOpen } from "./templates";
import { formatKey } from "./format";
import { textStep } from "./text-undo";
import { isHtml, isInput } from "./realm";

function inField(ed: EditorInstance): boolean {
	if (ed.editing !== null) return true;
	const a = ed.viewDoc.activeElement;
	if (!a) return false;
	return /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || (isHtml(a) && a.isContentEditable);
}

/** Whether the key is a shortcut pressed on a slider of the panel. A slider keeps the focus after it was dragged but
 *  has no text these keys could be for; its bare keys (the arrows) stay its own. A drag still going on ends here. */
function sliderShortcut(ed: EditorInstance, e: KeyboardEvent): boolean {
	if (!(e.metaKey || e.ctrlKey) || !/^[zdbi]$/i.test(e.key) || ed.editing !== null) return false;
	const a = ed.viewDoc.activeElement;
	if (!isInput(a) || a.type !== "range" || !ed.layout.props.contains(a)) return false;
	endSliderDrag(ed);
	return true;
}

/** What Escape does, first match wins; false when none of it applies and the key is left to the shell. */
function escapeKey(ed: EditorInstance, e: KeyboardEvent, field: boolean): boolean {
	/* The whole-deck dialog, the template library, the snapshot and video dialogs are on top of everything else. */
	if (closeJsonView(ed) || closeTemplates(ed) || closeSnapshot(ed) || closeVideo(ed) || closeHelp(ed) || closeDeckSettings(ed)) {
		e.preventDefault();
		return true;
	}
	/* The Escape that has just ended the editing of a table cell is that edit's own (the table stays selected). */
	if (escapeTaken(ed, e)) return true;
	/* The chart window closes with the Escape that is pressed in it (C02); its palette goes first. */
	if (chartEscape(ed)) {
		e.preventDefault();
		return true;
	}
	/* A menu that is open takes the key and nothing else changes (the selection stays). */
	if (closeGallery(ed) || closePalette(ed)) {
		e.preventDefault();
		return true;
	}
	/* An armed format painter is put down first; the selection stays (K28). */
	if (cancelPainter(ed)) {
		e.preventDefault();
		return true;
	}
	if (field || !ed.selIds.length) return false;
	e.preventDefault();
	ed.setSelection([]);
	return true;
}

function undoKey(ed: EditorInstance, e: KeyboardEvent, field: boolean): boolean {
	/* A new row of a table goes back while its cells are edited (K74), a Return or a join while the text is (K77). */
	if (!e.isComposing && (cellStep(ed, e.shiftKey) || textStep(ed, e.shiftKey))) {
		e.preventDefault();
		return true;
	}
	/* A field of the chart window whose text has been entered leaves Ctrl+Z to the deck (C02). */
	if (field && !chartUndoOk(ed)) return false;
	e.preventDefault();
	if (e.shiftKey) ed.redo();
	else ed.undo();
	/* The slide sorter, the chart window and the deck settings follow at once (a chart that is still drawing would make them wait). */
	syncSorter(ed);
	syncChartModal(ed);
	syncDeckSettings(ed);
	return true;
}

export function handleKey(ed: EditorInstance, e: KeyboardEvent): boolean {
	/* The shape editor, while open, takes the keys it uses and lets the slide have none (K32). */
	if (geomOpen(ed)) return geomKey(ed, e);
	/* An open menu comes first: its Escape changes nothing else, and its arrows move nothing on the slide (K78). */
	if (menuKey(ed, e)) return true;
	/* Escape that takes back what an input method is composing in a cell of the data table is not the window's (C03). */
	if (e.isComposing && chartDataFocus(ed)) return false;
	const field = !sliderShortcut(ed, e) && inField(ed);
	/* The slide sorter covers the slide: no key but undo and redo gets past it (K94). */
	const sorted = sorterKey(ed, e, field);
	if (sorted !== null) return sorted;
	/* Not these three: the block handles them itself, and only when they are sent to it. */
	if (!/^(Enter|Escape|Tab)$/.test(e.key)) backToBlock(ed);
	/* Enter and Escape end the crop of a picture, and nothing else happens (K34). */
	if (!field && cropKey(ed, e)) return true;
	if (e.key === "Escape") return escapeKey(ed, e, field);
	const mod = e.metaKey || e.ctrlKey;
	const letter = e.key.toLowerCase();
	/* While a dialog is open the slide's keys (delete, arrows) are not the slide's. The whole-deck dialog
	 * still undoes: each of its changes is an undo step and the dialog follows (K37). Only its text boxes keep the
	 * key for their own undo. */
	if (jsonViewOpen(ed) || templatesOpen(ed) || snapshotOpen(ed) || videoOpen(ed) || helpOpen(ed)) return false;
	const noUndo = field && !deckTickFocused(ed);
	if (deckSettingsOpen(ed) && !(mod && letter === "z" && !noUndo)) return false;
	/* Bold and italic while the text is edited (the shell may deliver the key before the text block
	 * sees it, so it is taken here too; format.ts applies it once), and on the selected box (K42). */
	if (formatKey(ed, e, !field)) return true;
	if (mod && letter === "z") return undoKey(ed, e, noUndo);
	/* The page list, when the last press was in it, takes the bare up and down arrows, also from an element that is
	 * still selected (K93). */
	if (!field && pageKey(ed, e)) return true;
	if (field || !ed.selIds.length) return false;
	if (e.key === "Delete" || e.key === "Backspace") {
		/* Tab goes from a field of the panel or the chart window to a button too: the key was meant for a field there. */
		if (ed.layout.props.contains(ed.viewDoc.activeElement) || chartHasFocus(ed)) return false;
		e.preventDefault();
		deleteSelected(ed);
		return true;
	}
	if (mod && letter === "d") {
		e.preventDefault();
		duplicateSelected(ed);
		return true;
	}
	/* Cmd, Alt and Ctrl plus an arrow belong to the system and the shell (the reference moved the
	 * selection anyway, K02); only the bare arrow and Shift plus arrow nudge. */
	if (e.metaKey || e.altKey || e.ctrlKey || chartDataFocus(ed)) return false;
	const off = nudgeOffset(e.key, e.shiftKey);
	if (!off) return false;
	e.preventDefault();
	ed.commitUndo();
	const els = ed.selected();
	for (const el of els) {
		el.x = Number(el.x) + off[0];
		el.y = Number(el.y) + off[1];
	}
	ed.placeBoxes(els);
	ed.setSelection(ed.selIds);
	return true;
}

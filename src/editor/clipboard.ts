/* Copy, cut and paste of elements (K22) and of table cells (K72, cell-clipboard.ts): Mod+C, Mod+X and Mod+V.
 *
 * The keys themselves are not handled. The shell's Scope must not claim them (a claimed key is
 * cancelled, and then the browser never sends the clipboard event), so the browser's own copy, cut
 * and paste events arrive here, on the editor's root. The root can hold the focus (instance.ts), which
 * is what makes the browser send them to it. Events from a field, or while text is edited in place,
 * belong to the text and are left alone: Mod+C in a text block copies text, not the element. */
import { PASTE_OFFSET, elementsToClipboard, pastedCopies, pasteClashes, readClipboard } from "../core/model/clipboard";
import { clipboardHasTable } from "../core/model/image";
import { stripUnsafeLinks } from "../core/model/link-safety";
import { countElementLinks } from "../core/model/link-scan";
import type { PageElement } from "../core/model/types";
import { normalizeForView } from "../core/render";
import { randomId } from "../core/model/util";
import { deleteSelected } from "./actions";
import { copiedCells, emptyCells, pasteIntoCells, pasteTarget } from "./cell-clipboard";
import type { EditorInstance } from "./instance";
import { pasteTableHtml } from "./paste-table";
import { isElement } from "./realm";
import { closeSorter } from "./sorter";

/** True when the event is meant for something else: text being edited, or a field. */
function forText(ed: EditorInstance, e: Event): boolean {
	if (ed.editing !== null) return true;
	const target = isElement(e.target) ? e.target : null;
	return !!target?.closest("input, textarea, select, [contenteditable]");
}

/** What copying writes now: the selected cells, else the selected elements; null when nothing is selected. */
export function clipboardText(ed: EditorInstance): string | null {
	const els = copiedCells(ed) ?? ed.selected();
	return els.length ? elementsToClipboard(els) : null;
}

function copyOut(ed: EditorInstance, e: ClipboardEvent): boolean {
	const cd = e.clipboardData;
	if (e.defaultPrevented || !cd || forText(ed, e)) return false;
	const text = clipboardText(ed);
	if (text === null) return false;
	cd.setData("text/plain", text);
	e.preventDefault();
	return true;
}

/** Puts the clipboard's elements on the open page, on top, and selects them. The deck as a whole is
 *  normalized afterwards, as when it was opened, and links to scripts, pages and files are taken
 *  off what was pasted; if anything fails the paste is taken back and the deck, the undo history and
 *  the selection are as they were. `placed` is for elements that already have their place (a pasted
 *  table is centred): they are not moved aside for something of the same kind lying there. */
function pasteElements(ed: EditorInstance, els: PageElement[], placed = false): void {
	closeSorter(ed); // opened while a pasted table was being measured
	const before = ed.snapshot();
	const had = ed.elements().length;
	let copies: PageElement[];
	let next;
	try {
		const offset = !placed && pasteClashes(ed.elements(), els) ? PASTE_OFFSET : 0;
		copies = pastedCopies(els, offset, { newId: () => randomId("e"), newGroupId: () => randomId("g") });
		ed.elements().push(...copies);
		next = normalizeForView(ed.deck, ed.win, { lang: ed.envLang, defaults: ed.defaults }).deck;
	} catch (err) {
		ed.deck = before.deck;
		ed.selIds = before.selIds;
		ed.services.notify?.(ed.t("貼上的元素格式不完整：{0}", err instanceof Error ? err.message : String(err)));
		return;
	}
	ed.commitUndo(before);
	ed.deck = next;
	stripUnsafeLinks(ed.elements().slice(had));
	const risky = countElementLinks(ed.elements().slice(had));
	ed.setSelection(copies.map((c) => c.id));
	void ed.render();
	if (risky) ed.services.notify?.(ed.t("貼上的內容帶有指向別台電腦的檔案或使用特殊協定的連結：{0} 個，已照原樣保留。", risky));
}

export function attachClipboard(ed: EditorInstance): void {
	ed.listen(ed.root, "copy", (e) => void copyOut(ed, e));
	ed.listen(ed.root, "cut", (e) => {
		if (copyOut(ed, e) && !emptyCells(ed)) deleteSelected(ed);
	});
	/* Registered before the picture paste (images.ts), which skips an event that is already taken. */
	ed.listen(ed.root, "paste", (e) => {
		const cd = e.clipboardData;
		if (e.defaultPrevented || !cd || forText(ed, e)) return;
		const read = readClipboard(cd.getData("text/plain"));
		const target = pasteTarget(ed);
		if (read.kind === "none") {
			/* Elements come first, then a table from html (K23), then a picture (images.ts). The html is taken
			   as a string now: the clipboard cannot be read once the event is over. */
			const html = cd.getData("text/html");
			if (!clipboardHasTable(html)) return;
			e.preventDefault();
			void pasteTableHtml(ed, html, (els) => {
				if (!pasteIntoCells(ed, target, els, true)) pasteElements(ed, els, true);
			});
			return;
		}
		e.preventDefault();
		if (read.kind === "refused") ed.services.notify?.(ed.t("貼上的內容太大或層次太深，沒有貼上"));
		else if (!pasteIntoCells(ed, target, read.elements, false)) pasteElements(ed, read.elements);
	});
}

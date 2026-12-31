/* Getting a picture into the deck (K12): from the toolbar's file picker, dropped on the slide, or
 * pasted from the clipboard. All of them end in insertImageFile(): the file is read into a `data:` URL
 * (the picture lives inside the deck, nothing is fetched from anywhere), its pixel size is read by
 * decoding it, and the element is added as one undo step with the new picture selected.
 *
 * The file picker belongs to the shell (`services.pickFile`). A picture dragged from a list of files in the
 * program around the editor carries no file; the shell recognises and reads it (`services.draggedImage`,
 * K90), and from there it is the same drop. A drop or a paste is handled only
 * when the text is not being edited: in-place text editing keeps its own plain-text-only handling of
 * both (text-edit.ts). Two exceptions, which end the edit, keep what was typed and put the picture in: the shell's
 * picture dropped on the very text being edited, and in a pop-out window (`services.inPopout`) any picture dropped
 * beside it (T13). That happens when the text is in another window than the list: there the press that starts the
 * drag does not end the edit. */
import { clipboardHasTable, IMAGE_ACCEPT, isInsertableImageType, newImage, pickInsertableImage } from "../core/model/image";
import { randomId } from "../core/model/util";
import { add } from "./actions";
import type { EditorInstance } from "./instance";
import { slidePoint } from "./pointer";
import { isElement, isNode } from "./realm";
import { commitTextEdit } from "./text-edit";
import type { DraggedImage } from "./types";

export function readDataUrl(ed: EditorInstance, file: File): Promise<string | null> {
	return new Promise((resolve) => {
		const reader = new ed.win.FileReader();
		reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
		reader.onerror = () => resolve(null);
		reader.readAsDataURL(file);
	});
}

/** The picture's own pixel size, or null when it cannot be decoded. */
export function decodeSize(ed: EditorInstance, dataUrl: string): Promise<{ w: number; h: number } | null> {
	return new Promise((resolve) => {
		const img = new ed.win.Image();
		img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
		img.onerror = () => resolve(null);
		img.src = dataUrl;
	});
}

/** Adds `file` as a picture: in the middle of the slide, or with its top-left corner at `at`.
 *  Returns whether a picture was added. A file that is not a PNG or a JPEG, or cannot be read, gets
 *  a message from the shell and leaves the deck (and the undo history) as it was. */
export async function insertImageFile(ed: EditorInstance, file: File, at?: { x: number; y: number }): Promise<boolean> {
	if (!isInsertableImageType(file.type)) {
		ed.services.notify?.(ed.t("只能插入 PNG 或 JPEG 圖片"));
		return false;
	}
	const dataUrl = await readDataUrl(ed, file);
	const size = dataUrl === null ? null : await decodeSize(ed, dataUrl);
	/* The tab may have been closed while the picture was being read. */
	if (ed.isDestroyed()) return false;
	const el = dataUrl !== null && size ? newImage(randomId("e"), dataUrl, size.w, size.h, ed.deck.stage, at) : null;
	if (!el) {
		ed.services.notify?.(ed.t("這張圖片讀不出來，沒有插入"));
		return false;
	}
	add(ed, el);
	return true;
}

/** A picture the shell reads (K90), put where it was dropped. */
async function insertDragged(ed: EditorInstance, dragged: DraggedImage, at: { x: number; y: number }): Promise<void> {
	const file = await dragged.read().catch(() => null);
	/* The tab may have been closed while the shell was reading. */
	if (ed.isDestroyed()) return;
	if (file) await insertImageFile(ed, file, at);
	else ed.services.notify?.(ed.t("這張圖片讀不出來，沒有插入"));
}

/** The toolbar button: the shell lets the person pick a file, and it goes in as a picture. */
export async function pickImage(ed: EditorInstance): Promise<void> {
	if (!ed.services.pickFile) return;
	let file: File | null;
	try {
		file = await ed.services.pickFile(IMAGE_ACCEPT);
	} catch {
		return;
	}
	if (file) await insertImageFile(ed, file);
}

export const hasFiles = (dt: DataTransfer | null): boolean => !!dt && (Array.from(dt.types).includes("Files") || dt.files.length > 0);

/** The files in the clipboard: its file items, or its file list when it has no items. */
function clipboardFiles(cd: DataTransfer): File[] {
	const files: File[] = [];
	for (const item of Array.from(cd.items)) {
		const f = item.kind === "file" ? item.getAsFile() : null;
		if (f) files.push(f);
	}
	return files.length ? files : Array.from(cd.files);
}

/** Whether `target` is in the text or the table cell being edited. */
const onEditedText = (ed: EditorInstance, target: EventTarget | null): boolean => isNode(target) && !!(ed.textEdit ?? ed.cellEdit)?.root?.contains(target);

/** Whether a picture dropped while text is edited goes in, which ends the edit. */
function endsEdit(ed: EditorInstance, e: DragEvent, dragged: DraggedImage | null): boolean {
	return onEditedText(ed, e.target) ? dragged !== null : ed.services.inPopout?.() === true;
}

export function attachImages(ed: EditorInstance): void {
	const slide = ed.layout.slide;
	/* dragover must be cancelled or the browser never fires drop. Any file drag is taken, a
	   picture or not: an unwanted file must not be opened by the window around the editor. */
	ed.listen(slide, "dragover", (e) => {
		const dt = e.dataTransfer;
		if (hasFiles(dt)) e.preventDefault();
		else if (dt && ed.services.draggedImage?.(e)) {
			e.preventDefault();
			dt.dropEffect = "copy";
		}
	});
	ed.listen(slide, "drop", (e) => {
		const dt = e.dataTransfer;
		if (!dt) return;
		const dragged = hasFiles(dt) ? null : (ed.services.draggedImage?.(e) ?? null);
		if (!dragged && !hasFiles(dt)) return;
		e.preventDefault();
		if (ed.editing !== null && !endsEdit(ed, e, dragged)) return;
		const file = dragged ? null : pickInsertableImage(Array.from(dt.files));
		if (!dragged && !file) return;
		const at = slidePoint(ed, e);
		commitTextEdit(ed); // what was typed stays, as a step of its own
		if (dragged) void insertDragged(ed, dragged, at);
		else if (file) void insertImageFile(ed, file, at);
	});
	/* A paste goes to the focused node, which is the editor's root unless something inside holds the focus. */
	ed.listen(ed.root, "paste", (e) => {
		const cd = e.clipboardData;
		if (e.defaultPrevented || ed.editing !== null || !cd) return;
		const target = isElement(e.target) ? e.target : null;
		if (target?.closest("input, textarea, select, [contenteditable]")) return;
		/* A table (from a spreadsheet or a web page) is for the table paste; such programs put a picture of it on the clipboard too. */
		if (clipboardHasTable(cd.getData("text/html"))) return;
		const file = pickInsertableImage(clipboardFiles(cd));
		if (!file) return;
		e.preventDefault();
		void insertImageFile(ed, file);
	});
}

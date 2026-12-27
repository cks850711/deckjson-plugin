/* Copy and paste chosen from a menu (K78). The keys make the browser send a copy or a paste event with the clipboard
 * in it (clipboard.ts); a command in a menu gets no such event and has to ask for the clipboard.
 *
 * Measured in December 2026: execCommand("paste") is refused both in Chrome and in Obsidian 1.13.7 (Electron 39), so
 * navigator.clipboard is used. Obsidian grants it without a question; Chrome asks the person at the first paste. What
 * was read is then sent through the editor as a paste event of its own, so elements, tables, pictures and selected
 * cells go in by the same rules as with the keys. */
import { clipboardText } from "./clipboard";
import type { EditorInstance } from "./instance";

/** navigator.clipboard, which a browser leaves out on a page that is not secure. */
function clipboardOf(ed: EditorInstance): Partial<Clipboard> {
	return (ed.win.navigator as { clipboard?: Clipboard }).clipboard ?? {};
}

export const canWrite = (ed: EditorInstance): boolean => typeof clipboardOf(ed).writeText === "function";
export const canRead = (ed: EditorInstance): boolean => typeof clipboardOf(ed).read === "function";

export const onMac = (ed: EditorInstance): boolean => /\bMacintosh\b/.test(ed.win.navigator.userAgent);

const keyName = (ed: EditorInstance, letter: string): string => `${onMac(ed) ? "Cmd" : "Ctrl"}+${letter}`;

export async function copyFromMenu(ed: EditorInstance): Promise<void> {
	const text = clipboardText(ed);
	if (text === null) return;
	try {
		await clipboardOf(ed).writeText?.(text);
	} catch {
		if (!ed.isDestroyed()) ed.services.notify?.(ed.t("這裡寫不進剪貼簿，請改按 {0} 複製", keyName(ed, "C")));
	}
}

/** Everything in the clipboard, in the form a paste event carries it. */
async function readAll(ed: EditorInstance): Promise<DataTransfer> {
	const data = new ed.win.DataTransfer();
	/* Without "unsanitized" Chrome rewrites the html, and the styles a spreadsheet keeps in a style block are lost.
	   The html is cleaned when it is pasted, as that of a paste event is. A browser without the option ignores it. */
	const read = clipboardOf(ed) as { read?(options: { unsanitized: string[] }): Promise<ClipboardItem[]> };
	for (const item of (await read.read?.({ unsanitized: ["text/html"] })) ?? []) {
		for (const type of item.types) {
			const blob = await item.getType(type);
			if (type.startsWith("text/")) data.setData(type, await blob.text());
			else if (type.startsWith("image/")) data.items.add(new ed.win.File([blob], "image", { type }));
		}
	}
	return data;
}

/** Pastes what the clipboard holds. A clipboard that cannot be read, or holds nothing for a slide, is said so. */
export async function pasteFromMenu(ed: EditorInstance): Promise<void> {
	const { pageId, masterEdit } = ed;
	let data: DataTransfer | null = null;
	try {
		data = await readAll(ed);
	} catch {
		/* said below */
	}
	/* The browser may have asked the person first; meanwhile something else may have begun. */
	if (ed.isDestroyed() || ed.pageId !== pageId || ed.masterEdit !== masterEdit || ed.editing !== null) return;
	if (!data) {
		ed.services.notify?.(ed.t("這裡讀不到剪貼簿，請改按 {0} 貼上", keyName(ed, "V")));
		return;
	}
	const e = new ed.win.ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
	ed.root.dispatchEvent(e);
	if (!e.defaultPrevented) ed.services.notify?.(ed.t("剪貼簿裡沒有可以貼到投影片的東西"));
}

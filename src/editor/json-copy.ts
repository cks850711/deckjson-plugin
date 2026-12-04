/* The copy buttons of the two JSON panels (K38): the text goes to the system clipboard, and the button
 * says so for a moment. */
import type { EditorInstance } from "./instance";
import { jsonErrorText } from "./json-errors";

const FLASH_MS = 1200;

/** Copies `text`; the button's label becomes "Copied" for a moment. A refusal is told to the person. */
export async function copyWithFlash(ed: EditorInstance, button: HTMLElement, text: string): Promise<void> {
	const label = button.textContent;
	try {
		await ed.win.navigator.clipboard.writeText(text);
	} catch (err) {
		ed.services.notify?.(ed.t("複製失敗：{0}", jsonErrorText(ed, err)));
		return;
	}
	button.textContent = ed.t("已複製 ✓");
	ed.win.setTimeout(() => {
		if (!ed.isDestroyed()) button.textContent = label;
	}, FLASH_MS);
}

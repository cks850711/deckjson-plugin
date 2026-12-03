/* Pasting a table copied from a spreadsheet, a document or a web page (K23). The paste event is taken
 * at once (the clipboard is only readable while the event is being handled) and the html is read
 * from it as text; laying it out takes a moment, because the pictures in its cells have to load
 * first, so the table arrives a little later. What was copied is only read: see
 * core/render/paste-html.ts for what is let through and core/render/paste-measure.ts for the layout. */
import { buildPasted } from "../core/model/paste-table";
import type { PageElement } from "../core/model/types";
import { randomId } from "../core/model/util";
import { measurePastedTable } from "../core/render/paste-measure";
import type { EditorInstance } from "./instance";

/** Measures `html` and pastes the table in it (with its pictures) through `insert`. Does nothing when
 *  the editor was closed, or another page opened, while the table was being measured. */
export async function pasteTableHtml(ed: EditorInstance, html: string, insert: (els: PageElement[]) => void): Promise<void> {
	const page = ed.pageId;
	const master = ed.masterEdit;
	let measured;
	try {
		measured = await measurePastedTable(ed.root, html, ed.deck.stage);
	} catch {
		if (!ed.isDestroyed()) ed.services.notify?.(ed.t("這個表格讀不出來，沒有貼上"));
		return;
	}
	if (ed.isDestroyed() || ed.pageId !== page || ed.masterEdit !== master) return;
	if (measured.kind === "refused") {
		ed.services.notify?.(ed.t("貼上的表格太大，沒有貼上"));
		return;
	}
	if (measured.kind === "none") return;
	const els = buildPasted(measured.table, ed.deck.stage, { newId: () => randomId("e"), newGroupId: () => randomId("g") });
	if (!els) return;
	insert(els);
	if (measured.skipped) ed.services.notify?.(ed.t("有 {0} 張格內圖片沒有收進來：只收內嵌在表格裡的圖片，連到網址的圖片不會去下載", measured.skipped));
}

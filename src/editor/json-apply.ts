/* Writing the text of a JSON panel into the deck (K38). The text is outside content: it is only parsed,
 * held to the limits of a paste, run through the same normalization as a deck that is opened, and the
 * links that could run something are taken off what it brought (S04). Nothing is changed until all of
 * that has worked, so a refused text leaves the deck, the undo history and the panel as they were.
 * What was written is one undo step. */
import { stripUnsafeLinks } from "../core/model/link-safety";
import { PageJsonError, resolveAssets } from "../core/model/json-assets";
import { checkDeckSize, deckWithPageJson, pagePayload, parseJson, resolvePagePayload, uniquePageIds, type JsonSource } from "../core/model/page-json";
import type { Deck } from "../core/model/types";
import { randomId } from "../core/model/util";
import { normalizeForView } from "../core/render";
import type { EditorInstance } from "./instance";
import { jsonErrorText } from "./json-errors";

/** Ends everything that points into the elements about to be replaced: text editing, a drag, a cell highlight. */
export function resetEditing(ed: EditorInstance): void {
	ed.editing = null;
	ed.textEdit = null;
	ed.cellEdit = null;
	ed.drag = null;
	ed.cellSel = null;
	ed.selIds = [];
}

export const normalize = (ed: EditorInstance, raw: unknown): Deck => normalizeForView(raw, ed.win, { lang: ed.envLang, defaults: ed.defaults }).deck;

const fail = (ed: EditorInstance, prefix: string, err: unknown): false => {
	ed.services.notify?.(ed.t(prefix, jsonErrorText(ed, err)));
	return false;
};

/** Writes the page JSON `text` into the page (or the master) it was read from. The page open now may be
 *  another one: the text goes where it came from. Returns false, with the person told why, when the text is refused. */
export async function applyPageText(ed: EditorInstance, text: string, source: JsonSource): Promise<boolean> {
	const at = source.kind === "page" ? ed.deck.pages.findIndex((p) => p.id === source.id) : -1;
	let next: Deck;
	try {
		const payload = pagePayload(parseJson(text));
		resolvePagePayload(payload, ed.deck, ed.jsonState.keys);
		const raw = deckWithPageJson(ed.deck, source, payload);
		if (!raw) throw new PageJsonError("pageGone");
		next = normalize(ed, raw);
		stripUnsafeLinks((source.kind === "master" ? next.master?.elements : next.pages[at]?.elements) ?? []);
	} catch (err) {
		return fail(ed, "本頁 JSON 解析失敗：{0}", err);
	}
	ed.commitUndo();
	resetEditing(ed);
	ed.deck = next;
	const written = source.kind === "page" ? next.pages[at] : undefined;
	if (written && source.kind === "page" && ed.pageId === source.id) ed.pageId = written.id;
	await ed.render();
	return true;
}

/** Loads the whole deck from `text` (the whole-deck dialog's Apply): the first page opens and master editing ends. */
export async function loadDeckText(ed: EditorInstance, text: string): Promise<boolean> {
	let next: Deck;
	try {
		const parsed = parseJson(text);
		checkDeckSize(parsed);
		resolveAssets(parsed, ed.deck, ed.jsonState.keys);
		next = normalize(ed, parsed);
		uniquePageIds(next, randomId);
		stripUnsafeLinks([...(next.master?.elements ?? []), ...next.pages.flatMap((p) => p.elements)]);
	} catch (err) {
		return fail(ed, "JSON 解析失敗：{0}", err);
	}
	ed.commitUndo();
	resetEditing(ed);
	ed.masterEdit = false;
	ed.propsState.palette = null;
	ed.deck = next;
	ed.pageId = next.pages[0]?.id ?? "";
	await ed.render();
	return true;
}

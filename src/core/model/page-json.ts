/* The text of the JSON panels as outside content (K38, S04). Whatever is typed or pasted into a panel is
 * only ever parsed, never run, and is held to the limits a paste is held to (clipboard.ts) before
 * anything walks it: size before parsing, nesting and element count before copying. What it says
 * about a page is then merged into a copy of the deck, which the editor normalizes like any deck it
 * opens. */
import { PASTE_MAX_CHARS, PASTE_MAX_DEPTH, PASTE_MAX_ELEMENTS, tooDeep } from "./clipboard";
import { PageJsonError, resolveAssets, type AssetKeys } from "./json-assets";
import type { Deck } from "./types";
import { arr, cloneJson, hasOwn, hex6, isObj, isRec, type Rec } from "./util";

/** Parses panel text. A syntax error is the engine's own SyntaxError (its message names the place). */
export function parseJson(text: string): unknown {
	if (text.length > PASTE_MAX_CHARS) throw new PageJsonError("tooLarge");
	const v: unknown = JSON.parse(text);
	if (tooDeep(v, PASTE_MAX_DEPTH)) throw new PageJsonError("tooDeep");
	return v;
}

/** An element list must be short enough to copy, and every item an object (not null, a number, a list). */
export function checkElements(list: unknown[]): void {
	if (list.length > PASTE_MAX_ELEMENTS) throw new PageJsonError("tooMany");
	list.forEach((el, i) => {
		if (!isRec(el)) throw new PageJsonError("badElement", String(i + 1));
	});
}

export interface PagePayload {
	/** The object the text was: the page, or `{ elements }` for a bare list. */
	readonly obj: Rec;
	readonly elements: unknown[];
}

/** What parsed text must be to stand for a page: an object with an `elements` list, or the list itself. */
export function pagePayload(parsed: unknown): PagePayload {
	if (!isObj(parsed)) throw new PageJsonError("notPage");
	const obj: Rec = Array.isArray(parsed) ? { elements: parsed } : parsed;
	if (!Array.isArray(obj.elements)) throw new PageJsonError("noElements");
	checkElements(obj.elements);
	return { obj, elements: obj.elements };
}

/** What a panel's text was read from: a page (by id, which is what is still true after the open page
 *  has changed), or the master. */
export type JsonSource = { kind: "page"; id: string } | { kind: "master" };

/* Keys of a page that the text replaces only when it has them, so that a text without `notes` does
   not clear the notes. */
const KEPT_KEYS = ["notes", "bgImage", "section", "skip", "noMaster", "transition"] as const;

/** A copy of `deck` with the text's page written in place of the page it was read from, or null when
 *  that page is gone. A key the text lacks keeps the page's own value; an id that is empty, not text
 *  or another page's is not taken, so two pages never share one id. For the master only the elements
 *  change. `deck` is not changed; the result is not normalized. */
export function deckWithPageJson(deck: Deck, source: JsonSource, payload: PagePayload): Rec | null {
	const t = cloneJson(deck) as unknown as Rec;
	if (source.kind === "master") {
		t.master = { on: true, flatten: false, ...(isRec(t.master) ? t.master : {}), elements: payload.elements };
		return t;
	}
	const pages = arr(t.pages) as Rec[];
	const at = pages.findIndex((p) => p.id === source.id);
	const cur = pages[at];
	if (!cur) return null;
	const next: Rec = { ...cur };
	const o = payload.obj;
	if (typeof o.id === "string" && o.id !== "" && !pages.some((p, i) => i !== at && p.id === o.id)) next.id = o.id;
	if (typeof o.name === "string") next.name = o.name;
	const bg = hex6(o.bg);
	if (bg) next.bg = bg;
	for (const k of KEPT_KEYS) if (hasOwn(o, k)) next[k] = o[k];
	next.elements = payload.elements;
	pages[at] = next;
	return t;
}

/** Gives a page whose id an earlier page already has a new one (`newId`), in place: a deck read from
 *  text may repeat ids, and everything that finds a page by id would find the wrong one. */
export function uniquePageIds(deck: Deck, newId: (prefix: string) => string): void {
	const seen = new Set<string>();
	for (const p of deck.pages) {
		let id = String(p.id);
		while (seen.has(id)) id = newId("p");
		p.id = id;
		seen.add(id);
	}
}

/** Turns the short picture strings of a page's text back into pictures: the page's elements and, when the
 *  text has one, its `bgImage`. Done on a view of the page so that a `pages` or `maps` key the text
 *  happens to have is not mistaken for a deck's. */
export function resolvePagePayload(payload: PagePayload, deck: Deck, keys?: AssetKeys): void {
	const view: Rec = { elements: payload.elements };
	if (hasOwn(payload.obj, "bgImage")) view.bgImage = payload.obj.bgImage;
	resolveAssets(view, deck, keys);
	if (hasOwn(payload.obj, "bgImage")) payload.obj.bgImage = view.bgImage;
}

/** A deck read from text may not have more elements on a page, or on the master, than a paste may bring. */
export function checkDeckSize(parsed: unknown): void {
	if (!isRec(parsed)) return;
	const lists = [...arr(parsed.pages).map((p) => (isRec(p) ? p.elements : null)), isRec(parsed.master) ? parsed.master.elements : null];
	for (const l of lists) if (Array.isArray(l) && l.length > PASTE_MAX_ELEMENTS) throw new PageJsonError("tooMany");
}

/* What copy writes and paste reads (K22). Elements travel as JSON text in the clipboard's plain-text
 * flavor, which is the one thing every browser tab and every window shares, so two open decks can
 * paste into each other. Paste also takes a bare elements list or a single element, which is what
 * other tools and people write by hand. Whatever is read here is still untrusted: the editor runs
 * the result through normalization before it joins the deck. */
import type { PageElement } from "./types";
import { arr, cloneJson, isObj, own, type Rec } from "./util";

export const CLIPBOARD_FORMAT = "deckjson-elements";

/** How far a pasted copy moves when something of the same kind already sits where it would land. */
export const PASTE_OFFSET = 16;

/* Element types a paste accepts. Anything else (a type from a newer version, junk) is dropped. */
const PASTABLE: Readonly<Record<string, true>> = { text: true, table: true, image: true, shape: true, chart: true, video: true };

/** The clipboard text for `els`: their full JSON under the format name. */
export function elementsToClipboard(els: readonly PageElement[]): string {
	return JSON.stringify({ format: CLIPBOARD_FORMAT, elements: els.map((e) => cloneJson(e)) }, null, 1);
}

function listOf(o: unknown): unknown[] | null {
	if (!isObj(o)) return null;
	if (o.format === CLIPBOARD_FORMAT && Array.isArray(o.elements)) return arr(o.elements);
	/* A whole deck or a page has `pages` or is not a list of elements at all. */
	if (Array.isArray(o.elements) && !o.pages) return arr(o.elements);
	if (o.type && o.x !== null && o.x !== undefined) return [o];
	return null;
}

const pastable = (x: unknown): x is Rec => isObj(x) && !!own(PASTABLE, x.type);

/** The elements in clipboard text: the format `elementsToClipboard()` writes, an object with an
 *  `elements` list and no `pages`, or one element object (a `type` and an `x`). Only text, table,
 *  image, shape, chart and video elements are kept. Null when there is nothing to paste. */
export function elementsFromClipboard(text: string | null | undefined): PageElement[] | null {
	if (!text || (text[0] !== "{" && text[0] !== "[")) return null;
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		return null;
	}
	const els = (listOf(parsed) ?? []).filter(pastable);
	return els.length ? (els as unknown as PageElement[]) : null;
}

const pos = (e: PageElement, key: "x" | "y"): unknown => (e as unknown as Rec)[key];

/** True when an element of `existing` has the same x, y and type as one of `pasted` (the kind of
 *  shape does not count): pasting right there would hide the copy exactly under it. */
export function pasteClashes(existing: readonly PageElement[], pasted: readonly PageElement[]): boolean {
	return pasted.some((src) => existing.some((t) => pos(t, "x") === pos(src, "x") && pos(t, "y") === pos(src, "y") && t.type === src.type));
}

export interface PasteIds {
	newId(): string;
	newGroupId(): string;
}

/** Copies of `els` ready to join a page: each has a new id, the members of one group share one new
 *  group id, and everything is moved by `offset` (a missing x or y counts as 0). */
export function pastedCopies(els: readonly PageElement[], offset: number, ids: PasteIds): PageElement[] {
	const groups = new Map<string, string>();
	return els.map((src) => {
		const cp = cloneJson(src) as unknown as Rec;
		cp.id = ids.newId();
		const g = cp.groupId;
		if ((typeof g === "string" && g !== "") || typeof g === "number") {
			const key = String(g);
			let fresh = groups.get(key);
			if (fresh === undefined) {
				fresh = ids.newGroupId();
				groups.set(key, fresh);
			}
			cp.groupId = fresh;
		}
		cp.x = (Number(cp.x) || 0) + offset;
		cp.y = (Number(cp.y) || 0) + offset;
		return cp as unknown as PageElement;
	});
}

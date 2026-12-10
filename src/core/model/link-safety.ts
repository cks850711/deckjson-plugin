/* Which hyperlinks a deck may carry. A link target is only ever drawn as a tooltip and written
 * to the exported file, but a script, page or file address in a link runs or opens something when
 * the deck is exported and opened elsewhere, so a deck from anywhere (opened, pasted, typed into the
 * panel) keeps only the kinds of link a person writes by hand. This is the one rule; every entrance
 * calls it. */
import type { PageElement } from "./types";
import { arr, isObj, own, type Rec } from "./util";

const SAFE_SCHEMES: Readonly<Record<string, true>> = { http: true, https: true, mailto: true, tel: true };

/** Zero-width and direction marks, line and paragraph separators, the byte order mark. */
const invisible = (code: number): boolean => code === 0xad || (code >= 0x200b && code <= 0x200f) || (code >= 0x2028 && code <= 0x202e) || (code >= 0x2060 && code <= 0x2064) || code === 0xfeff;
const NAMED: Readonly<Record<string, string>> = { colon: ":", tab: "\t", newline: "\n" };

/** The address as an HTML attribute would read it: numeric references (with or without the closing
 *  semicolon) and the few named ones that can spell a scheme. Only used to read the scheme; the
 *  address itself is never rewritten. */
function decodeEntities(url: string): string {
	return url
		.replace(/&#(x[0-9a-f]+|[0-9]+);?/gi, (_m, n: string) => {
			const code = /^x/i.test(n) ? parseInt(n.slice(1), 16) : parseInt(n, 10);
			return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
		})
		.replace(/&(colon|tab|newline);/gi, (_m, n: string) => NAMED[n.toLowerCase()] ?? "");
}

/** True for an address of one of http, https, mailto, tel, or a fragment of the same document (`#x`).
 *  Browsers ignore control characters and spaces anywhere before the colon (`java\tscript:`), and
 *  an attribute reads character references, so those are resolved and removed before the scheme
 *  is read. */
export function isSafeUrl(url: string): boolean {
	const bare = Array.from(decodeEntities(url))
		.filter((c) => c.charCodeAt(0) > 0x20 && (c.charCodeAt(0) < 0x7f || c.charCodeAt(0) > 0x9f) && !invisible(c.charCodeAt(0)))
		.join("");
	const m = /^([a-z][a-z0-9+.-]*):/i.exec(bare);
	// No scheme: a relative path would point at a local file once exported, like file:, so only a
	// fragment (`#top`, inside the same document) is kept.
	if (!m) return bare === "" || bare.startsWith("#");
	return !!own(SAFE_SCHEMES, (m[1] ?? "").toLowerCase());
}

/** Removes a link with an unsafe address from `holder` (the text stays). Slide links have no address. */
function clean(holder: Rec): boolean {
	const link = holder.link;
	if (!isObj(link) || typeof link.url !== "string" || isSafeUrl(link.url)) return false;
	delete holder.link;
	return true;
}

function runsOf(owner: unknown): Rec[] {
	return isObj(owner) ? arr(owner.runs).filter(isObj) : [];
}

/** Removes unsafe links from normalized elements, in place: the element's own link, the runs of
 *  its paragraphs and the runs of its table cells. Returns how many were removed. */
export function stripUnsafeLinks(els: readonly PageElement[]): number {
	let removed = 0;
	const count = (holder: Rec): void => {
		if (clean(holder)) removed++;
	};
	for (const el of els as unknown as Rec[]) {
		count(el);
		for (const para of arr(el.paras)) runsOf(para).forEach(count);
		for (const row of arr(el.cells)) for (const cell of arr(row)) runsOf(cell).forEach(count);
	}
	return removed;
}

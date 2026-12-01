/* Which hyperlinks a paste may bring in. A link target is only ever drawn as a tooltip and written
 * to the exported file, but a script, page or file address in a link runs or opens something when
 * the deck is exported and opened elsewhere, so what another person copied keeps only the kinds of
 * link a person writes by hand. */
import type { PageElement } from "./types";
import { arr, isObj, own, type Rec } from "./util";

const SAFE_SCHEMES: Readonly<Record<string, true>> = { http: true, https: true, mailto: true, tel: true };

/** True for an address that has no scheme (a relative one) or one of http, https, mailto, tel.
 *  Browsers ignore control characters and spaces anywhere before the colon (`java\tscript:`), so
 *  they are removed before the scheme is read. */
export function isSafeUrl(url: string): boolean {
	const bare = Array.from(url)
		.filter((c) => c.charCodeAt(0) > 0x20 && (c.charCodeAt(0) < 0x7f || c.charCodeAt(0) > 0x9f))
		.join("");
	const m = /^([a-z][a-z0-9+.-]*):/i.exec(bare);
	return !m || !!own(SAFE_SCHEMES, (m[1] ?? "").toLowerCase());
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

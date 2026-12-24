/* The links of a deck that deserve a reminder (S09). A deck keeps every address but three script
 * protocols (link-safety.ts), so two kinds are kept yet worth a look before the file is sent on: the
 * address of a file on another computer (`network`) and a protocol besides http, https, mailto and
 * tel (`unusual`). A path on this computer, a web address, a mail box, a phone number and a jump to a
 * page are never mentioned. What opening dropped is reported by normalizeDeck (`linksDroppedAt`). */
import { classifyUrl, isSafeUrl, linkHolders, stripUnsafeLinks, urlOf } from "./link-safety";
import type { Deck } from "./types";
import { arr, isObj, type Rec } from "./util";

export type RiskKind = "network" | "unusual";

/** Where one link is: the page (`master` or the page's id), the element, and the place inside it (a
 *  key of linkHolders). */
export interface LinkSpot {
	page: string;
	id: string;
	key: string;
}

export interface RiskSpot extends LinkSpot {
	url: string;
	kind: RiskKind;
}

/** A link opening dropped: the page number (0 is the master) and the address as it was written. */
export interface DroppedLink {
	page: number;
	url: string;
}

/** What carries a link, for naming it: the element, and the words when the link is on a run of words. */
export interface LinkSubject {
	el: Rec;
	words: string;
}

/* What the dropped links were on. Beside the list, not in it: the report stays the page and the address. */
const droppedFrom = new WeakMap<DroppedLink, LinkSubject>();
export const droppedSubject = (link: DroppedLink): LinkSubject | undefined => droppedFrom.get(link);

const subjectOf = (el: Rec, key: string, holder: Rec): LinkSubject => ({ el, words: key && typeof holder.text === "string" ? holder.text : "" });

const kindOf = (url: string): RiskKind | "" => {
	const c = classifyUrl(url);
	return c === "network" || c === "unusual" ? c : "";
};

/** The kind of reminder a link needs: "" for none. `link` is the link object of an element. */
export function linkFlag(link: unknown): RiskKind | "" {
	return isObj(link) && typeof link.url === "string" ? kindOf(link.url) : "";
}

function spotsIn(page: string, els: unknown): RiskSpot[] {
	const out: RiskSpot[] = [];
	for (const el of arr(els).filter(isObj)) {
		for (const { key, holder } of linkHolders(el)) {
			const url = urlOf(holder);
			const kind = url === undefined ? "" : kindOf(url);
			if (url !== undefined && kind) out.push({ page, id: typeof el.id === "string" ? el.id : "", key, url, kind });
		}
	}
	return out;
}

/** The pages of a deck as [page, elements]: the master first (page "master"), then each page. */
function placesOf(deck: unknown): [string, unknown][] {
	if (!isObj(deck)) return [];
	const pages = arr(deck.pages).filter(isObj).map((p): [string, unknown] => [typeof p.id === "string" ? p.id : "", p.elements]);
	return [...(isObj(deck.master) ? [["master", deck.master.elements] as [string, unknown]] : []), ...pages];
}

/** Every network and unusual link of the deck, master first, then page by page. Never throws. */
export function scanLinks(deck: unknown): RiskSpot[] {
	return placesOf(deck).flatMap(([page, els]) => spotsIn(page, els));
}

export const countRiskLinks = (deck: unknown): number => scanLinks(deck).length;

/** The same count for a list of elements (what a paste brings). */
export const countElementLinks = (els: unknown): number => spotsIn("", els).length;

function elementAt(deck: unknown, at: LinkSpot): Rec | undefined {
	const els = placesOf(deck).find(([page]) => page === at.page)?.[1];
	return arr(els).filter(isObj).find((e) => e.id === at.id);
}

function holderAt(deck: unknown, at: LinkSpot): Rec | undefined {
	const el = elementAt(deck, at);
	return el ? linkHolders(el).find((h) => h.key === at.key)?.holder : undefined;
}

export function linkSubject(deck: unknown, at: LinkSpot): LinkSubject | undefined {
	const el = elementAt(deck, at);
	const holder = holderAt(deck, at);
	return el && holder ? subjectOf(el, at.key, holder) : undefined;
}

/** Takes one network or unusual link off its place (the words stay). False when there is no such
 *  link there: another kind of link is not removed this way. */
export function removeLink(deck: Deck, at: LinkSpot): boolean {
	const holder = holderAt(deck, at);
	if (!holder || linkFlag(holder.link) === "") return false;
	delete holder.link;
	return true;
}

/** Takes off every network and unusual link. Returns how many. */
export function removeRiskLinks(deck: Deck): number {
	return scanLinks(deck).filter((s) => removeLink(deck, s)).length;
}

/** Drops the script links of a normalized deck and says where each one was (page 0 is the master). */
export function dropUnsafeLinks(deck: Deck): DroppedLink[] {
	const out: DroppedLink[] = [];
	const strip = (els: Deck["pages"][number]["elements"], page: number): void => {
		for (const el of els as unknown as Rec[]) {
			for (const { key, holder } of linkHolders(el)) {
				const url = urlOf(holder);
				if (url === undefined || isSafeUrl(url)) continue;
				const link = { page, url };
				out.push(link);
				droppedFrom.set(link, subjectOf(el, key, holder));
			}
		}
		stripUnsafeLinks(els);
	};
	strip(deck.master?.elements ?? [], 0);
	deck.pages.forEach((p, i) => strip(p.elements, i + 1));
	return out;
}

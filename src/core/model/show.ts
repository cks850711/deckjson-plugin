/* The slide show (P01), as far as it needs no screen: which page comes next, the transition into a page, and where a
 * link on a slide leads. A place in the deck is an index into its pages; null is "none". */
import { classifyUrl } from "./link-safety";
import { clampTransitionDur, transitionChoice } from "./page-props";
import type { Link, Page } from "./types";

type Pages = readonly Page[];

/** The first page from `at` on, going by `step`, that is not skipped. */
function seek(pages: Pages, at: number, step: 1 | -1): number | null {
	for (let i = at; i >= 0 && i < pages.length; i += step) if (!pages[i]?.skip) return i;
	return null;
}

export const nextShown = (pages: Pages, from: number): number | null => seek(pages, from + 1, 1);
export const previousShown = (pages: Pages, from: number): number | null => seek(pages, from - 1, -1);
export const firstShown = (pages: Pages): number | null => seek(pages, 0, 1);
export const lastShown = (pages: Pages): number | null => seek(pages, pages.length - 1, -1);

export interface ShowTransition {
	type: "fade" | "push" | "wipe";
	ms: number;
}

/** What `spd="med"` of the exported file stands for. */
const MEDIUM_MS = 750;

/** The transition that is played on the way from one page to another: the one of the page that is entered, and none on
 *  the way back. Morph is a fade of the same length: elements are not matched here, as in a PowerPoint without Morph. */
export function showTransition(pages: Pages, from: number, to: number): ShowTransition | null {
	const page = pages[to];
	if (!page || to <= from) return null;
	const type = transitionChoice(page);
	if (type === "morph") return { type: "fade", ms: clampTransitionDur(Number(page.transition?.dur)) };
	return type === "fade" || type === "push" || type === "wipe" ? { type, ms: MEDIUM_MS } : null;
}

/** Where a press on a link leads: a page of the deck, or an address for the program around the editor. Null when it is
 *  not followed: a page the deck does not have, or an address that would open a file or some other program. */
export function linkTarget(link: Link, pageCount: number): { page: number } | { url: string } | null {
	if (link.url) return /^\s*(https?|mailto|tel):/i.test(link.url) && classifyUrl(link.url) === "ok" ? { url: link.url } : null;
	const page = Number(link.slide) - 1;
	return Number.isInteger(page) && page >= 0 && page < pageCount ? { page } : null;
}

/** What is wrong with a link that linkTarget does not follow (P03): a page the deck does not have, a file or folder
 *  (a path of any kind, on this computer or another), another program, a web address typed without its `https://`, or
 *  a web, mail or telephone address written in a way that is not taken. */
export type DeadLink = "page" | "file" | "program" | "www" | "address";

export function deadLink(link: Link): DeadLink {
	if (!link.url) return "page";
	const url = link.url.trim();
	if (/^www\./i.test(url)) return "www";
	if (/^(https?|mailto|tel):/i.test(url)) return "address";
	const kind = classifyUrl(url);
	/* What is left as "ok" has no protocol: a path, with a drive letter or relative to somewhere. */
	if (kind === "ok" || kind === "network") return "file";
	return /^file:/i.test(url) ? "file" : "program";
}

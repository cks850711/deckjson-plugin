/* What a note's embed link asks for, and how big the slide is drawn. Pure functions: the shell
 * reads the link and the element's size and passes them in. */

/** Size from the alias after "|" in `![[x.deck|600]]` or `![[x.deck|600x400]]`, in CSS pixels. */
export interface SizeAlias {
	readonly width?: number;
	readonly height?: number;
}

/** A parsed embed link: the file part, the 1-based page asked for, and the size alias. */
export interface EmbedTarget extends SizeAlias {
	readonly file: string;
	readonly page: number;
}

const SIZE = /^(\d+)(?:x(\d+))?$/i;
const PAGE_PARAM = /^page=(\d+)$/i;
/* "#p3" and "#3": the forms older notes use. */
const LEGACY_PAGE = /^p?(\d+)$/i;

function positive(digits: string | undefined): number {
	const n = digits === undefined ? 0 : parseInt(digits, 10);
	return n > 0 ? n : 0;
}

/** Reads a size alias. Anything that is not WIDTH or WIDTHxHEIGHT (positive integers) is no size,
 *  which is how Obsidian treats a caption such as `|my slide`. */
export function parseSizeAlias(alias: string | null | undefined): SizeAlias {
	const m = SIZE.exec((alias ?? "").trim());
	if (!m) return {};
	const width = positive(m[1]);
	if (!width) return {};
	const height = positive(m[2]);
	return height ? { width, height } : { width };
}

/* The page named by a subpath (the part after "#"): "page=N" among "&"-separated parameters, or
   the older "pN" and "N". Missing, zero or not a whole number: the first page. */
function pageOfSubpath(subpath: string): number {
	for (const part of subpath.split("&")) {
		const m = PAGE_PARAM.exec(part);
		if (m) return positive(m[1]) || 1;
	}
	return positive(LEGACY_PAGE.exec(subpath)?.[1]) || 1;
}

/**
 * Parses the inside of `![[...]]`: "x.deck#page=3|600" gives file "x.deck", page 3, width 600.
 * Also accepts the subpath alone ("#page=3"), which is what Obsidian hands to an embed. Never throws.
 */
export function parseEmbedTarget(link: string): EmbedTarget {
	const bar = link.indexOf("|");
	const target = bar < 0 ? link : link.slice(0, bar);
	const size = bar < 0 ? {} : parseSizeAlias(link.slice(bar + 1));
	const hash = target.indexOf("#");
	const file = (hash < 0 ? target : target.slice(0, hash)).trim();
	const page = hash < 0 ? 1 : pageOfSubpath(target.slice(hash + 1).trim());
	return { file, page, ...size };
}

/** 0-based index of the page to draw: the page asked for when the deck has it, else the first. */
export function embedPageIndex(page: number, pageCount: number): number {
	return Number.isInteger(page) && page >= 1 && page <= pageCount ? page - 1 : 0;
}

/** How a slide of `stageW` x `stageH` is drawn in an embed `avail` pixels wide. */
export interface SlideFit {
	readonly scale: number;
	readonly width: number;
	readonly height: number;
}

/**
 * Without an alias the slide shrinks to the available width and is never enlarged. A width alias
 * sets the width; a height alias limits the height; both keep the slide's proportions. Nothing is
 * wider than the available width once that width is known (`avail` > 0). Never returns a zero size.
 */
export function fitSlide(stageW: number, stageH: number, avail: number, alias: SizeAlias): SlideFit {
	let width = alias.width ?? (alias.height ? Infinity : stageW);
	if (alias.height) width = Math.min(width, (alias.height * stageW) / stageH);
	if (avail > 0) width = Math.min(width, avail);
	width = Math.max(width, 1);
	const scale = width / stageW;
	return { scale, width, height: stageH * scale };
}

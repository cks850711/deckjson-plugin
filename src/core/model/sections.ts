/* A whole section on the move (G02): which pages it has, and where it can land in the slide sorter. A section is the
 * page its name is on and all pages up to the next name, so it may only land between two others: inside one it would
 * take over the pages behind it. For the same reason there is no place before pages that are in no section: they stay
 * in front. */
import { ABOVE, BESIDE, LINE, SEEN, type GridDrop, type GridPage } from "./page-grid";
import type { Page } from "./types";

/** The pages of the section that starts on page `first`, in order; none when no section starts there. */
export function sectionPages(pages: readonly Page[], first: string): string[] {
	const from = pages.findIndex((p) => p.id === first);
	if (!pages[from]?.section) return [];
	const next = pages.findIndex((p, i) => i > from && p.section);
	return pages.slice(from, next < 0 ? pages.length : next).map((p) => p.id);
}

/** The places between sections in sight: over each bar, and behind the last page. The line is as wide as a bar. A place
 *  whose line is not in sight counts as long as what it is beside is; the line is then at the edge. */
function places(pages: readonly GridPage[], seen: { readonly top: number; readonly bottom: number }): GridDrop[] {
	const out: GridDrop[] = [];
	const wide = pages.find((p) => p.bar)?.bar;
	if (!wide) return out;
	const add = (before: number, top: number, byAbove: boolean, byBelow: boolean): void => {
		const at = byAbove ? Math.max(top, seen.top) : byBelow ? Math.min(top, seen.bottom - LINE) : top;
		if (at >= seen.top && at + LINE <= seen.bottom) out.push({ before, line: { left: wide.left, top: at, width: wide.right - wide.left, height: LINE } });
	};
	pages.forEach(({ bar }, i) => {
		if (!bar) return;
		const above = pages[i - 1]?.box;
		add(i, above ? (above.bottom + bar.top - LINE) / 2 : bar.top - ABOVE, bar.bottom - seen.top >= SEEN, false);
	});
	const last = pages.at(-1)?.box;
	if (last) add(pages.length, last.bottom + BESIDE - LINE / 2, false, last.bottom <= seen.bottom);
	return out;
}

/** Where a section let go at the height `y` lands: the nearest place in sight, or null when there is none. */
export function sectionDrop(pages: readonly GridPage[], y: number, seen: { readonly top: number; readonly bottom: number }): GridDrop | null {
	const off = (d: GridDrop): number => Math.abs(d.line.top + LINE / 2 - y);
	return places(pages, seen).reduce<GridDrop | null>((best, d) => (best && off(best) <= off(d) ? best : d), null);
}

/** Clamps a 1-based page number into `1..pageCount`. A deck with no pages has no valid page: 0. */
export function clampPage(page: number, pageCount: number): number {
	if (pageCount < 1) return 0;
	if (!Number.isFinite(page)) return 1;
	return Math.min(Math.max(Math.trunc(page), 1), pageCount);
}

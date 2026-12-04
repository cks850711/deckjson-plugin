/* What the page panel changes on the page itself (K25): background colour and picture, the not-shown
 * and no-master flags, sections and the speaker notes. Like the reference implementation, a flag is
 * written as `true` and removed (never written as `false`) when switched off, notes are written as
 * typed (empty is the empty string, the key stays), and section names are kept unique in page
 * order: the page that comes first keeps a name, a later page with the same name gets " (2)",
 * " (3)" (the export library matches sections by title). */
import { uniqTitle } from "./normalize";
import type { Page } from "./types";

/** The most characters a section name keeps (the suffix of a repeated name comes on top). */
export const SECTION_MAX = 60;

export function setPageBg(page: Page, hex: string | undefined): void {
	page.bg = hex || "FFFFFF";
}

export function setPageBgImage(page: Page, dataUrl: string): void {
	page.bgImage = dataUrl;
}

export function clearPageBgImage(page: Page): void {
	delete page.bgImage;
}

export function setPageFlag(page: Page, key: "skip" | "noMaster", on: boolean): void {
	if (on) page[key] = true;
	else delete page[key];
}

export function setNotes(page: Page, text: string): void {
	page.notes = text;
}

/** Makes the section names unique in page order. A name is trimmed and cut to SECTION_MAX; a blank
 *  one is no section at all. Names that are already unique stay as they are. */
export function uniqueSections(pages: readonly Page[]): void {
	const seen = new Set<string>();
	for (const p of pages) {
		const name = typeof p.section === "string" ? p.section.trim().slice(0, SECTION_MAX) : "";
		if (name) p.section = uniqTitle(name, seen);
		else delete p.section;
	}
}

/** Starts a section on the page at `index`, named after the page, or `label` for a page without a name. */
export function startSection(pages: readonly Page[], index: number, label: string): void {
	const page = pages[index];
	if (!page) return;
	page.section = page.name || label;
	uniqueSections(pages);
}

export function endSection(pages: readonly Page[], index: number): void {
	const page = pages[index];
	if (page) delete page.section;
}

/** Gives the section on the page at `index` the typed name; an empty one falls back to the page's
 *  name, then to `fallback`. */
export function renameSection(pages: readonly Page[], index: number, typed: string, fallback: string): void {
	const page = pages[index];
	if (!page) return;
	page.section = typed.trim() || page.name || fallback;
	uniqueSections(pages);
}

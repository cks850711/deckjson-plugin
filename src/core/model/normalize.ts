/* Deck normalization: every deck that is opened, pasted or restored passes through normalizeDeck().
 * Known fields with a wrong type or range are clamped or deleted; unknown fields are kept as they
 * are (saving writes them back). The input is never mutated: the result is a new object. */
import { emptyReport, normMaps, type NormalizeReport } from "./chart";
import { DATE_DEF, PAGENUM_DEF, TRANSITIONS } from "./constants";
import { isCssColor } from "./css-color";
import { DeckError } from "./errors";
import { stripUnsafeLinks } from "./link-safety";
import { looksLikeAssetRef } from "./normalize-media";
import { elTypeOk, normEls, type ElementContext } from "./normalize-elements";
import { FALLBACK_PROFILE_DEFAULTS, normProfile, type ProfileDefaults } from "./profile";
import { MD_DEF, mdOptsOf } from "./text";
import type { Deck } from "./types";
import { cloneJson, flag, hex6, isObj, num, own, randomId, str, type Rec } from "./util";

/** Values that depend on the environment or the UI language. The shell passes the real ones;
 *  without them the English fallbacks below are used. */
export interface NormalizeDefaults extends ProfileDefaults {
	/** Title of a deck without one. */
	untitled: string;
	/** File name of a local video without one. */
	video: string;
	/** Four category labels of the sample chart inserted into a chart element without an option. */
	sampleMonths: readonly string[];
}

export const FALLBACK_DEFAULTS: Readonly<NormalizeDefaults> = {
	...FALLBACK_PROFILE_DEFAULTS,
	untitled: "Untitled deck",
	video: "Video",
	sampleMonths: ["Jan", "Feb", "Mar", "Apr"],
};

export interface NormalizeOptions {
	readonly defaults?: Partial<NormalizeDefaults>;
	/** Id generator for pages and elements that need a new id; tests pass a deterministic one. */
	readonly newId?: (prefix: string) => string;
	/** CSS color check for chart options. In a browser pass `(v) => CSS.supports("color", v)`. */
	readonly isCssColor?: (v: string) => boolean;
}

export interface NormalizeResult {
	readonly deck: Deck;
	/** What the caller may want to tell the user (repaired colors, missing maps, unknown elements). */
	readonly report: NormalizeReport;
}

/** Page number and date settings: clamps or repairs each, drops what is not an object. Also used on a loaded profile. */
export function normFooters(d: Rec): void {
	for (const [key, def] of [["pageNum", PAGENUM_DEF], ["date", DATE_DEF]] as const) {
		const p = d[key];
		if (!isObj(p)) {
			delete d[key];
			continue;
		}
		const pos = p.pos;
		p.pos = pos === "bl" || pos === "bc" || pos === "br" ? pos : def.pos;
		p.sizePt = Math.max(6, Math.min(36, Math.round(num(p.sizePt)) || def.sizePt));
		p.color = hex6(p.color) || def.color;
		flag(p, "skipFirst");
	}
	const date = d.date;
	if (isObj(date)) {
		// A fixed date without text means nothing is set: back to automatic.
		date.fmt = date.fmt === "fixed" ? "fixed" : "auto";
		const t = str(date.text || "").trim().slice(0, 60);
		if (t) date.text = t;
		else {
			delete date.text;
			date.fmt = "auto";
		}
	}
}

/* Markdown sugar settings: only keys that differ from the defaults are stored, so untouched decks do
   not gain the field. Runs before the master and pages, which expand md with these settings. */
function normMarkdown(d: Rec): void {
	const m = d.markdown;
	if (!isObj(m)) {
		delete d.markdown;
		return;
	}
	const h = hex6(m.highlight);
	if (h && h !== MD_DEF.highlight) m.highlight = h;
	else delete m.highlight;
	const syn = m.syntax;
	if (isObj(syn)) {
		for (const k of ["strike", "mark", "html", "math"] as const)
			if (k in syn) {
				const v = !!syn[k];
				if (v === MD_DEF.syntax[k]) delete syn[k];
				else syn[k] = v;
			}
		if (!Object.keys(syn).length) delete m.syntax;
	} else delete m.syntax;
	if (!Object.keys(m).length) delete d.markdown;
}

function normHeader(d: Rec, env: Readonly<NormalizeDefaults>): void {
	d.format = "deckjson";
	d.version = d.version || 1;
	d.title = d.title || env.untitled;
	d.fontMode = d.fontMode === "inherit" ? "inherit" : "locked";
	// Stage, zones, fonts and language go through the profile cleaner. Older files without them get
	// neutral defaults; the default stage equals the size older versions had hard-coded.
	const p = normProfile({ name: d.profileName || env.defaultProfile, stage: d.stage, zones: d.zones, fonts: d.fonts, lang: d.lang }, env);
	d.profileName = p.name;
	d.stage = p.stage;
	d.zones = p.zones;
	d.fonts = p.fonts;
	d.lang = p.lang;
	for (const k of ["author", "company", "subject"]) {
		if (d[k] === null || d[k] === undefined || !str(d[k]).trim()) delete d[k];
		else d[k] = str(d[k]).trim();
	}
}

/* Section titles must be unique: the export library matches sections by title, and a second section
   with the same title receives no slides (all go to the first). */
export function uniqTitle(t: string, seen: Set<string>): string {
	let o = t;
	let n = 2;
	while (seen.has(o)) o = `${t} (${n++})`;
	seen.add(o);
	return o;
}

interface PageContext {
	readonly el: ElementContext;
	readonly masterIds: Set<string>;
	readonly sections: Set<string>;
}

function normPage(pg: unknown, index: number, ctx: PageContext): void {
	if (!isObj(pg)) throw new DeckError("badPage", str(index + 1));
	pg.id = pg.id || ctx.el.newId("p");
	pg.bg = pg.bg || "FFFFFF";
	// A non-empty section starts a new section at this page; empty or missing continues the previous one.
	if (typeof pg.section === "string" && pg.section.trim()) pg.section = uniqTitle(pg.section.trim().slice(0, 60), ctx.sections);
	else delete pg.section;
	if (typeof pg.bgImage === "string" && looksLikeAssetRef(pg.bgImage)) throw new DeckError("pageAssetRef", str(pg.id), pg.bgImage);
	// Any string is kept as written so that saving gives it back unchanged; the renderer decides
	// what it loads (only data:image/ URLs)
	if (typeof pg.bgImage !== "string") delete pg.bgImage;
	const tr = pg.transition;
	pg.transition = isObj(tr) && own(TRANSITIONS, tr.type) ? tr : null;
	if (isObj(tr) && pg.transition && tr.type === "morph") tr.dur = Math.max(100, Math.min(10000, Math.round(num(tr.dur)) || 600));
	pg.notes = pg.notes === null || pg.notes === undefined ? "" : str(pg.notes);
	flag(pg, "skip"); // not shown in the slide show
	flag(pg, "noMaster"); // this page does not use the master (e.g. a cover)
	pg.elements = normEls(pg.elements, ctx.masterIds, ctx.el, str(pg.id));
}

/* Master: one set of shared elements applied to every page that does not opt out. `on` enables it;
   `flatten` draws it into every slide on export instead of onto the slide master (a single slide
   copied to another presentation then keeps it, at the cost of storing images once per slide). */
function normMaster(m: unknown, ctx: ElementContext): Rec | null {
	if (!isObj(m)) return null;
	const o: Rec = { on: !!m.on, flatten: !!m.flatten, elements: normEls(m.elements, null, ctx, "master") };
	return o.on || (o.elements as unknown[]).length ? o : null;
}

function elementsOf(v: unknown): Rec[] {
	return Array.isArray(v) ? (v as unknown[]).filter(isObj) : [];
}

function reportUnknown(d: Rec, report: NormalizeReport): void {
	const add = (page: number, e: Rec): void => {
		if (!elTypeOk(e.type)) report.unknown.push({ page, id: str(e.id), type: str(e.type) });
	};
	for (const e of elementsOf(isObj(d.master) ? d.master.elements : undefined)) add(0, e);
	(d.pages as unknown[]).forEach((pg, i) => {
		for (const e of elementsOf(isObj(pg) ? pg.elements : undefined)) add(i + 1, e);
	});
}

/**
 * Normalizes a parsed deck. Throws DeckError when the deck cannot be opened at all (no pages, an
 * asset reference outside a container, a table without its grid, an image without data, ...).
 */
export function normalizeDeck(input: unknown, options: NormalizeOptions = {}): NormalizeResult {
	if (!isObj(input) || !Array.isArray(input.pages) || !input.pages.length) throw new DeckError("notDeck");
	const env: NormalizeDefaults = { ...FALLBACK_DEFAULTS, ...options.defaults };
	const report = emptyReport();
	const d = cloneJson(input);
	const maps = normMaps(d.maps);
	if (maps) d.maps = maps;
	else delete d.maps;
	normHeader(d, env);
	normFooters(d);
	normMarkdown(d);
	const el: ElementContext = {
		idMap: new Map<string, string>(),
		newId: options.newId ?? randomId,
		md: mdOptsOf(d),
		report,
		maps,
		isColor: options.isCssColor ?? isCssColor,
		videoName: env.video,
		sampleMonths: env.sampleMonths,
	};
	const master = normMaster(d.master, el);
	if (master) d.master = master;
	else delete d.master;
	const masterIds = new Set(elementsOf(master ? master.elements : undefined).map((e) => str(e.id)));
	const ctx: PageContext = { el, masterIds, sections: new Set<string>() };
	(d.pages as unknown[]).forEach((pg, i) => normPage(pg, i, ctx));
	reportUnknown(d, report);
	// After every element is normalized, so links made from markdown are checked too. Export and
	// drawing both normalize, so a javascript:, vbscript: or data: link reaches neither.
	const done = d as unknown as Deck;
	report.linksDropped = stripUnsafeLinks([...(done.master?.elements ?? []), ...done.pages.flatMap((p) => p.elements)]);
	return { deck: d as unknown as Deck, report };
}

export type { NormalizeReport };

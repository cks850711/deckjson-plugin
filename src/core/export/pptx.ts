/* PowerPoint export. The export library (PptxGenJS) writes the package; package.ts and slide.ts then
 * repair and extend its XML. Drawing-dependent inputs (table row heights, chart images) come from
 * the core's own renderer, drawn into a scratch node of the caller's document. */
import JSZip from "jszip";
import PptxGenJS from "pptxgenjs";
import { renderToString } from "katex";
import { px2in } from "../model/constants";
import { normalizeDeck, uniqTitle, type NormalizeDefaults } from "../model/normalize";
import { elTypeOk } from "../model/normalize-elements";
import type { Deck, DeckElement, Page, PageElement } from "../model/types";
import { str } from "../model/util";
import { labelsFor } from "../render/labels";
import { isDataImage } from "../render/media";
import type { ExportContext, ExportProblem, SlideSink } from "./context";
import { addElToSlide, isInternalMediaPath } from "./elements";
import { fixBubbleTable } from "./chart-bubble";
import { dropBlankCells } from "./chart-values";
import { exportLabelsFor, type ExportLabels } from "./labels";
import type { MathmlRender } from "./math";
import { chartPng, fallbackCover, hasOwnTable, measureTables, openScratch, type Scratch } from "./measure";
import { postProcess } from "./package";
import { xmlAttr, xmlSafe } from "./xml";

export type { ExportProblem } from "./context";

export interface ExportOptions {
	/** The document used for drawing tables and charts. A scratch node is attached under `host`
	 *  (default: the document's body) while the export runs and removed afterwards. */
	readonly doc: Document;
	readonly host?: HTMLElement;
	/** Language of the environment (BCP 47): the export's own words and the language of decks that do
	 *  not set one. Default "zh-TW", the setting the comparison baseline was captured with. */
	readonly lang?: string;
	/** Clock for the date footer. Default: the current time. */
	readonly now?: Date;
	/** TeX -> MathML for equations. Default: KaTeX from the bundle. null writes equations as text. */
	readonly mathml?: MathmlRender | null;
	readonly defaults?: Partial<NormalizeDefaults>;
	readonly isCssColor?: (v: string) => boolean;
}

export interface ExportResult {
	readonly bytes: Uint8Array;
	readonly problems: readonly ExportProblem[];
}

const DEFAULT_LANG = "zh-TW";
const ID_PREFIX = "djexport";

/* KaTeX with MathML output for equations; `trust` stays false, so no links or attributes come
   from the deck. */
const katexMathml: MathmlRender = (tex) => renderToString(tex, { output: "mathml", displayMode: true, throwOnError: true });

/** The library's internals the master layout transplant needs (not part of its public API). */
interface PresInternals {
	slides: unknown[];
	sections: { _slides: unknown[] }[];
	slideLayouts: { _name: string; _slideObjects: unknown; _rels: unknown; _relsChart: unknown; _relsMedia: unknown }[];
}
interface SlideInternals {
	_slideObjects: unknown;
	_rels: unknown;
	_relsChart: unknown;
	_relsMedia: unknown;
}

const drawable = (e: PageElement): e is DeckElement => !e.hidden && elTypeOk(e.type);

function cssSupports(win: Window | null): ((v: string) => boolean) | undefined {
	const css = (win as { CSS?: { supports(p: string, v: string): boolean } } | null)?.CSS;
	return css && typeof css.supports === "function" ? (v) => css.supports("color", v) : undefined;
}

interface Run {
	readonly ctx: ExportContext;
	readonly pptx: PptxGenJS;
	readonly scratch: Scratch;
	readonly raw: unknown;
	readonly options: ExportOptions;
	readonly masterEls: DeckElement[];
	readonly useLayout: boolean;
	wroteNotes: boolean;
}

function setup(pptx: PptxGenJS, deck: Deck, labels: ExportLabels): void {
	const name = `DeckJSON${deck.stage.w}x${deck.stage.h}`;
	pptx.defineLayout({ name, width: px2in(deck.stage.w), height: px2in(deck.stage.h) });
	pptx.layout = name;
	// Empty properties are not written (no meaningless defaults in docProps)
	pptx.title = str(deck.title || labels.untitled);
	if (deck.author) pptx.author = deck.author;
	// The library escapes title, author and subject but writes the company into docProps/app.xml as it is
	if (deck.company) pptx.company = xmlAttr(deck.company);
	if (deck.subject) pptx.subject = deck.subject;
}

function unknownElements(deck: Deck, problems: ExportProblem[]): void {
	const note = (page: number, e: PageElement): void => {
		if (!e.hidden && !elTypeOk(e.type)) problems.push({ kind: "unknown-element", page, elementId: e.id, detail: String(e.type) });
	};
	if (deck.master?.on) for (const e of deck.master.elements) note(0, e);
	deck.pages.forEach((p, i) => p.elements.forEach((e) => note(i + 1, e)));
}

const mastersFor = (r: Run, page: Page): DeckElement[] => (r.masterEls.length && r.ctx.deck.master?.flatten && !page.noMaster ? r.masterEls : []);

/* Notes: the to-do lines of local videos are added to the written notes only, never to the page's
   notes, so exporting twice does not add them twice and the user's data stays untouched. */
function addNotes(r: Run, slide: SlideSink, page: Page, pend: string[]): void {
	const L = r.ctx.labels;
	const out = [String(page.notes || "").trim(), ...(pend.length ? [L.todoHeading, ...pend.map((t) => `• ${t}`)] : [])].filter(Boolean).join("\n");
	if (out) {
		slide.addNotes(out);
		r.wroteNotes = true;
	}
}

/* Sections: the library matches sections by title, so titles are unique (normalization). Once any
   section exists, slides without one go into an English "Default-1" group, so pages before the first
   named section get a named one. */
async function writePages(r: Run): Promise<void> {
	const { ctx, pptx, raw, options } = r;
	const deck = ctx.deck;
	let cur: string | null = null;
	if (deck.pages.some((p) => p.section) && !deck.pages[0]?.section) {
		cur = uniqTitle(str(deck.title || "").trim() || ctx.labels.opening, new Set(deck.pages.map((p) => p.section).filter((s): s is string => !!s)));
		pptx.addSection({ title: cur });
	}
	for (let pi = 0; pi < deck.pages.length; pi++) {
		const page = deck.pages[pi] as Page;
		ctx.page = pi + 1;
		ctx.rows = hasOwnTable(page) ? await measureTables(r.scratch, raw, pi, { idPrefix: ID_PREFIX, lang: ctx.lang, now: ctx.now, ...(options.defaults ? { defaults: options.defaults } : {}) }) : new Map();
		if (page.section) {
			cur = page.section;
			pptx.addSection({ title: cur });
		}
		const useM = r.useLayout && !page.noMaster;
		// 3.12 takes slide options here; its typings still declare the older string argument
		const slide = (pptx as unknown as { addSlide(o: object): SlideSink }).addSlide({ ...(cur ? { sectionTitle: cur } : {}), ...(useM ? { masterName: ctx.labels.master } : {}) });
		// The image type follows the data: URL's MIME type; the library would call a JPEG a PNG
		// Only an embedded background counts; normalization keeps any string so saving gives it back
		if (isDataImage(page.bgImage)) {
			const m = /^data:image\/(\w+)/.exec(page.bgImage);
			slide.background = { data: page.bgImage, path: `bg.${m && m[1]?.toLowerCase() === "jpeg" ? "jpeg" : "png"}` };
		} else slide.background = { color: page.bg || "FFFFFF" };
		const pend: string[] = [];
		for (const el of [...mastersFor(r, page), ...page.elements]) if (drawable(el)) await addElToSlide(ctx, slide, el, pend);
		if (page.skip) slide.hidden = true;
		addNotes(r, slide, page, pend);
	}
}

/* Master elements as a layout. The library's defineSlideMaster({objects}) knows six simple object
   kinds (no custom geometry, presets, gradients, shadows or links), so the master is written on a
   temporary slide with the normal element writer and its objects and relationships are moved to the
   layout. This runs after all pages: media names carry the slide number (count + 1), and a temporary
   slide created first would collide with page 1. Relationship targets are ../media/..., the same
   from ppt/slideLayouts/ and ppt/slides/. addSlide also files the slide under the current section
   (or a new "Default-1"), so the section state is restored with the slide removed. */
async function writeMasterLayout(r: Run): Promise<void> {
	const pres = r.pptx as unknown as PresInternals;
	const secSnap = pres.sections.map((x) => x._slides.length);
	const tmp = r.pptx.addSlide();
	r.ctx.page = 0;
	for (const el of r.masterEls) await addElToSlide(r.ctx, tmp as unknown as SlideSink, el, []);
	pres.slides.pop();
	pres.sections.length = secSnap.length;
	pres.sections.forEach((x, i) => {
		x._slides.length = secSnap[i] ?? 0;
	});
	const lay = pres.slideLayouts.find((l) => l._name === r.ctx.labels.master);
	const t = tmp as unknown as SlideInternals;
	if (!lay) return;
	lay._slideObjects = t._slideObjects;
	lay._rels = t._rels;
	lay._relsChart = t._relsChart;
	lay._relsMedia = t._relsMedia;
}

function makeContext(deck: Deck, options: ExportOptions, scratch: Scratch, noNative: boolean, native: { count: number }): ExportContext {
	const lang = options.lang ?? DEFAULT_LANG;
	return {
		deck,
		labels: exportLabelsFor(lang),
		lang: deck.lang || lang,
		now: options.now ?? new Date(),
		mediaPaths: new Map(),
		rows: new Map(),
		page: 0,
		problems: [],
		lineSeries: new Map(),
		chartExtras: new Map(),
		noNative,
		native,
		chartPng: (el) => Promise.resolve(chartPng(scratch, el, deck.maps, ID_PREFIX)),
		cover: (w, h, label) => fallbackCover(scratch.doc, w, h, label),
	};
}

async function build(d: Deck, raw: unknown, options: ExportOptions, noNative: boolean, native: { count: number }): Promise<ExportResult> {
	const scratch = openScratch(options.doc, options.host);
	try {
		const ctx = makeContext(d, options, scratch, noNative, native);
		unknownElements(d, ctx.problems);
		const masterEls = d.master?.on ? d.master.elements.filter(drawable) : [];
		const r: Run = { ctx, pptx: new PptxGenJS(), scratch, raw, options, masterEls, useLayout: masterEls.length > 0 && !d.master?.flatten, wroteNotes: false };
		setup(r.pptx, d, ctx.labels);
		if (r.useLayout) r.pptx.defineSlideMaster({ title: ctx.labels.master });
		await writePages(r);
		if (r.useLayout) await writeMasterLayout(r);
		const zip = await JSZip.loadAsync(await r.pptx.write({ outputType: "arraybuffer" }));
		await postProcess(zip, {
			deck: d,
			lang: ctx.lang,
			now: ctx.now,
			masterName: r.useLayout ? ctx.labels.master : null,
			masterEls,
			mastersOn: (i) => (d.pages[i] ? mastersFor(r, d.pages[i]) : []),
			wroteNotes: r.wroteNotes,
			lineSeries: ctx.lineSeries,
			chartExtras: ctx.chartExtras,
			isInternalMediaPath: (v) => isInternalMediaPath(ctx, v),
			math: { mathml: options.mathml === undefined ? katexMathml : options.mathml, parser: new (scratch.doc.defaultView as Window & typeof globalThis).DOMParser(), lang: ctx.lang, problems: ctx.problems },
		});
		return { bytes: await pack(zip), problems: ctx.problems };
	} finally {
		scratch.dispose();
	}
}

/* Files whose format is already compressed: deflating them again costs time and gains nothing. */
const ALREADY_PACKED = /\.(png|jpe?g|gif|webp|mp4|m4v|mov|webm|mp3|m4a|wav)$/i;

/* Writes the package with DEFLATE (the library's own default is to store everything, which made
   files about twice as big). Already-compressed media stays STORE, as PowerPoint does. The workbook
   the library embeds for a native chart is itself a zip it wrote uncompressed, so it is repacked. */
async function pack(zip: JSZip): Promise<Uint8Array> {
	for (const name of Object.keys(zip.files)) {
		const entry = zip.files[name];
		if (!entry || entry.dir) continue;
		if (/^ppt\/embeddings\/.+\.xlsx$/i.test(name)) {
			const inner = await JSZip.loadAsync(await entry.async("uint8array"));
			const sheet = inner.file("xl/worksheets/sheet1.xml");
			const cells = (await sheet?.async("string")) ?? "";
			const table = inner.file("xl/tables/table1.xml");
			if (sheet) inner.file(sheet.name, dropBlankCells(cells));
			if (table) inner.file(table.name, fixBubbleTable(await table.async("string"), cells));
			zip.file(name, await inner.generateAsync({ type: "uint8array", compression: "DEFLATE" }), { binary: true });
		}
		if (ALREADY_PACKED.test(name)) zip.file(name, await zip.files[name]!.async("uint8array"), { binary: true, compression: "STORE" });
	}
	return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

/**
 * Exports a deck as a .pptx file.
 *
 * `deck` is the parsed deck JSON as read from the file; it is normalized here and never mutated.
 * Nothing is requested from the network: only embedded (data:) images are written, and a link in
 * the deck is written as a link, never fetched.
 *
 * A chart that cannot be drawn does not fail the export: it becomes a placeholder picture and a
 * problem is reported (see addChart). The one failure that cannot be traced to a chart is a native
 * chart the library rejects while writing the file; then the whole export is done again with every
 * native chart as an image, and each of them is reported.
 */
export async function exportPptx(deck: unknown, options: ExportOptions): Promise<ExportResult> {
	const env = options.lang ?? DEFAULT_LANG;
	const isCssColor = options.isCssColor ?? cssSupports(options.doc.defaultView);
	const d = xmlSafe(normalizeDeck(deck, { ...(isCssColor ? { isCssColor } : {}), defaults: { ...labelsFor(env).defaults, lang: env, ...options.defaults } }).deck);
	const native = { count: 0 };
	try {
		return await build(d, deck, options, false, native);
	} catch (e) {
		if (!native.count) throw e;
		return build(d, deck, options, true, native);
	}
}

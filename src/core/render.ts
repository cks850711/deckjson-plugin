/* The rendering entry point of the core. The comparison harness (a headless browser, see
 * tests/README.md) loads the browser bundle built by scripts/build-browser.mjs and calls, for
 * every page of a reference deck:
 *
 *   const { width, height } = await DeckJsonCore.renderPage(deck, pageIndex, host, { idPrefix });
 *
 * then screenshots `width` x `height` pixels from the top-left corner of `host` and compares them
 * with what the reference implementation draws for the same page. The editor and the shell will
 * call the same function, so whatever passes the comparison is what users see. */
import type { Link, PageElement, TableElement, TextElement } from "./model/types";
import { normalizeDeck, type NormalizeDefaults, type NormalizeResult } from "./model/normalize";
import { el, settle, type MathLoader, type RenderContext, type RenderProblem } from "./render/context";
import { labelsFor } from "./render/labels";
import { measureTableRows, measureTextBox } from "./render/measure";
import { defaultMathLoader, runMath } from "./render/math";
import { isDataImage } from "./render/media";
import { buildSlide } from "./render/stage";
import { SLIDE_CLASS, adoptSlideStyles } from "./render/styles";
import { txtBlock, type TextBoxLike } from "./render/text";

export type { MathLoader, MathRender, RenderProblem } from "./render/context";

/** Options the caller passes in. Everything instance-specific comes from here, never from globals. */
export interface RenderOptions {
	/** Prefix for every id the renderer creates (gradients, markers). Each open deck uses its own
	 *  prefix; ids are also unique per call, so two slides on screen never pick up each other's
	 *  definitions. Characters other than letters, digits, "_" and "-" become "_". */
	readonly idPrefix: string;
	/** Language of the environment (BCP 47). It picks the renderer's own labels (Chinese for "zh",
	 *  English otherwise), the slide's `lang` attribute, and the date language of decks that do not
	 *  set one. Default "zh-TW", the setting the comparison baseline was captured with. */
	readonly lang?: string;
	/** Clock for the automatic date footer. Default: the current time. */
	readonly now?: Date;
	/** Equation renderer. Default: KaTeX from the bundle. */
	readonly math?: MathLoader;
	/** Adopt the slide stylesheet into the host's document (or shadow root). Default true; pass
	 *  false when the same rules are already provided, e.g. by the plugin's styles.css. */
	readonly injectStyles?: boolean;
	/** Environment defaults for normalization (first installed CJK font, ...); labels and the
	 *  language come from `lang` unless given here. */
	readonly defaults?: Partial<NormalizeDefaults>;
	/** CSS color check for chart colors. Default: the host window's CSS.supports. */
	readonly isCssColor?: (v: string) => boolean;
	/** Id of the element whose text the editor is editing in place: its equation paragraphs are
	 *  drawn as their `$$source$$` text, so they can be edited like any other text. */
	readonly editingId?: string;
	/** Draw every chart as a picture of its finished state, at this many pixels per slide pixel,
	 *  instead of a live chart: no opening animation, and nothing left running. For thumbnails.
	 *  Default: live charts. */
	readonly chartPictures?: number;
	/** Told of every node drawn for something with a link, an element's box or a run of text, while the slide is
	 *  built. A drawn slide does not follow links itself. */
	readonly onLink?: (node: HTMLElement, link: Link) => void;
}

/** Size of the rendered slide in CSS pixels (the deck's stage size), and what did not draw as
 *  intended (failed equations, charts, images); those elements show a fallback instead. */
export interface RenderResult {
	readonly width: number;
	readonly height: number;
	readonly problems: readonly RenderProblem[];
}

const DEFAULT_LANG = "zh-TW";
/** Waiting for the page background image. */
const BACKGROUND_WAIT_MS = 10000;

/** Charts drawn into each host, disposed when the host is drawn again. */
const HOST_CHARTS = new WeakMap<HTMLElement, { dispose(): void }[]>();
let renderSeq = 0;

function cssSupports(win: Window): ((v: string) => boolean) | undefined {
	const css = (win as { CSS?: { supports(property: string, value: string): boolean } }).CSS;
	return css && typeof css.supports === "function" ? (v) => css.supports("color", v) : undefined;
}

/** Normalizes `deck` exactly as renderPage() does for the same options. The editor keeps the result
 *  as its working copy, so the ids and values it edits are the ones the drawn slide carries. */
export function normalizeForView(deck: unknown, win: Window, options: Pick<RenderOptions, "lang" | "defaults" | "isCssColor"> = {}): NormalizeResult {
	const lang = options.lang ?? DEFAULT_LANG;
	const labels = labelsFor(lang);
	const isCssColor = options.isCssColor ?? cssSupports(win);
	return normalizeDeck(deck, { ...(isCssColor ? { isCssColor } : {}), defaults: { ...labels.defaults, lang, ...options.defaults } });
}

function makeContext(host: HTMLElement, deck: unknown, options: RenderOptions): RenderContext {
	const doc = host.ownerDocument;
	const win = doc.defaultView;
	if (!win) throw new Error("renderPage: the host must belong to a document with a window");
	const lang = options.lang ?? DEFAULT_LANG;
	const labels = labelsFor(lang);
	const normalized = normalizeForView(deck, win, options);
	const prefix = String(options.idPrefix).replace(/[^A-Za-z0-9_-]/g, "_") || "deckjson";
	const seq = ++renderSeq;
	let n = 0;
	return {
		deck: normalized.deck,
		doc,
		win,
		labels,
		idPrefix: prefix,
		lang,
		now: options.now ?? new Date(),
		math: options.math ?? defaultMathLoader,
		elementId: "",
		editingId: options.editingId ?? null,
		chartPictures: options.chartPictures,
		onLink: options.onLink,
		mathJobs: [],
		pending: [],
		problems: [],
		charts: [],
		defId: (kind) => `${prefix}-r${seq}-${kind}${++n}`,
	};
}

/* Only an embedded background is decoded: buildSlide() draws nothing else, and setting src on an
   Image starts the request whether or not the image is ever shown. */
function waitBackground(ctx: RenderContext, src: string | undefined): Promise<void> {
	if (!isDataImage(src)) return Promise.resolve();
	const img = new ctx.win.Image();
	img.src = src;
	return typeof img.decode === "function" ? settle(ctx, img.decode(), BACKGROUND_WAIT_MS) : Promise.resolve();
}

async function fontsReady(doc: Document, root: HTMLElement): Promise<void> {
	void root.offsetHeight; // layout starts the loads of the fonts the slide uses
	if ("fonts" in doc && doc.fonts) await doc.fonts.ready;
}

/** The size the text box `el` has to be to hold its text exactly (width for vertical text, else
 *  height), measured on the slide `slide` that renderPage() drew from `deck`. `el` is an element of
 *  that deck as the editor holds it (already normalized). Null for anything but a text box.
 *  Nothing stays behind in `slide`. */
export async function measureText(deck: unknown, el: PageElement, slide: HTMLElement, options: RenderOptions): Promise<{ w: number; h: number } | null> {
	return el.type === "text" ? measureTextBox(makeContext(slide, deck, options), el as TextElement, slide) : null;
}

/** The text block of a text box or a shape alone, as renderPage() draws it inside the element's box, for the editor to
 *  bring the block it edits up to date without waiting for a draw. `host` is only where it is made for. */
export function drawText(deck: unknown, el: PageElement, host: HTMLElement, options: RenderOptions): HTMLElement {
	const ctx = makeContext(host, deck, options);
	ctx.elementId = el.id;
	return txtBlock(ctx, el as TextBoxLike);
}

/** The height each row of the table `el` needs for its content (see measureTableRows), measured on
 *  the slide `slide` like measureText. Null for anything but a table. Nothing stays behind. */
export function measureTable(deck: unknown, el: PageElement, slide: HTMLElement, options: RenderOptions): number[] | null {
	return el.type === "table" ? measureTableRows(makeContext(slide, deck, options), el as TableElement, slide) : null;
}

/** Disposes the charts drawn into `host` and empties it. Call it before dropping a host for good:
 *  a chart that is never disposed keeps its instance and listeners alive. */
export function clearPage(host: HTMLElement): void {
	for (const c of HOST_CHARTS.get(host) ?? []) c.dispose();
	HOST_CHARTS.delete(host);
	host.replaceChildren();
}

/**
 * Draws one page of a deck into `host`, replacing whatever `host` contained.
 *
 * Contract (checked by the comparison harness):
 * - `deck` is the parsed deck JSON exactly as read from the file; the renderer normalizes it itself
 *   and never mutates it. A deck that cannot be opened rejects with the normalizer's DeckError.
 * - `pageIndex` is 0-based; out of range rejects with a RangeError.
 * - After the returned promise settles, `host` shows the slide at 1:1 scale with its top-left corner
 *   at the top-left corner of `host`, including the page background, master elements and page number;
 *   fonts, images and charts are loaded. Editing aids (selection, guides, grid) are not drawn.
 * - Every drawn element has a root node carrying `data-id` (the element's id in the deck), so the
 *   harness can report which element differs.
 * - New nodes are created through `host.ownerDocument`; nothing is attached outside `host`. The only
 *   other change to the page is the slide stylesheet, adopted once (see `injectStyles`).
 * - A failing equation, chart or image never rejects: it draws a fallback (an equation shows its TeX
 *   source) and is listed in `problems`.
 */
export async function renderPage(deck: unknown, pageIndex: number, host: HTMLElement, options: RenderOptions): Promise<RenderResult> {
	const ctx = makeContext(host, deck, options);
	const page = ctx.deck.pages[pageIndex];
	if (!Number.isInteger(pageIndex) || !page) throw new RangeError(`renderPage: page ${pageIndex} does not exist (${ctx.deck.pages.length} pages)`);
	for (const c of HOST_CHARTS.get(host) ?? []) c.dispose();
	if (options.injectStyles !== false) adoptSlideStyles(host, ctx.win);
	const root = el(ctx, "div", SLIDE_CLASS);
	root.lang = ctx.labels.htmlLang;
	host.replaceChildren(root);
	buildSlide(ctx, root, pageIndex);
	HOST_CHARTS.set(host, ctx.charts);
	await runMath(ctx);
	ctx.pending.push(waitBackground(ctx, page.bgImage));
	await fontsReady(ctx.doc, root);
	await Promise.all(ctx.pending);
	await fontsReady(ctx.doc, root);
	return { width: ctx.deck.stage.w, height: ctx.deck.stage.h, problems: ctx.problems };
}

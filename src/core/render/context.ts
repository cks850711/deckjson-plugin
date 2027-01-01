/* State of one renderPage() call. Everything the drawing code needs from the environment comes
 * through here: the document and window of the host (never the page-wide globals), the id
 * namespace, the labels for the UI language, the clock, the equation renderer, and the lists of
 * work that must finish before the slide counts as drawn. */
import type { Deck, Link } from "../model/types";
import type { RenderLabels } from "./labels";

export const SVG_NS = "http://www.w3.org/2000/svg";

/** Draws one TeX equation into `target`. May throw; the caller then shows the TeX source. */
export type MathRender = (tex: string, target: HTMLElement) => void;

/** Supplies the equation renderer. It is called at most once per renderPage() and only when the
 *  page has an equation, so a heavy library can be loaded lazily. A rejection means "no equation
 *  renderer": every equation on the page shows its TeX source as plain text. */
export type MathLoader = () => MathRender | Promise<MathRender>;

/** Something that did not draw as intended. Rendering never throws for these; it draws a fallback
 *  and reports here. */
export interface RenderProblem {
	readonly kind: "math" | "chart" | "image";
	/** Id of the element in the deck. */
	readonly elementId: string;
	readonly message: string;
}

interface MathJob {
	readonly target: HTMLElement;
	readonly tex: string;
	readonly elementId: string;
}

export interface RenderContext {
	readonly deck: Deck;
	readonly doc: Document;
	readonly win: Window & typeof globalThis;
	readonly labels: RenderLabels;
	/** The caller's id prefix, reduced to letters, digits, "_" and "-". */
	readonly idPrefix: string;
	/** BCP 47 language of the environment; dates of decks without a language use it. */
	readonly lang: string;
	readonly now: Date;
	readonly math: MathLoader;
	/** Draw charts as pictures at this many pixels per slide pixel (RenderOptions.chartPictures); live when absent. */
	readonly chartPictures?: number | undefined;
	/** Id of the element being drawn, for problem reports. */
	elementId: string;
	/** Element edited in place (RenderOptions.editingId), or null. */
	readonly editingId: string | null;
	/** Equations waiting for the renderer (see runMath). */
	readonly mathJobs: MathJob[];
	/** Images, charts and the background: renderPage() waits for all of them. */
	readonly pending: Promise<void>[];
	readonly problems: RenderProblem[];
	/** Chart instances created by this call; disposed when the host is drawn again. */
	readonly charts: { dispose(): void }[];
	/** Told of every node that carries a link (RenderOptions.onLink). */
	readonly onLink?: ((node: HTMLElement, link: Link) => void) | undefined;
	/** Returns a new id, unique in the document, for an SVG definition (gradient, marker). */
	readonly defId: (kind: string) => string;
}

export function el<K extends keyof HTMLElementTagNameMap>(ctx: RenderContext, tag: K, className?: string): HTMLElementTagNameMap[K] {
	const n = ctx.doc.createElement(tag);
	if (className) n.className = className;
	return n;
}

export function svgEl<K extends keyof SVGElementTagNameMap>(ctx: RenderContext, tag: K): SVGElementTagNameMap[K] {
	return ctx.doc.createElementNS(SVG_NS, tag);
}

/** Sets several SVG attributes; numbers are written the way String() writes them. */
export function attrs(node: Element, values: Readonly<Record<string, string | number>>): void {
	for (const k of Object.keys(values)) node.setAttribute(k, String(values[k]));
}

/** Resolves after `ms`, using the host window's timer. */
export function delay(ctx: RenderContext, ms: number): Promise<void> {
	return new Promise((resolve) => {
		ctx.win.setTimeout(resolve, ms);
	});
}

/** Waits for `p` but never longer than `ms`; never rejects. */
export function settle(ctx: RenderContext, p: Promise<unknown>, ms: number): Promise<void> {
	return Promise.race([p.then(noop, noop), delay(ctx, ms)]);
}

function noop(): void {
	/* waited for, result unused */
}

/** settle() that clears its timer when `p` is first. */
export function settleClean(ctx: RenderContext, p: Promise<unknown>, ms: number): Promise<void> {
	return new Promise((resolve) => {
		const timer = ctx.win.setTimeout(resolve, ms);
		const done = (): void => {
			ctx.win.clearTimeout(timer);
			resolve();
		};
		p.then(done, done);
	});
}

export function errorText(e: unknown): string {
	return e instanceof Error ? e.message : String(e);
}

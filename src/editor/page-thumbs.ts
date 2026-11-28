/* Thumbnails of the page list. A thumbnail is the page drawn by the core renderer (the same function
 * that draws the slide, so master elements, backgrounds, charts and fonts match) into a small host
 * and scaled down with a CSS transform. Drawing is queued one page at a time, only for pages whose
 * content changed since they were last drawn, and a changed page waits a moment so that a drag or a
 * burst of typing does not redraw it every frame. */
import { clearPage, renderPage } from "../core/render";
import type { Deck, Page } from "../core/model/types";
import type { EditorInstance } from "./instance";

/** Width of a thumbnail: the list column is 150 px wide, minus its border, padding and a scrollbar. */
export const THUMB_W = 112;
/** How long a page whose thumbnail is out of date waits before it is drawn again. */
const REDRAW_DELAY_MS = 200;
const LONG_STRING = 256;

export interface ThumbNode {
	/** `page-thumb`: the box that clips and dims. */
	box: HTMLElement;
	/** Where the core draws the page; scaled to fit the box. */
	host: HTMLElement;
	/** What the page was last drawn from ("" = never drawn). */
	sig: string;
}

export interface ThumbQueue {
	timer: number | null;
	chain: Promise<void>;
}

export const newThumbQueue = (): ThumbQueue => ({ timer: null, chain: Promise.resolve() });

/** Long strings (embedded images) are cut to their ends and length: comparing every byte of a deck
 *  full of pictures on every draw would cost more than the picture is worth. */
function short(_key: string, v: unknown): unknown {
	return typeof v === "string" && v.length > LONG_STRING ? `${String(v.length)}:${v.slice(0, 64)}${v.slice(-64)}` : v;
}

/** What a thumbnail depends on: the page, its place (the page number), and the deck's other parts
 *  (master, stage, footers, fonts), which is the same for every page. */
function signature(rest: string, page: Page, index: number): string {
	return `${String(index)}|${JSON.stringify(page, short)}|${rest}`;
}

/** Box and host sized for the deck's stage: the host is the stage at 1:1, scaled to the box. */
export function sizeThumb(node: ThumbNode, stage: Deck["stage"]): void {
	const scale = THUMB_W / stage.w;
	const height = Math.max(24, Math.round(stage.h * scale));
	node.box.style.width = `${String(THUMB_W)}px`;
	node.box.style.height = `${String(height)}px`;
	node.host.style.width = `${String(stage.w)}px`;
	node.host.style.height = `${String(stage.h)}px`;
	node.host.style.transform = `scale(${String(scale)})`;
}

async function drawOne(ed: EditorInstance, node: ThumbNode, id: string): Promise<void> {
	/* The deck may have changed since this was queued: find the page's place now. */
	const index = ed.deck.pages.findIndex((p) => p.id === id);
	if (ed.isDestroyed() || index < 0) return;
	const drawn = renderPage(ed.deck, index, node.host, { idPrefix: `${ed.idPrefix}-th`, lang: ed.envLang, defaults: ed.defaults });
	/* renderPage() builds the slide before its first await: take the element ids off it at once, so
	   a thumbnail is never found as the slide's element with that id. */
	dropIds(node.host);
	await drawn;
	dropIds(node.host);
}

/** A thumbnail is a picture: its elements must not answer to the ids of the real ones. */
function dropIds(host: HTMLElement): void {
	for (const n of Array.from(host.querySelectorAll("[data-id]"))) n.removeAttribute("data-id");
}

/** Queues a draw for every page whose thumbnail is out of date (right away when it has never been
 *  drawn, after a short wait otherwise); several calls in a row share one wait. */
export function scheduleThumbs(ed: EditorInstance): void {
	const q = ed.pagesState.queue;
	const fresh = ed.deck.pages.some((p) => (ed.pagesState.nodes.get(p.id)?.thumb.sig ?? "") === "");
	if (q.timer !== null) ed.win.clearTimeout(q.timer);
	q.timer = ed.win.setTimeout(() => {
		runThumbs(ed);
	}, fresh ? 0 : REDRAW_DELAY_MS);
}

/** Draws the out-of-date thumbnails now, one after the other. */
export function runThumbs(ed: EditorInstance): void {
	const q = ed.pagesState.queue;
	if (q.timer !== null) ed.win.clearTimeout(q.timer);
	q.timer = null;
	if (ed.isDestroyed()) return;
	const { pages, ...others } = ed.deck;
	const rest = JSON.stringify(others, short);
	pages.forEach((page, index) => {
		const node = ed.pagesState.nodes.get(page.id)?.thumb;
		if (!node) return;
		const sig = signature(rest, page, index);
		if (sig === node.sig) return;
		node.sig = sig;
		sizeThumb(node, ed.deck.stage);
		q.chain = q.chain.then(() => drawOne(ed, node, page.id)).catch(() => undefined);
	});
}

/** Resolves when every thumbnail that is out of date has been drawn (tests, and callers that
 *  measure the list). */
export function thumbsSettled(ed: EditorInstance): Promise<void> {
	if (ed.pagesState.queue.timer !== null) runThumbs(ed);
	return ed.pagesState.queue.chain;
}

/** Stops drawing and releases the charts of a thumbnail that is no longer shown. */
export function dropThumb(node: ThumbNode): void {
	clearPage(node.host);
}

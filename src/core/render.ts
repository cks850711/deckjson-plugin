/* The rendering entry point of the core. The comparison harness (a headless browser, see
 * tests/README.md) loads the browser bundle built by scripts/build-browser.mjs and calls, for
 * every page of a reference deck:
 *
 *   const { width, height } = await DeckJsonCore.renderPage(deck, pageIndex, host, { idPrefix });
 *
 * then screenshots `width` x `height` pixels from the top-left corner of `host` and compares them
 * with what the reference implementation draws for the same page. The editor and the shell will
 * call the same function, so whatever passes the comparison is what users see. */

/** Options the caller passes in. Everything instance-specific comes from here, never from globals. */
export interface RenderOptions {
	/** Prefix for every id the renderer creates (gradients, markers, clip paths). Each open deck uses
	 *  its own prefix, so two decks on screen never pick up each other's definitions. */
	readonly idPrefix: string;
}

/** Size of the rendered slide in CSS pixels; equals the deck's stage size. */
export interface RenderResult {
	readonly width: number;
	readonly height: number;
}

/** Thrown by entry points that exist as an interface but have no implementation yet. The harness
 *  reports it as "not implemented" instead of as a rendering failure. */
export class NotImplementedError extends Error {
	constructor(what: string) {
		super(`${what} is not implemented yet`);
		this.name = "NotImplementedError";
	}
}

/**
 * Draws one page of a deck into `host`, replacing whatever `host` contained.
 *
 * Contract (checked by the comparison harness):
 * - `deck` is the parsed deck JSON exactly as read from the file; the renderer normalizes it itself
 *   and never mutates it.
 * - `pageIndex` is 0-based.
 * - After the returned promise settles, `host` shows the slide at 1:1 scale with its top-left corner
 *   at the top-left corner of `host`, including the page background, master elements and page number;
 *   fonts, images and charts are loaded. Editing aids (selection, guides, grid) are not drawn.
 * - Every drawn element has a root node carrying `data-id` (the element's id in the deck), so the
 *   harness can report which element differs.
 * - New nodes are created through `host.ownerDocument`; nothing is attached outside `host`.
 */
export function renderPage(deck: unknown, pageIndex: number, host: HTMLElement, options: RenderOptions): Promise<RenderResult> {
	void deck;
	void pageIndex;
	void host;
	void options;
	return Promise.reject(new NotImplementedError("renderPage"));
}

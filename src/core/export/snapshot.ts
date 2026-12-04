/* One page of a deck as a PNG or JPEG (snapshots, K40). The page is drawn by the core's own
 * renderer into a node off screen (the slide on screen is never touched, so the selection, the
 * zoom, the editing aids and the undo history stay as they are), written out as an SVG and painted
 * on a canvas (render/raster.ts). The node is removed again whatever happens. */
import { snapPixels, type SnapFormat } from "../model/snapshot";
import type { Deck } from "../model/types";
import { rasterizeSvg, slideSvg } from "../render/raster";
import { renderPage, type RenderOptions } from "../render";
import { openScratch } from "./measure";

export interface SnapshotOptions extends RenderOptions {
	readonly format: SnapFormat;
	/** How many times as big as the stage the picture is. */
	readonly scale: number;
}

/** The picture of page `pageIndex` of `deck` (already normalized), as a Blob made by the window of
 *  `doc`. Rejects when the page does not exist or the browser cannot draw it. */
export async function snapshotPage(deck: Deck, pageIndex: number, doc: Document, options: SnapshotOptions): Promise<Blob> {
	const win = doc.defaultView;
	if (!win) throw new Error("snapshotPage: the document needs a window");
	const page = deck.pages[pageIndex];
	if (!page) throw new RangeError(`snapshotPage: page ${String(pageIndex)} does not exist (${String(deck.pages.length)} pages)`);
	const { format, scale, ...render } = options;
	const scratch = openScratch(doc);
	try {
		await renderPage(deck, pageIndex, scratch.node, render);
		const root = scratch.node.firstElementChild;
		if (!(root instanceof win.HTMLElement)) throw new Error("snapshotPage: the page did not draw");
		const svg = slideSvg(root, deck.stage, scale);
		return await rasterizeSvg(win, svg, snapPixels(deck.stage, scale), format, page.bg || "FFFFFF");
	} finally {
		scratch.dispose();
	}
}

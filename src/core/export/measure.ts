/* What the export needs from drawing: table row heights as drawn (rows grow with wrapped text),
 * charts as PNG, and a placeholder video cover. All of it is drawn by the core's own renderer into
 * one scratch node the caller's document lends for the duration of the export, and removed again;
 * nothing else on the page is touched. */
import type { ChartElement, Page } from "../model/types";
import { elTypeOk } from "../model/normalize-elements";
import { chartDataUrl } from "../render/chart";
import { clearPage, renderPage, type RenderOptions } from "../render";

/** The resolution of chart images, as in the reference implementation. */
const CHART_PIXEL_RATIO = 3;

export interface Scratch {
	readonly doc: Document;
	readonly node: HTMLDivElement;
	dispose(): void;
}

/** A node off screen, attached under `parent` (default: the document's body) so it can be laid out. */
export function openScratch(doc: Document, parent?: HTMLElement): Scratch {
	const node = doc.createElement("div");
	const place: readonly (readonly [string, string])[] = [["position", "fixed"], ["left", "-20000px"], ["top", "0"]];
	for (const [k, v] of place) node.style.setProperty(k, v);
	(parent ?? doc.body).appendChild(node);
	return {
		doc,
		node,
		dispose: () => {
			clearPage(node);
			node.remove();
		},
	};
}

/** Whether the page has a visible table of its own (master elements are not measured). */
export function hasOwnTable(page: Page): boolean {
	return page.elements.some((e) => !e.hidden && elTypeOk(e.type) && e.type === "table");
}

/* Row heights of the page's own tables, as drawn. Master elements are drawn too but not measured:
   the reference implementation looks tables up among page elements only, so a table on the master
   always exports with its stored heights. */
export async function measureTables(s: Scratch, deck: unknown, pageIndex: number, options: RenderOptions): Promise<Map<string, number[]>> {
	await renderPage(deck, pageIndex, s.node, options);
	const out = new Map<string, number[]>();
	for (const box of Array.from(s.node.querySelectorAll<HTMLElement>(".el[data-id]"))) {
		const id = box.dataset.id ?? "";
		const table = box.querySelector("table");
		if (!table || out.has(id)) continue;
		out.set(id, Array.from(table.querySelectorAll("tr")).map((tr) => tr.offsetHeight));
	}
	clearPage(s.node);
	return out;
}

export function chartPng(s: Scratch, ch: ChartElement, maps: Readonly<Record<string, unknown>> | undefined, idPrefix: string): string {
	return chartDataUrl(s.node, ch, maps, idPrefix, CHART_PIXEL_RATIO);
}

/** A dark cover with a play mark and the label, for a video without a cover image. */
export function fallbackCover(doc: Document, w: number, h: number, label: string): string {
	const cv = doc.createElement("canvas");
	cv.width = Math.max(160, Math.round(w));
	cv.height = Math.max(90, Math.round(h));
	const c = cv.getContext("2d");
	if (!c) return cv.toDataURL("image/png");
	c.fillStyle = "#20242c";
	c.fillRect(0, 0, cv.width, cv.height);
	const r = Math.min(cv.width, cv.height) * 0.16;
	const cx = cv.width / 2;
	const cy = cv.height / 2 - (label ? 8 : 0);
	c.fillStyle = "rgba(255,255,255,.82)";
	c.beginPath();
	c.moveTo(cx - r * 0.5, cy - r);
	c.lineTo(cx + r * 0.75, cy);
	c.lineTo(cx - r * 0.5, cy + r);
	c.closePath();
	c.fill();
	if (label) {
		c.fillStyle = "rgba(255,255,255,.7)";
		c.font = `${Math.max(11, Math.round(cv.height * 0.06))}px sans-serif`;
		c.textAlign = "center";
		c.fillText(String(label).slice(0, 40), cx, cy + r + Math.round(cv.height * 0.12));
	}
	return cv.toDataURL("image/png");
}

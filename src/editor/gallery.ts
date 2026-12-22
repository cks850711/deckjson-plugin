/* The shape gallery: a panel under the toolbar listing the line kinds and the 176 preset shapes by
 * category, with a drawn preview on every button. Choosing one inserts it and closes the panel.
 * The previews are drawn from the same geometry as the slide, so what is picked is what is
 * inserted. The panel is built when it opens and removed when it closes. */
import { presetPaths, shadeFill, shapePaths } from "../core/model/geom";
import { custSample, galleryShapes } from "../core/model/insert";
import { LINE_KINDS, SHAPES, adjCount } from "../core/model/shapes";
import { insertShape } from "./actions";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { categoryName, shapeName } from "./shape-names";

const SVG_NS = "http://www.w3.org/2000/svg";
const THUMB = 40;
const MAX = 34;
const FILL = "d7dae0";
const STROKE = "8b9099";

function svgNode(doc: Document, tag: string, attrs: Record<string, string | number>): SVGElement {
	const n = doc.createElementNS(SVG_NS, tag);
	for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
	return n;
}

/** A preview of one shape: a line kind as a small line or elbow, a preset scaled to fit (its
 *  proportions kept within 1.5 to 1 so that very flat or tall shapes stay readable). */
function thumb(doc: Document, key: string): SVGElement {
	const svg = svgNode(doc, "svg", { width: THUMB, height: THUMB, viewBox: `0 0 ${String(THUMB)} ${String(THUMB)}` });
	const line = LINE_KINDS[key];
	const size = SHAPES[key]?.size ?? [1, 1];
	const ratio = Math.min(1.5, Math.max(1 / 1.5, size[0] / size[1]));
	const [nw, nh] = line ? [MAX, key.startsWith("elbow") ? MAX * 0.72 : MAX * 0.66] : ratio >= 1 ? [MAX, MAX / ratio] : [MAX * ratio, MAX];
	const sc = MAX / Math.max(nw, nh);
	const dw = nw * sc;
	const dh = nh * sc;
	const ox = (THUMB - dw) / 2;
	const oy = (THUMB - dh) / 2;
	if (line) {
		const ink = { stroke: `#${FILL}`, "stroke-width": 2, "stroke-linejoin": "round", fill: "none" };
		if (line.pptx === "bentConnector3") {
			const bx = ox + dw / 2;
			svg.appendChild(svgNode(doc, "polyline", { ...ink, points: `${String(ox)},${String(oy)} ${String(bx)},${String(oy)} ${String(bx)},${String(oy + dh)} ${String(ox + dw)},${String(oy + dh)}` }));
		} else {
			svg.appendChild(svgNode(doc, "line", { ...ink, x1: ox, y1: oy + dh, x2: ox + dw, y2: oy }));
		}
		return svg;
	}
	const paths = key === "custGeom" ? shapePaths({ shape: key, points: custSample(dw, dh), w: dw, h: dh, pathW: dw, pathH: dh }) : presetPaths(key, dw, dh);
	const at = `translate(${String(ox)},${String(oy)})`;
	for (const p of paths) if (p.fill !== "none") svg.appendChild(svgNode(doc, "path", { d: p.d, fill: shadeFill(FILL, p.fill), transform: at }));
	for (const p of paths) if (!p.noStroke) svg.appendChild(svgNode(doc, "path", { d: p.d, fill: "none", stroke: `#${STROKE}`, "stroke-width": 1, "stroke-linejoin": "round", transform: at }));
	return svg;
}

function option(ed: EditorInstance, key: string): HTMLElement {
	const hasAdj = adjCount(key) > 0;
	const b = h(ed.doc, "button", { cls: "dje-shape-btn", role: "shape-option", attrs: { "data-shape": key, title: shapeName(ed.t, ed.lang, key) + (hasAdj ? ed.t("（支援黃點微調）") : "") } });
	b.appendChild(thumb(ed.doc, key));
	b.addEventListener("click", () => {
		closeGallery(ed);
		insertShape(ed, key);
	});
	return b;
}

function section(ed: EditorInstance, title: string, keys: readonly string[]): HTMLElement[] {
	const head = h(ed.doc, "div", { cls: "dje-gallery-head", text: title + ed.t("（{0}）", keys.length) });
	return [head, h(ed.doc, "div", { cls: "dje-gallery-row" }, keys.map((k) => option(ed, k)))];
}

export function closeGallery(ed: EditorInstance): boolean {
	if (!ed.gallery) return false;
	ed.gallery.remove();
	ed.gallery = null;
	return true;
}

/** Opens the gallery, or closes it when it is open. */
export function toggleGallery(ed: EditorInstance): void {
	if (closeGallery(ed)) return;
	const g = galleryShapes();
	const close = h(ed.doc, "button", { cls: "dje-gallery-close", role: "shape-close", text: "×", attrs: { title: ed.t("關閉") } });
	close.addEventListener("click", () => closeGallery(ed));
	const top = h(ed.doc, "div", { cls: "dje-gallery-top" }, [h(ed.doc, "b", { text: ed.t("插入形狀") }), close]);
	const body = h(ed.doc, "div", { cls: "dje-gallery-body" }, [
		...section(ed, ed.t("線條"), g.lines),
		...g.categories.flatMap((c) => section(ed, categoryName(ed.t, c.code), c.keys)),
		...section(ed, ed.t("自訂幾何"), ["custGeom"]),
	]);
	ed.gallery = h(ed.doc, "div", { cls: "dje-gallery", role: "shape-gallery" }, [top, body]);
	ed.layout.stagecol.parentElement?.appendChild(ed.gallery);
}

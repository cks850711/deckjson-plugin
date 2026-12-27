/* One deck element -> one export-library call on the slide. */
import { assetHash, dataUrlDecode, MIME2EXT } from "../io/asset";
import { SHADOW_DEF, VERT_MODES, dashKind, pt2px, px2in } from "../model/constants";
import { normAng, OOX_DEG } from "../model/geom-types";
import { custScale } from "../model/geom";
import { LINE_KINDS, SHAPES, lineArrows } from "../model/shapes";
import { maxPt } from "../model/text";
import type { ChartElement, DeckElement, ElementLink, ImageElement, PathPoint, ShapeElement, TextElement, VideoElement } from "../model/types";
import { own } from "../model/util";
import { errorText } from "../render/context";
import { cropIsEmpty, cropOf, durText, isDataImage } from "../render/media";
import type { ExportContext, SlideSink } from "./context";
import { libraryValues } from "./chart-values";
import { nativeMap } from "./native-chart";
import { CHART_PLACEHOLDER } from "./placeholder";
import { parasToPptx, type Opts } from "./runs";
import { addTableToSlide } from "./table";
import { xmlAttr } from "./xml";

const VALIGN: Readonly<Record<string, string>> = { top: "top", middle: "middle", bottom: "bottom" };

/** Native outer shadow only: the library writes an invalid closing tag for inner shadows. */
export function shadowOpt(el: DeckElement): Opts | undefined {
	const s = el.shadow;
	if (!s) return undefined;
	return { type: "outer", blur: s.blur ?? SHADOW_DEF.blur, offset: s.offset ?? SHADOW_DEF.offset, angle: Math.round(s.angle ?? SHADOW_DEF.angle), color: s.color || SHADOW_DEF.color, opacity: s.opacity ?? SHADOW_DEF.opacity };
}

/* Element links go through the library only for images and shapes. Its addText path is broken: the
   loop that registers link relationships only looks at run-level links, so an element-level link
   on addText is written as r:id="rIdundefined" (a dangling relationship PowerPoint calls damage)
   and is also pushed down onto every run with an underline. Text boxes and filled shapes therefore
   get their link added after export (see the slide post-processing); isTextPath() tells which. */
export function isTextPath(el: { type: unknown; shape?: unknown }): boolean {
	return el.type === "text" || (el.type === "shape" && !own(LINE_KINDS, el.shape));
}

function linkOpt(l: ElementLink | undefined): Opts | undefined {
	if (!l) return undefined;
	const o: Opts = l.url ? { url: l.url } : { slide: Math.max(1, Math.round(l.slide ?? 0) || 1) };
	if (l.tooltip) o.tooltip = l.tooltip;
	return o;
}

/* The link of a picture (images, chart images, video covers). The library writes a picture link's
   address into the .rels Target as it is, unlike the links of shapes and runs, which it escapes; an
   "&" made the part malformed and a quote could add relationships. So it is escaped here, and only
   here. The tooltip it escapes itself in every case. */
function pictureLinkOpt(l: ElementLink | undefined): Opts | undefined {
	const o = linkOpt(l);
	if (o && typeof o.url === "string") o.url = xmlAttr(o.url);
	return o;
}

/* Media dedupe key. The library dedupes media by options.path, and with data only (no path) it
   never matches, so the same picture was stored once per use: in the reference test deck 26 media
   files held 7 distinct images. The content hash is handed over as a fake path: same content, same
   path, one file. The bytes still come from data; the library only fetches a path when data is
   missing. ⚠ Dedupe works within one slide only (the library keeps media per slide). ⚠ The library
   also writes this path as the picture's descr when there is no alt text; the slide post-processing
   clears exactly the paths handed out here (isInternalMediaPath). SVG goes through the library's
   own PNG conversion and is not deduped. */
export function mediaPath(ctx: ExportContext, dataUrl: unknown): string | null {
	if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:")) return null;
	const mime = /^data:([^;,]+)/.exec(dataUrl.slice(0, dataUrl.indexOf(",")))?.[1] ?? "";
	const ext = own(MIME2EXT, mime);
	if (!ext || ext === "svg") return null;
	let v = ctx.mediaPaths.get(dataUrl);
	if (!v) {
		const d = dataUrlDecode(dataUrl);
		if (!d) return null;
		v = `${assetHash(d.bytes)}.${ext}`;
		ctx.mediaPaths.set(dataUrl, v);
	}
	return v;
}

export function isInternalMediaPath(ctx: ExportContext, v: string): boolean {
	return v === "preencoded.png" || [...ctx.mediaPaths.values()].includes(v);
}

const transparency = (el: DeckElement): number => (el.opacity !== null && el.opacity !== undefined && el.opacity < 100 ? 100 - el.opacity : 0);

function frame(el: DeckElement): Opts {
	return { x: px2in(el.x), y: px2in(el.y), w: px2in(el.w), h: px2in(el.h), objectName: el.id };
}

/** Effects shared by images, chart images and video covers. */
function imageEffects(el: DeckElement, o: Opts): Opts {
	const tr = transparency(el);
	const sh = shadowOpt(el);
	const lk = pictureLinkOpt(el.link);
	if (tr) o.transparency = tr;
	if (sh) o.shadow = sh;
	if (lk) o.hyperlink = lk;
	return o;
}

/* A local video is never embedded: only its cover, with a note in the alt text, in the page notes
   and in the export problems. An online video is a link plus a cover, no video bytes. A video
   without a cover gets a drawn one (no request, not the library's built-in placeholder). */
function addVideo(ctx: ExportContext, slide: SlideSink, el: VideoElement, pend: string[]): void {
	const L = ctx.labels;
	const name = el.src?.name || L.video;
	// Only an embedded cover counts; normalization keeps any string so that saving gives it back
	const cover = isDataImage(el.cover) ? el.cover : ctx.cover(el.w, el.h, el.mode === "online" ? L.youtube : name);
	if (el.mode === "online") {
		slide.addMedia({ ...frame(el), type: "online", link: el.embed, cover, ...(el.alt ? { altText: el.alt } : {}) });
		return;
	}
	const dur = durText(el);
	const tip = L.videoToInsert(name + (dur ? L.paren(dur) : ""));
	slide.addImage(imageEffects(el, { ...frame(el), data: cover, altText: el.alt ? el.alt + L.paren(tip) : tip }));
	pend.push(tip);
	ctx.problems.push({ kind: "video", page: ctx.page, elementId: el.id, detail: name });
}

/* Crop: the library computes srcRect as l = x / w, r = (w - (x + w_)) / w and takes the final size
   from sizing.w/h. So w/h must be the virtual original size that, cropped, exactly fills the frame:
   vw = W / (1 - l - r), the same formula the canvas uses (imgGeom), so the two cannot drift. */
function addImage(ctx: ExportContext, slide: SlideSink, el: ImageElement): void {
	const o: Opts = { ...frame(el), data: el.dataUrl };
	const mp = mediaPath(ctx, el.dataUrl);
	if (mp) o.path = mp;
	const cr = cropOf(el);
	if (!cropIsEmpty(cr)) {
		const W = px2in(el.w);
		const H = px2in(el.h);
		const vw = W / Math.max(0.02, 1 - cr.l - cr.r);
		const vh = H / Math.max(0.02, 1 - cr.t - cr.b);
		o.w = vw;
		o.h = vh;
		o.sizing = { type: "crop", x: vw * cr.l, y: vh * cr.t, w: W, h: H };
	}
	if (el.round) o.rounding = true;
	if (el.alt) o.altText = el.alt;
	if (el.rot) o.rotate = el.rot;
	if (el.flipH) o.flipH = true;
	if (el.flipV) o.flipV = true;
	slide.addImage(imageEffects(el, o));
}

/* The native flag is only the intent: the mapping runs again at export, since the option may have
   changed after ticking it. A chart that no longer maps exports as an image and is reported; so is
   one the mapping or the library throws for. Returns whether the chart was written natively. */
function addNativeChart(ctx: ExportContext, slide: SlideSink, el: ChartElement): boolean {
	const note = (detail: string): false => {
		ctx.problems.push({ kind: "native-chart", page: ctx.page, elementId: el.id, detail });
		return false;
	};
	try {
		const m = nativeMap(el.option, ctx.labels);
		if (!m.ok) return note(m.reason);
		if (ctx.noNative) return note("writeFailed");
		const o: Opts = { ...frame(el), ...m.opts };
		if (el.alt) o.altText = el.alt;
		if (!o.layout) o.layout = plotArea(el, o);
		slide.addChart(m.type, m.data.map((d) => ({ ...d, values: libraryValues(d.values) })), o);
		ctx.native.count++;
		if (m.lineSeries) ctx.lineSeries.set(`${ctx.page}:${el.id}`, m.lineSeries);
		ctx.chartExtras.set(`${ctx.page}:${el.id}`, m.extras);
		return true;
	} catch {
		return note("error");
	}
}

/* A chart that cannot be drawn (ECharts rejects a value in its option) must not stop the export:
   the other elements and pages are written as usual, and the chart's frame gets a placeholder
   picture, with the notice in its alt text and in the export problems. */
async function addChart(ctx: ExportContext, slide: SlideSink, el: ChartElement): Promise<void> {
	if (el.native && addNativeChart(ctx, slide, el)) return;
	let data = CHART_PLACEHOLDER;
	let alt = el.alt;
	try {
		data = await ctx.chartPng(el);
	} catch (e) {
		const tip = ctx.labels.chartFailed;
		alt = el.alt ? el.alt + ctx.labels.paren(tip) : tip;
		ctx.problems.push({ kind: "chart", page: ctx.page, elementId: el.id, detail: errorText(e).slice(0, 300) });
	}
	const o: Opts = { ...frame(el), data };
	const tr = transparency(el);
	if (tr) o.transparency = tr;
	if (alt) o.altText = alt;
	const sh = shadowOpt(el);
	if (sh) o.shadow = sh;
	const lk = pictureLinkOpt(el.link);
	if (lk) o.hyperlink = lk;
	slide.addImage(o);
}

/* The plot area is fixed: left free, PowerPoint resizes it with the legend and axis labels, the
   largest difference from the canvas. The chart's grid is used when set. The top edge leaves room
   for the title, which PowerPoint lays out itself (pie and doughnut charts filling the plot area
   overlapped it); how much follows the title size, at least 0.14 for the title box's own padding. */
function plotArea(el: ChartElement, o: Opts): Opts {
	const op = el.option as { grid?: Record<string, unknown> } | null;
	const g = op && typeof op === "object" ? op.grid : undefined;
	const fr = (v: unknown, tot: number, d: number): number => (typeof v === "number" ? Math.max(0, Math.min(0.4, v / tot)) : d);
	const L = fr(g?.left, el.w, 0.06);
	const R = fr(g?.right, el.w, 0.04);
	const tTop = o.showTitle ? Math.min(0.35, Math.max(0.14, (pt2px(Number(o.titleFontSize) || 14) * 2.4) / el.h)) : 0.08;
	const T = fr(g?.top, el.h, tTop);
	const B = fr(g?.bottom, el.h, o.showLegend ? 0.16 : 0.08);
	return { x: L, y: T, w: Math.max(0.2, 1 - L - R), h: Math.max(0.2, 1 - T - B) };
}

function addLine(slide: SlideSink, el: ShapeElement): void {
	const k = own(LINE_KINDS, el.shape);
	if (!k) return;
	const line: Opts = { color: el.lineColor || "333333", width: el.linePt || 1.5, dashType: dashKind(el).key };
	const o: Opts = { ...frame(el), line };
	const heads = lineArrows(el);
	if (heads?.begin) line.beginArrowType = "triangle";
	if (heads?.end) line.endArrowType = "triangle";
	if (el.flipH) o.flipH = true;
	if (el.flipV) o.flipV = true;
	const tr = transparency(el);
	if (tr) line.transparency = tr;
	const sh = shadowOpt(el);
	if (sh) o.shadow = sh;
	const lk = linkOpt(el.link);
	if (lk) o.hyperlink = lk;
	slide.addShape(k.pptx, o);
}

/* Custom geometry: path coordinates are scaled from pathW/pathH to w/h, then converted to inches.
   ⚠ The library's arcTo takes degrees and multiplies by 60000 itself; the deck stores 1/60000
   degree, so passing it on would multiply twice (270 degrees became 971978400000). The library also
   subtracts 360 only once, so stAng is normalized into [0, 360) first. */
function custPoints(el: ShapeElement, points: readonly PathPoint[]): Opts[] {
	const [csx, csy] = custScale(el);
	const ix = (v: unknown): number => px2in((Number(v) || 0) * csx);
	const iy = (v: unknown): number => px2in((Number(v) || 0) * csy);
	return points.map((pt) => {
		if ("close" in pt) return { close: true };
		const q: Opts = { x: ix(pt.x), y: iy(pt.y) };
		if (pt.moveTo) q.moveTo = true;
		const c = pt.curve;
		if (c) {
			if (c.type === "arc") q.curve = { type: c.type, wR: ix(c.wR), hR: iy(c.hR), stAng: normAng(c.stAng) / OOX_DEG, swAng: Math.max(-360, Math.min(360, c.swAng / OOX_DEG)) };
			else if (c.type === "cubic") q.curve = { type: c.type, x1: ix(c.x1), y1: iy(c.y1), x2: ix(c.x2), y2: iy(c.y2) };
			else q.curve = { type: c.type, x1: ix(c.x1), y1: iy(c.y1) };
		}
		return q;
	});
}

/* Text boxes and filled shapes go through addText with autofit off and fixed line spacing. margin
   is in points here (the library converts addText margins from points; table cell margins are in
   inches). The element line spacing is only the fallback: paragraphs override it. */
function textOpts(el: TextElement | ShapeElement): Opts {
	const tr = transparency(el);
	const o: Opts = { ...frame(el), valign: own(VALIGN, el.valign || "top"), margin: el.inset || 0, fit: "none", wrap: !el.nowrap, lineSpacing: Math.round(maxPt(el) * (el.lineSpacing || 1.2) * 10) / 10 };
	if (own(VERT_MODES, el.vert)) o.vert = el.vert; // written as is by the library: only known values
	// A gradient writes its first stop as a solid fill anchor, replaced by <a:gradFill> afterwards
	const fillCol = el.grad ? el.grad.stops[0]?.color : el.fill;
	if (fillCol) o.fill = { color: fillCol, ...(tr ? { transparency: tr } : {}) };
	if (el.lineColor !== null && el.lineColor !== undefined) o.line = { color: el.lineColor, width: el.linePt || 1, dashType: dashKind(el).key, ...(tr ? { transparency: tr } : {}) };
	const sh = shadowOpt(el);
	if (sh) o.shadow = sh;
	if ("rot" in el && el.rot) o.rotate = el.rot;
	return o;
}

function addTextBox(slide: SlideSink, el: TextElement | ShapeElement): void {
	const o = textOpts(el);
	if (el.type === "shape") {
		if (el.shape === "custGeom" && Array.isArray(el.points) && el.points.length) {
			o.shape = "custGeom";
			o.points = custPoints(el, el.points);
		} else o.shape = own(SHAPES, el.shape) ? el.shape : "rect";
		// roundRect corners and other adjust values are injected after export (avLst)
		if (el.flipH) o.flipH = true;
		if (el.flipV) o.flipV = true;
	}
	slide.addText(el.paras ? parasToPptx(el) : [{ text: "", options: { fontSize: 12 } }], o);
}

export async function addElToSlide(ctx: ExportContext, slide: SlideSink, el: DeckElement, pend: string[]): Promise<void> {
	switch (el.type) {
		case "table": return addTableToSlide(ctx, slide, el);
		case "video": return addVideo(ctx, slide, el, pend);
		case "image": return addImage(ctx, slide, el);
		case "chart": return addChart(ctx, slide, el);
		case "shape":
			if (own(LINE_KINDS, el.shape)) return addLine(slide, el);
			return addTextBox(slide, el);
		case "text": return addTextBox(slide, el);
	}
}

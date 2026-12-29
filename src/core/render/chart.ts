/*! Apache ECharts 5.5.1 | Apache License 2.0 | Copyright 2017-2024 The Apache Software Foundation.
 * This product includes software developed at The Apache Software Foundation (https://www.apache.org/). */
/* Charts are drawn by ECharts on a canvas. The option comes from the deck file, so it is untrusted:
 * chartSafeOption() removes what would turn its strings into markup, script URLs, downloads or
 * requests for images before ECharts sees it. */
import { init, registerMap } from "echarts/dist/echarts.esm.min.mjs";
import { isPlainGeoJson } from "../model/chart";
import type { ChartElement } from "../model/types";
import { cloneJson, hasOwn, isObj, isRec, type Rec } from "../model/util";
import { el, errorText, settle, settleClean, type RenderContext } from "./context";
import { isDataImage, urlForCheck } from "./media";

/** The initial animation takes about a second; give up waiting well after that. */
const CHART_WAIT_MS = 5000;
/** Loading an embedded image inside a chart, and the picture of a chart: neither goes over a network. */
const PICTURE_WAIT_MS = 5000;
const CHART_URL_OK = /^https?:/i;

// The data view writes these strings into an element's content: escaping & < > is enough.
const txt = (s: unknown): string => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function badLink(v: unknown): boolean {
	if (typeof v === "string") return !CHART_URL_OK.test(urlForCheck(v));
	return Array.isArray(v) && v.some((x) => !isRec(x));
}

const objs = (v: unknown): Rec[] => (Array.isArray(v) ? v : [v]).filter(isRec);

function safeToolbox(t: Rec): void {
	const feature = t.feature;
	if (!feature || typeof feature !== "object") return;
	const f = feature as Rec;
	delete f.saveAsImage;
	const dv = f.dataView;
	if (!isObj(dv)) return;
	if ("lang" in dv) {
		if (Array.isArray(dv.lang)) dv.lang = dv.lang.map(txt);
		else delete dv.lang;
	}
	if ("title" in dv) {
		if (typeof dv.title === "string") dv.title = txt(dv.title);
		else delete dv.title;
	}
}

/** The address ECharts loads for a symbol or icon string, or null when it is not an image symbol.
 *  Mirrors ECharts 5: createSymbol() first turns a leading "empty" plus one letter into that
 *  letter in lower case ("emptyImage://x" -> "image://x"), then any "image://" prefix is an image;
 *  the icon helpers check "image://" alone, which this covers too. */
export function chartSymbolImage(s: string): string | null {
	const t = s.startsWith("empty") ? s.charAt(5).toLowerCase() + s.slice(6) : s;
	return t.startsWith("image://") ? t.slice(8) : null;
}

/** Whether a string in the option would make ECharts load something other than an embedded image. */
function loadsAddress(k: string | null, v: string): boolean {
	if (k === "image" && !isDataImage(v)) return true;
	const src = chartSymbolImage(v);
	return src !== null && !isDataImage(src);
}

function walkSafe(node: unknown): void {
	if (Array.isArray(node)) {
		const list = node as unknown[];
		list.forEach((v, i) => {
			if (typeof v === "string" && loadsAddress(null, v)) list[i] = "none";
			else walkSafe(v);
		});
		return;
	}
	if (!node || typeof node !== "object") return;
	const o = node as Rec;
	for (const k of Object.keys(o)) {
		const v = o[k];
		if (typeof v === "string" && loadsAddress(k, v)) {
			delete o[k];
			continue;
		}
		if (k === "tooltip") for (const t of objs(v)) t.renderMode = "richText";
		if (k === "toolbox") for (const t of objs(v)) safeToolbox(t);
		if ((k === "link" || k === "sublink") && badLink(v)) {
			delete o[k];
			continue;
		}
		walkSafe(v);
	}
}

/* Checked against ECharts 5 on the canvas: without these steps, each of the following ran code
   from the option's strings.
   - Tooltips: with no renderMode the tooltip is HTML and a formatter string goes into the DOM as
     markup. Every object named tooltip becomes 'richText' (drawn on canvas), overriding 'html'.
     ECharts reads the merged renderMode once when it creates the tooltip, so every place must be
     changed: top level, arrays, baseOption, media[].option, timeline options[], series and data
     item formatters, legend.tooltip.
   - toolbox.feature.dataView: its three lang strings are written with innerHTML, with title as
     the fallback for an empty lang[0]. Both become escaped text; a lang that is not an array (an
     object {0: ...} is read as lang[0] too) is removed, a non-string title as well.
   - title.link / sublink and treemap / sunburst item links (nodeClick: 'link') open with
     window.open; a javascript: URL with target 'self' runs in the page, also with a tab inside or
     control characters in front. Only http(s) URLs stay, checked after urlForCheck(); arrays are
     stringified before opening, so arrays of non-objects go too (axisPointer.link is an array of
     objects and stays).
   - Images: ECharts (zrender) loads every string it is given as an image with new Image().src.
     Opening a deck must not make a request, so only data:image/ sources stay. Measured with every
     <img> src recorded (happy-dom, fake canvas): series and markLine symbols "image://...", also
     "emptyImage://..." and "emptyimage://...", legend.icon, toolbox feature icons,
     dataZoom.handleIcon, decal.symbol, graphic[].style.image, backgroundColor {image}, pattern
     fills itemStyle.color {image} and rich text backgroundColor {image} each requested their
     address. Rather than list these places (ECharts has many more symbol and icon options), the
     walk checks every string: under a key named image, or reading as an image symbol. Such a key
     is removed (ECharts falls back to its default symbol, or no image); in a list, such as
     markLine.symbol [start, end], the item becomes "none" so the other positions keep their
     meaning.
   toolbox.feature.saveAsImage is removed as well: one click downloads a file whose name the deck
   chooses. Options that take functions (optionToContent) cannot be written in JSON.
   `op` must already be a copy; it is changed in place. */
export function chartSafeOption(op: unknown): unknown {
	walkSafe(op);
	return chartDropProtoTypes(op);
}

const protoName = (v: unknown): boolean => typeof v === "string" && Object.prototype.hasOwnProperty.call(Object.prototype, v);

function walkProto(node: unknown): void {
	if (Array.isArray(node)) {
		node.forEach(walkProto);
		return;
	}
	if (!node || typeof node !== "object") return;
	const o = node as Rec;
	for (const k of Object.keys(o)) {
		const v = o[k];
		if (k === "series") {
			if (Array.isArray(v)) o[k] = v.filter((s) => !(isRec(s) && protoName(s.type)));
			else if (isRec(v) && protoName(v.type)) {
				delete o[k];
				continue;
			}
		}
		if (k === "magicType" && isRec(v) && Array.isArray(v.type)) v.type = v.type.filter((t) => !protoName(t));
		walkProto(o[k]);
	}
}

/* ECharts looks series.type and magicType types up in its class table through the prototype chain:
   'constructor', 'toString', '__proto__' resolve to functions or objects and ECharts throws while
   using them as classes. Such series and magicType entries are removed, as if ECharts did not know
   them; other unknown names are left for ECharts. `op` must already be a copy. */
export function chartDropProtoTypes(op: unknown): unknown {
	walkProto(op);
	return op;
}

/* Maps are registered with ECharts under a name that carries the render's id prefix, and the
   option is rewritten to that name. ECharts keeps one registry per page, so with the deck's own
   names two open decks with a map of the same name would draw each other's geometry. */
function mapName(maps: Readonly<Record<string, unknown>> | undefined, idPrefix: string, name: unknown): string | null {
	if (typeof name !== "string" || !maps || !hasOwn(maps, name)) return null;
	// Whatever opened the deck, only GeoJSON reaches registerMap (S07)
	const geo = maps[name];
	if (!isRec(geo) || !isPlainGeoJson(geo)) return null;
	const key = `${idPrefix}:${name}`;
	try {
		registerMap(key, geo as unknown as Parameters<typeof registerMap>[1]);
	} catch {
		return null; // invalid GeoJSON: leave the name alone, ECharts reports the missing map
	}
	return key;
}

function renameMaps(maps: Readonly<Record<string, unknown>> | undefined, idPrefix: string, op: unknown): void {
	if (!isRec(op)) return;
	const fix = (o: Rec): void => {
		const key = mapName(maps, idPrefix, o.map);
		if (key) o.map = key;
	};
	for (const s of objs(op.series)) if (s.type === "map") fix(s);
	for (const g of objs(op.geo)) fix(g);
}

function waitFinished(ctx: RenderContext, inst: { on(ev: string, fn: () => void): void }): void {
	ctx.pending.push(settle(ctx, new Promise<void>((resolve) => inst.on("finished", resolve)), CHART_WAIT_MS));
}

type Chart = ReturnType<typeof init>;

/** Shows the error in the chart's place and reports it. */
function chartFailed(ctx: RenderContext, cd: HTMLElement, e: unknown, elementId = ctx.elementId): void {
	cd.textContent = ctx.labels.optionError(errorText(e));
	ctx.problems.push({ kind: "chart", elementId, message: errorText(e) });
}

export function renderChartInto(ctx: RenderContext, box: HTMLElement, ch: ChartElement): void {
	box.replaceChildren();
	const cd = el(ctx, "div");
	cd.style.cssText = `width:${ch.w}px;height:${ch.h}px;`;
	box.appendChild(cd);
	if (ctx.chartPictures !== undefined) {
		renderPicture(ctx, cd, ch, ctx.chartPictures);
		return;
	}
	let inst: Chart;
	try {
		inst = init(cd, null, { renderer: "canvas" });
	} catch (e) {
		chartFailed(ctx, cd, e);
		return;
	}
	ctx.charts.push(inst);
	try {
		const op = chartSafeOption(cloneJson(ch.option));
		renameMaps(ctx.deck.maps, ctx.idPrefix, op);
		// ⚠ Listen before setOption(): with animation off, "finished" fires synchronously inside it.
		waitFinished(ctx, inst);
		inst.setOption(op as Parameters<typeof inst.setOption>[0], true);
	} catch (e) {
		chartFailed(ctx, cd, e);
	}
}

/* Makes setOption() draw the finished chart before it returns. "animation" at the top is not enough:
   a series may switch its own on, a timeline or media option carries more of them, a force layout
   moves its nodes on a timer, and long series are drawn a part per frame (progressive). */
function finishAtOnce(op: unknown): void {
	if (!isRec(op)) return;
	for (const o of [op, ...objs([op.baseOption, ...objs(op.options), ...objs(op.media).map((m) => m.option)])]) {
		o.animation = false;
		for (const s of objs(o.series)) {
			s.animation = false;
			s.progressive = 0;
			if (s.type === "graph" || isRec(s.force)) s.force = { ...(isRec(s.force) ? s.force : {}), layoutAnimation: false };
		}
	}
}

/** The embedded images named in an option chartSafeOption() has been through. */
function embeddedImages(node: unknown, out: Set<string>): Set<string> {
	if (typeof node === "string") {
		const src = chartSymbolImage(node) ?? node;
		if (isDataImage(src)) out.add(src);
	} else if (node && typeof node === "object") for (const v of Object.values(node)) embeddedImages(v, out);
	return out;
}

/** Resolves when `src` has loaded or failed. */
function loaded(ctx: RenderContext, src: string): Promise<void> {
	const img = new ctx.win.Image();
	return settleClean(
		ctx,
		new Promise<void>((resolve) => {
			img.onload = img.onerror = () => resolve();
			img.src = src;
		}),
		PICTURE_WAIT_MS,
	);
}

/** Draws the finished chart once and leaves only a picture of it in `cd`; the chart is disposed. */
function renderPicture(ctx: RenderContext, cd: HTMLElement, ch: ChartElement, ratio: number): void {
	let inst: Chart | null = null;
	const drop = (): void => {
		const was = inst;
		inst = null;
		try {
			was?.dispose();
		} catch {
			/* a chart that failed half way may fail here again; the error shown is the first one */
		}
	};
	/* Resolves when the picture shows. */
	const take = (): Promise<void> => {
		if (!inst) return Promise.resolve();
		inst.getZr().flush();
		/* The chart's canvases are at `ratio` already and carry the option's background: they are
		   copied pixel by pixel, onto nothing. */
		const cv = inst.renderToCanvas({ pixelRatio: ratio, backgroundColor: "rgba(0,0,0,0)" });
		const url = cv.width > 0 && cv.height > 0 ? cv.toDataURL("image/png") : "";
		drop();
		cd.replaceChildren();
		/* A chart without area has no picture, nor has a browser that cannot encode one. */
		if (!isDataImage(url) || url.endsWith(",")) return Promise.resolve();
		const img = el(ctx, "img");
		img.src = url;
		img.alt = "";
		img.style.cssText = `width:${cv.width / ratio}px;height:${cv.height / ratio}px;max-width:none;max-height:none`;
		cd.appendChild(img);
		return typeof img.decode === "function" ? settleClean(ctx, img.decode(), PICTURE_WAIT_MS) : Promise.resolve();
	};
	try {
		inst = init(cd, null, { renderer: "canvas", devicePixelRatio: ratio });
		const op = chartSafeOption(cloneJson(ch.option));
		renameMaps(ctx.deck.maps, ctx.idPrefix, op);
		finishAtOnce(op);
		inst.setOption(op as Parameters<Chart["setOption"]>[0], true);
		const images = [...embeddedImages(op, new Set())];
		if (!images.length) {
			ctx.pending.push(take());
			return;
		}
		/* ECharts asked for them first, so it has them once these have loaded. */
		ctx.charts.push({ dispose: drop });
		const id = ctx.elementId;
		const taken = Promise.all(images.map((src) => loaded(ctx, src))).then(take);
		ctx.pending.push(
			taken.catch((e: unknown) => {
				drop();
				chartFailed(ctx, cd, e, id);
			}),
		);
	} catch (e) {
		drop();
		chartFailed(ctx, cd, e);
	}
}

/** Draws the chart once, without animation, and returns it as a PNG data: URL with a transparent
 *  background at `pixelRatio` (the export uses 3). `parent` must be attached to a document so the
 *  chart can be laid out; the chart's node is removed again before returning. Throws when ECharts
 *  rejects the option. */
export function chartDataUrl(parent: HTMLElement, ch: ChartElement, maps: Readonly<Record<string, unknown>> | undefined, idPrefix: string, pixelRatio: number): string {
	const doc = parent.ownerDocument;
	const cd = doc.createElement("div");
	cd.style.cssText = `width:${ch.w}px;height:${ch.h}px;`;
	parent.appendChild(cd);
	try {
		const inst = init(cd, null, { renderer: "canvas" });
		try {
			const op = chartSafeOption(cloneJson(ch.option));
			renameMaps(maps, idPrefix, op);
			inst.setOption(Object.assign(op as object, { animation: false }) as Parameters<typeof inst.setOption>[0], true);
			return inst.getDataURL({ type: "png", pixelRatio, backgroundColor: "rgba(255,255,255,0)" });
		} finally {
			inst.dispose();
		}
	} finally {
		cd.remove();
	}
}

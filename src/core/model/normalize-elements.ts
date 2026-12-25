/* Element normalization. Each step mutates the element in place (normalizeDeck() works on its own
 * copy of the deck); the order of the steps matches the order in which keys end up in saved JSON. */
import { checkMapSeries, nativeChartOk, normChartColors, sampleChart, seriesList, type NormalizeReport } from "./chart";
import { DASH_KINDS, VERT_MODES } from "./constants";
import { DeckError } from "./errors";
import { ADJ_LIMIT, OOX_PCT } from "./geom-types";
import { mdToRuns } from "./markdown";
import { normCrop, normPoints, normVideo } from "./normalize-media";
import { normBorder, normElLink, normGrad, normParaOpts, normRunOpts, normShadow } from "./normalize-run";
import { LINE_KINDS, SHAPES, adjCount } from "./shapes";
import { defCell, normCell } from "./table";
import { mathPara, mathTex, mdMath, mkParas } from "./text";
import type { MarkdownOptions } from "./types";
import { arr, flag, isObj, num, own, str, type Rec } from "./util";

/** State shared by every element of one normalizeDeck() call. */
export interface ElementContext {
	/** Invalid element id -> replacement, shared by the master and all pages (see safeElId). */
	readonly idMap: Map<string, string>;
	readonly newId: (prefix: string) => string;
	readonly md: MarkdownOptions;
	readonly report: NormalizeReport;
	readonly maps: Rec | null;
	readonly isColor: (v: string) => boolean;
	readonly videoName: string;
	readonly sampleMonths: readonly string[];
}

/* Known element types. Elements of any other type (including a non-string type) are kept as they
   are, with only their id normalized: dropping them would lose content made by a newer version on
   the first save, and rejecting the whole deck would make the file (and its autosave) unopenable;
   older versions also saved such elements. */
const ELEMENT_TYPES: Readonly<Record<string, true>> = { text: true, shape: true, image: true, table: true, chart: true, video: true };
export const elTypeOk = (t: unknown): boolean => typeof t === "string" && !!own(ELEMENT_TYPES, t);

/* Element ids are limited to letters, digits, "_" and "-". Ids are used in attribute selectors and
   shown in the properties panel: a quote breaks the selector, markup in an id once ran as HTML.
   An invalid id gets a new one, and the same old id gets the same new id across the whole deck,
   because equal ids on different slides are what Morph pairs. Numeric ids become strings (dataset
   values are strings). Objects and arrays have no comparable "same old id" and each get a new one. */
const EL_ID_OK = /^[A-Za-z0-9_-]+$/;

export function safeElId(id: unknown, ctx: ElementContext): string {
	if (id === null || id === undefined || id === "") return ctx.newId("e");
	if (typeof id !== "string" && typeof id !== "number") return ctx.newId("e");
	const s = str(id);
	if (EL_ID_OK.test(s)) return s;
	const known = ctx.idMap.get(s);
	if (known !== undefined) return known;
	const fresh = ctx.newId("e");
	ctx.idMap.set(s, fresh);
	return fresh;
}

function clampOptional(el: Rec, key: string, ok: (n: number) => boolean, round: boolean): void {
	if (el[key] === null || el[key] === undefined) return;
	const n = round ? Math.round(num(el[key])) : num(el[key]);
	if (isFinite(n) && ok(n)) el[key] = n;
	else delete el[key];
}

function normCommon(el: Rec): void {
	el.x = Math.round(num(el.x || 0));
	el.y = Math.round(num(el.y || 0));
	clampOptional(el, "opacity", (o) => o >= 0 && o < 100, true);
	if (el.groupId !== null && el.groupId !== undefined) el.groupId = str(el.groupId);
	else delete el.groupId;
	flag(el, "hidden");
	flag(el, "locked");
	clampOptional(el, "lineSpacing", (ls) => ls >= 0.5 && ls <= 5, false);
	normShadow(el);
	normElLink(el);
	if (el.alt === null || el.alt === undefined || !str(el.alt).trim()) delete el.alt;
	else el.alt = str(el.alt).trim();
	// Line style: only DASH_KINDS keys; solid is the same as not set.
	if (el.dash !== null && el.dash !== undefined && !DASH_KINDS.some((d) => d.key === el.dash && d.key !== "solid")) delete el.dash;
}

function normTextBox(el: Rec): void {
	if (el.type === "text" || (el.type === "shape" && el.paras)) {
		if (el.inset !== null && el.inset !== undefined) {
			const n = num(el.inset);
			if (isFinite(n) && n > 0) el.inset = Math.min(72, n);
			else delete el.inset;
		}
		flag(el, "nowrap");
		// Whitelist: an unknown value makes a file PowerPoint cannot open.
		if (!own(VERT_MODES, el.vert)) delete el.vert;
	} else {
		delete el.inset;
		delete el.nowrap;
		delete el.vert;
	}
	// Gradients only where export has an spPr to put them (text boxes, non-line shapes).
	if (el.type === "text" || (el.type === "shape" && !own(LINE_KINDS, el.shape))) normGrad(el);
	else delete el.grad;
}

function normImageFields(el: Rec): void {
	if (el.type !== "image") {
		delete el.fit;
		delete el.round;
		delete el.crop;
		return;
	}
	/* Natural pixel size: positive integers only. The properties panel once built HTML from it, so a
	   string here ran as HTML when the image was selected; anything else is deleted (image code
	   already treats a missing natW as unknown). */
	for (const k of ["natW", "natH"])
		if (k in el) {
			const n = Math.round(num(el[k]));
			if (Number.isFinite(n) && n > 0) el[k] = n;
			else delete el[k];
		}
	if (el.fit !== "cover") delete el.fit;
	flag(el, "round");
	normCrop(el);
}

const finiteOrNull = (v: unknown): number | null => (v === null || v === undefined || !isFinite(num(v)) ? null : Math.round(Math.max(-ADJ_LIMIT, Math.min(ADJ_LIMIT, num(v)))));

function trimNulls(a: (number | null)[]): void {
	while (a.length && a[a.length - 1] === null) a.pop();
}

/* Adjust values. The old format adj/adj2 were 0..1 ratios; el.adjs is the OOXML per-100000 list.
   adjCount() runs on the original shape name, before an unknown name is replaced by rect. */
function normAdjs(el: Rec): void {
	if (el.type === "shape" && (typeof el.adj === "number" || typeof el.adj2 === "number") && !Array.isArray(el.adjs)) {
		const mig = [el.adj, el.adj2].map((v) => (typeof v === "number" && isFinite(v) ? Math.round(v * OOX_PCT) : null));
		trimNulls(mig);
		if (mig.length) el.adjs = mig;
	}
	delete el.adj;
	delete el.adj2;
	if (el.type === "shape" && Array.isArray(el.adjs)) {
		const out = (el.adjs as unknown[]).slice(0, adjCount(el.shape)).map(finiteOrNull);
		trimNulls(out);
		if (out.length) el.adjs = out;
		else delete el.adjs;
	} else delete el.adjs;
}

function normCellBorder(cc: Rec): void {
	const b = cc.border;
	if (!isObj(b)) {
		delete cc.border;
		return;
	}
	// Per side: a valid line, or null (explicitly none) for anything invalid; a missing key uses the table border.
	for (const k of ["t", "r", "b", "l"]) if (k in b) b[k] = normBorder(b[k]);
	for (const k of Object.keys(b)) if (!["t", "r", "b", "l"].includes(k)) delete b[k];
	if (!Object.keys(b).length) delete cc.border;
}

/* Same keys as spreading the raw value: an object's own keys, or a string's characters by index. */
function cellSource(c: unknown): Rec {
	if (isObj(c)) return c;
	const o: Rec = {};
	if (typeof c === "string") for (let i = 0; i < c.length; i++) o[str(i)] = c.charAt(i);
	return o;
}

function normTableOrSize(el: Rec, ctx: ElementContext): void {
	if (el.type !== "table") {
		/* A line may be upright, 0 wide, as it may be 0 high: made 1 wide it would lean (K65). */
		el.w = Math.max(own(LINE_KINDS, el.shape) && el.type === "shape" ? 0 : 1, Math.round(num(el.w ?? 100)));
		el.h = Math.max(0, Math.round(num(el.h ?? 40)));
		return;
	}
	const id = str(el.id);
	if (!Array.isArray(el.colW) || !Array.isArray(el.rowH) || !Array.isArray(el.cells)) throw new DeckError("tableShape", id);
	el.cells = (el.cells as unknown[]).map((row) => {
		if (!Array.isArray(row)) throw new DeckError("tableShape", id);
		return (row as unknown[]).map((c) => {
			const cc: Rec = { ...defCell(), ...cellSource(c) };
			normCellBorder(cc);
			normCell(cc, ctx.md);
			return cc;
		});
	});
	el.border = "border" in el ? (el.border ? normBorder(el.border) || null : null) : { pt: 0.75, color: "999999" };
}

function normShapeGeom(el: Rec): void {
	if (el.type === "shape") {
		if (el.dir !== undefined) {
			el.flipV = el.dir === "up"; // old format
			delete el.dir;
		}
		if (el.shape === "custGeom") {
			// Path space. Older files lack it: their coordinates were pixels, so w/h is equivalent.
			el.pathW = Math.max(1, Math.round(num(el.pathW) > 0 ? num(el.pathW) : num(el.w)));
			el.pathH = Math.max(1, Math.round(num(el.pathH) > 0 ? num(el.pathH) : num(el.h)));
			el.points = normPoints(el.points, num(el.pathW), num(el.pathH));
		} else {
			delete el.points;
			delete el.pathW;
			delete el.pathH;
			if (!own(SHAPES, el.shape) && !own(LINE_KINDS, el.shape)) el.shape = "rect";
		}
		if (own(LINE_KINDS, el.shape)) flag(el, "arrowBegin");
		else delete el.arrowBegin;
	}
	if (el.type === "image" || el.type === "shape") el.rot = (((parseFloat(str(el.rot)) || 0) % 360) + 360) % 360;
}

function normParagraph(p: Rec, ctx: ElementContext, id: string): void {
	normParaOpts(p);
	// Markdown sugar: expanded into runs, then the key is deleted, so files hold one form only.
	if (typeof p.md === "string") {
		const tex = mdMath(p.md, ctx.md);
		if (tex !== null) mathPara(p, tex);
		else {
			const first = arr(p.runs)[0];
			p.runs = mdToRuns(p.md, isObj(first) ? first : {}, ctx.md);
			delete p.math;
		}
	}
	delete p.md;
	// Equation: a string is the LaTeX source; true means the source is in the runs (merged into one).
	if (typeof p.math === "string" && p.math.trim()) mathPara(p, p.math.trim());
	else if (p.math === true && mathTex(p).trim()) mathPara(p, mathTex(p));
	else delete p.math;
	if (Array.isArray(p.runs))
		for (const r of p.runs as unknown[]) {
			if (!isObj(r)) throw new DeckError("badRun", id);
			normRunOpts(r);
		}
}

function normParas(el: Rec, ctx: ElementContext): void {
	if (el.type === "text" && !el.paras) el.paras = mkParas(el.text || "", { sizePt: el.sizePt || 18 });
	if (!Array.isArray(el.paras)) return;
	const id = str(el.id);
	for (const p of el.paras as unknown[]) {
		if (!isObj(p)) throw new DeckError("badParagraph", id);
		normParagraph(p, ctx, id);
	}
}

function normChart(el: Rec, ctx: ElementContext): void {
	if (el.type !== "chart") return;
	if (!el.option) el.option = sampleChart(ctx.sampleMonths);
	const op = el.option;
	// A single series object is accepted as a list of one. An option with no series key is left as it is
	// (the reference does not write one in either), so reading a deck and saving it adds nothing.
	if (isObj(op) && !Array.isArray(op) && op.series !== undefined) op.series = seriesList(op.series);
	normChartColors(op, "", ctx.report, ctx.isColor);
	const series = isObj(op) && Array.isArray(op.series) ? (op.series as unknown[]) : [];
	for (const s of series) checkMapSeries(s, ctx.report, ctx.maps);
	// `native` is only a flag; when the option cannot map to a native chart it is dropped.
	if (el.native && nativeChartOk(op)) el.native = true;
	else delete el.native;
}

function normElement(el: Rec, ctx: ElementContext): void {
	normCommon(el);
	normTextBox(el);
	if (el.type === "video") normVideo(el, ctx.videoName);
	normImageFields(el);
	normAdjs(el);
	normTableOrSize(el, ctx);
	normShapeGeom(el);
	normParas(el, ctx);
	normChart(el, ctx);
	if (el.type === "image" && !el.dataUrl) throw new DeckError("imageData", str(el.id));
}

/**
 * Normalizes a list of elements in place and returns it (an empty list for a non-array).
 * `reserved` are ids the list may not reuse: page elements must not share an id with a master
 * element, because the id selects the element on the canvas, names the shape in the exported file
 * and pairs shapes for Morph. The page side is renamed since the master is shared. Within one list
 * duplicate ids are renamed too (copied JSON often keeps the id); equal ids across pages are legal.
 */
export function normEls(list: unknown, reserved: Iterable<string> | null, ctx: ElementContext, where: string): unknown[] {
	const items: unknown[] = Array.isArray(list) ? list : [];
	const seen = new Set<string>(reserved ?? []);
	for (const el of items) {
		if (!isObj(el)) throw new DeckError("badElement", where);
		let id = safeElId(el.id, ctx);
		if (seen.has(id)) id = ctx.newId("e");
		el.id = id;
		seen.add(id);
		if (elTypeOk(el.type)) normElement(el, ctx);
	}
	return items;
}

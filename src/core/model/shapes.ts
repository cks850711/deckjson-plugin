/* The shape library: which shapes exist, their category and default insert size, line kinds, and
 * adjust values. Geometry itself is never hand-written; it is evaluated from the OOXML preset
 * definitions (./preset-geom), so the canvas shows PowerPoint's own geometry. Shape names shown in
 * the UI come from the language packs, keyed by preset name. */
import { ADJ_LIMIT, type PresetDef } from "./geom-types";
import { PRESET_GEOM } from "./preset-geom";
import { own, type Rec } from "./util";

export interface LineKind {
	/** Preset used for geometry and export. */
	readonly pptx: string;
	readonly begin?: 1;
	readonly end?: 1;
}

/* Line shapes use a two-endpoint model (bounding box plus flipH/flipV); P2 is the arrow end. */
export const LINE_KINDS: Readonly<Record<string, LineKind>> = {
	line: { pptx: "line" },
	arrow: { pptx: "line", end: 1 },
	doubleArrow: { pptx: "line", begin: 1, end: 1 },
	elbow: { pptx: "bentConnector3" },
	elbowArrow: { pptx: "bentConnector3", end: 1 },
	elbowDoubleArrow: { pptx: "bentConnector3", begin: 1, end: 1 },
};

/** Where a line has its arrowheads: the heads of its kind, plus one at the start when `arrowBegin` is
 *  set (a head at the start only has no kind of its own); null for what is not a line. */
export function lineArrows(el: { shape?: unknown; arrowBegin?: unknown }): { begin: boolean; end: boolean } | null {
	const kind = own(LINE_KINDS, el.shape);
	return kind ? { begin: !!kind.begin || el.arrowBegin === true, end: !!kind.end } : null;
}

/* Category and default size per preset. Categories: rc rectangles, bs basic shapes, ar block
   arrows, eq equation shapes, fl flowchart, st stars and banners, cl callouts, ab action buttons. */
const META: readonly (readonly [string, string, number, number])[] = [
	["rc", "rect roundRect snip1Rect snip2SameRect snip2DiagRect snipRoundRect round1Rect round2SameRect round2DiagRect", 200, 120],
	["bs", "ellipse triangle rtTriangle parallelogram trapezoid nonIsoscelesTrapezoid", 200, 120],
	["bs", "diamond pentagon", 150, 150],
	["bs", "hexagon", 200, 120],
	["bs", "heptagon octagon decagon dodecagon pie pieWedge chord teardrop", 150, 150],
	["bs", "frame halfFrame corner diagStripe", 200, 120],
	["bs", "plus", 150, 150],
	["bs", "plaque", 200, 120],
	["bs", "can", 130, 160],
	["bs", "cube", 160, 150],
	["bs", "bevel", 200, 120],
	["bs", "donut noSmoking blockArc", 150, 150],
	["bs", "foldedCorner", 200, 120],
	["bs", "smileyFace", 150, 150],
	["bs", "heart", 150, 140],
	["bs", "lightningBolt", 130, 160],
	["bs", "sun", 150, 150],
	["bs", "moon", 130, 150],
	["bs", "cloud", 170, 120],
	["bs", "arc", 150, 150],
	["bs", "bracePair bracketPair", 200, 120],
	["bs", "leftBracket rightBracket leftBrace rightBrace", 60, 180],
	["bs", "gear6 gear9 funnel chartPlus chartStar chartX", 150, 150],
	["bs", "cornerTabs squareTabs plaqueTabs", 200, 120],
	["ar", "rightArrow leftArrow", 220, 110],
	["ar", "upArrow downArrow", 110, 200],
	["ar", "leftRightArrow", 220, 110],
	["ar", "upDownArrow", 110, 220],
	["ar", "quadArrow leftRightUpArrow bentArrow uturnArrow leftUpArrow bentUpArrow", 150, 150],
	["ar", "curvedRightArrow curvedLeftArrow curvedUpArrow curvedDownArrow", 150, 150],
	["ar", "stripedRightArrow notchedRightArrow homePlate chevron", 220, 110],
	["ar", "circularArrow leftCircularArrow leftRightCircularArrow", 150, 150],
	["ar", "swooshArrow rightArrowCallout leftArrowCallout", 200, 120],
	["ar", "upArrowCallout downArrowCallout", 150, 190],
	["ar", "leftRightArrowCallout", 200, 120],
	["ar", "upDownArrowCallout", 150, 200],
	["ar", "quadArrowCallout", 150, 150],
	["eq", "mathPlus mathMinus mathMultiply mathDivide mathEqual mathNotEqual", 130, 130],
	["fl", "flowChartProcess flowChartAlternateProcess flowChartDecision flowChartInputOutput", 200, 120],
	["fl", "flowChartPredefinedProcess flowChartInternalStorage flowChartDocument flowChartMultidocument", 200, 120],
	["fl", "flowChartTerminator", 180, 90],
	["fl", "flowChartPreparation flowChartManualInput flowChartManualOperation", 200, 120],
	["fl", "flowChartConnector", 110, 110],
	["fl", "flowChartOffpageConnector flowChartPunchedCard flowChartPunchedTape", 200, 120],
	["fl", "flowChartSummingJunction flowChartOr", 110, 110],
	["fl", "flowChartCollate flowChartSort flowChartExtract flowChartMerge flowChartOnlineStorage flowChartDelay", 200, 120],
	["fl", "flowChartMagneticTape", 150, 150],
	["fl", "flowChartMagneticDisk", 140, 120],
	["fl", "flowChartMagneticDrum flowChartDisplay flowChartOfflineStorage", 200, 120],
	["st", "irregularSeal1 irregularSeal2 star4 star5 star6 star7 star8 star10 star12 star16 star24 star32", 150, 150],
	["st", "ribbon ribbon2 ellipseRibbon ellipseRibbon2 leftRightRibbon", 220, 110],
	["st", "verticalScroll", 140, 190],
	["st", "horizontalScroll", 190, 140],
	["st", "wave doubleWave", 220, 110],
	["cl", "wedgeRectCallout wedgeRoundRectCallout wedgeEllipseCallout cloudCallout", 200, 140],
	["cl", "borderCallout1 borderCallout2 borderCallout3 accentCallout1 accentCallout2 accentCallout3", 200, 120],
	["cl", "callout1 callout2 callout3 accentBorderCallout1 accentBorderCallout2 accentBorderCallout3", 200, 120],
	["ab", "actionButtonBlank actionButtonHome actionButtonHelp actionButtonInformation", 110, 110],
	["ab", "actionButtonBackPrevious actionButtonForwardNext actionButtonBeginning actionButtonEnd", 110, 110],
	["ab", "actionButtonReturn actionButtonDocument actionButtonSound actionButtonMovie", 110, 110],
];

export interface ShapeInfo {
	/** Category code; "cg" for custom geometry. */
	readonly cat: string;
	/** Default insert size [w, h]. */
	readonly size: readonly [number, number];
}

function buildShapes(): Record<string, ShapeInfo> {
	const out: Record<string, ShapeInfo> = {};
	for (const [cat, names, w, h] of META)
		for (const k of names.split(" ")) {
			// A typo in the table drops the shape rather than leaving a button that cannot draw.
			if (own(PRESET_GEOM, k)) out[k] = { cat, size: [w, h] };
		}
	/* Custom geometry: not a preset; the element's own `points` define it. Created from the
	   library (then edited), by converting a preset ("edit points"), or written directly. */
	out.custGeom = { cat: "cg", size: [180, 140] };
	return out;
}

/** In table order; the categories of the shape picker follow it. */
export const SHAPES: Readonly<Record<string, ShapeInfo>> = buildShapes();
export const SHAPE_CATS = ["rc", "bs", "ar", "eq", "fl", "st", "cl", "ab"] as const;

/** Sample points for a newly inserted custom shape of size w x h. */
export const CUST_SAMPLE = (w: number, h: number): Rec[] => [
	{ x: 0, y: h },
	{ x: w * 0.28, y: h * 0.15, moveTo: false },
	{ x: w * 0.62, y: h * 0.42, curve: { type: "quadratic", x1: w * 0.45, y1: 0 } },
	{ x: w, y: 0 },
	{ x: w, y: h },
	{ close: true },
];

/** Shape key -> preset key. Line kinds are not presets; they borrow their connector's geometry. */
export function geomKey(k: unknown): unknown {
	const l = own(LINE_KINDS, k);
	return l ? l.pptx : k;
}

export const geomDef = (k: unknown): PresetDef | undefined => own(PRESET_GEOM, geomKey(k));

/** Number of adjust values of a shape (the length of its avLst). */
export const adjCount = (key: unknown): number => (geomDef(key)?.[0] ?? []).length;

/** The element's adjust values with preset defaults filled in. Drawing, handles and export all
 *  read this one function, so the preview equals the output. */
export function adjVals(el: { shape?: unknown; adjs?: unknown } | null | undefined): number[] {
	const av = el ? geomDef(el.shape)?.[0] : undefined;
	if (!el || !av || !av.length) return [];
	const cur: unknown[] = Array.isArray(el.adjs) ? el.adjs : [];
	return av.map(([, d], i) => {
		const a = cur[i];
		return a !== null && a !== undefined && isFinite(Number(a)) ? Number(a) : d;
	});
}

export function adjOf(el: { shape?: unknown; adjs?: unknown }): number | null {
	const v = adjVals(el);
	return v.length ? (v[0] ?? null) : null;
}

/** Whether the user changed any adjust value. Untouched shapes export without avLst, so that
 *  PowerPoint uses the preset's own defaults. */
export function adjCustom(el: { adjs?: unknown } | null | undefined): boolean {
	return !!el && Array.isArray(el.adjs) && (el.adjs as unknown[]).some((v) => v !== null && v !== undefined && isFinite(Number(v)));
}

export function setAdj(el: { shape?: unknown; adjs?: (number | null)[] }, i: number, v: number): void {
	const n = adjCount(el.shape);
	if (!n) return;
	const cur = adjVals(el);
	cur[i] = Math.round(Math.max(-ADJ_LIMIT, Math.min(ADJ_LIMIT, v)));
	el.adjs = cur.slice(0, n);
}

export function isLineEl(el: { type?: unknown; shape?: unknown } | null | undefined): boolean {
	return !!el && el.type === "shape" && !!own(LINE_KINDS, el.shape);
}

/** Line endpoints relative to the element's top-left corner; P2 is the arrow end. */
export function lineEnds(el: { w: number; h: number; flipH?: boolean; flipV?: boolean }): { x1: number; y1: number; x2: number; y2: number } {
	const x1 = el.flipH ? el.w : 0;
	const y1 = el.flipV ? el.h : 0;
	return { x1, y1, x2: el.w - x1, y2: el.h - y1 };
}

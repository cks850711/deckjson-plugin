/* Shapes and lines as inline SVG, plus the gradient and shadow CSS shared with text boxes. Every
 * SVG definition (gradient, arrowhead) gets an id from ctx.defId(), which starts with the caller's
 * id prefix and is unique in the document, so a url(#...) reference can only resolve to the
 * definition drawn next to it, even when two open decks use the same element ids. */
import { SHADOW_DEF, dashArray, pt2px } from "../model/constants";
import { gv, geomEnv, shadeFill, shapePaths } from "../model/geom";
import { OOX_PCT, type ShapePath } from "../model/geom-types";
import { LINE_KINDS, adjVals, geomDef, lineArrows, lineEnds, type LineKind } from "../model/shapes";
import type { Gradient, ShapeElement, Shadow } from "../model/types";
import { hex6, own } from "../model/util";
import { attrs, svgEl, type RenderContext } from "./context";
import { txtBlock } from "./text";

const gradCssStops = (g: Gradient): string => g.stops.map((s) => `#${s.color} ${s.pos}%`).join(",");

/* A solid fill for the CSS background shorthand, or "" for none. The shorthand also takes images,
   so an unchecked "FFF url(https://...)" would load that address when the slide is drawn. Checked
   here rather than in normalization: the deck keeps whatever the file says, so saving gives it
   back unchanged, and only what reaches CSS has to be a color. Anything that is not 6-digit hex
   (hex6) counts as no fill. */
export function fillCss(v: unknown): string {
	const h = hex6(v);
	return h ? `#${h}` : "";
}

/* Angles follow OOXML: 0 = left to right, growing clockwise. CSS 0deg points up and 90deg right,
   so the CSS angle is 90 degrees ahead. */
export function gradCss(g: Gradient): string {
	return g.type === "radial" ? `radial-gradient(circle at 50% 50%,${gradCssStops(g)})` : `linear-gradient(${(g.angle + 90) % 360}deg,${gradCssStops(g)})`;
}

/** CSS drop-shadow for a PowerPoint outer shadow: 0 degrees points right, clockwise (y grows down). */
export function shadowCss(shadow: Partial<Shadow> | undefined): string {
	if (!shadow) return "";
	const a = ((shadow.angle ?? SHADOW_DEF.angle) * Math.PI) / 180;
	const d = pt2px(shadow.offset ?? SHADOW_DEF.offset);
	const al = Math.round((shadow.opacity ?? SHADOW_DEF.opacity) * 255)
		.toString(16)
		.padStart(2, "0");
	const blur = (pt2px(shadow.blur ?? SHADOW_DEF.blur) / 2).toFixed(1);
	return `drop-shadow(${(Math.cos(a) * d).toFixed(1)}px ${(Math.sin(a) * d).toFixed(1)}px ${blur}px #${shadow.color || SHADOW_DEF.color}${al})`;
}

/* Ends of a linear gradient on a w x h shape. Straight angles use objectBoundingBox units. Those units
   stretch every other angle with the shape: on a wide one 45 degrees came out almost level, while the
   export writes <a:lin scaled="0">, an angle that is not stretched. So a slanted line is given in the
   shape's own pixels, long enough that the end colors land on opposite corners, which is also what
   gradCss() draws for a text box. */
function linearEnds(g: Gradient, w: number, h: number): Record<string, string | number> {
	const a = (g.angle * Math.PI) / 180;
	const [cos, sin] = [Math.cos(a), Math.sin(a)];
	if (!slanted(g)) return { x1: 0.5 - cos / 2, y1: 0.5 - sin / 2, x2: 0.5 + cos / 2, y2: 0.5 + sin / 2 };
	const half = (Math.abs(w * cos) + Math.abs(h * sin)) / 2;
	return { gradientUnits: "userSpaceOnUse", x1: w / 2 - half * cos, y1: h / 2 - half * sin, x2: w / 2 + half * cos, y2: h / 2 + half * sin };
}

const slanted = (g: Gradient): boolean => g.type === "linear" && g.angle % 90 !== 0;

/** Paint of a sub-path, by its shading mode (ShapePath.fill). */
type PathPaint = (mode: string) => string;

/* A slanted gradient is one line across the whole shape, so the faces of a cube or can would run into
   each other; each face gets the line in its own lighter or darker colors, as with a plain fill. At
   other angles and in a radial gradient each face spans all the colors by itself and needs no shading. */
function gradPaints(ctx: RenderContext, svg: SVGSVGElement, sh: ShapeElement, g: Gradient): PathPaint {
	const plain = gradPaint(ctx, svg, g, sh.w, sh.h, "");
	const made = new Map([["", plain]]);
	return (mode) => {
		if (!slanted(g)) return plain;
		const ref = made.get(mode) ?? gradPaint(ctx, svg, g, sh.w, sh.h, mode);
		made.set(mode, ref);
		return ref;
	};
}

/** Adds the SVG gradient of a w x h shape, its colors shaded for `mode`, and returns the reference. */
function gradPaint(ctx: RenderContext, svg: SVGSVGElement, g: Gradient, w: number, h: number, mode: string): string {
	const id = ctx.defId("gr");
	const defs = svgEl(ctx, "defs");
	let n: SVGRadialGradientElement | SVGLinearGradientElement;
	if (g.type === "radial") {
		n = svgEl(ctx, "radialGradient");
		attrs(n, { cx: "50%", cy: "50%", r: "70.7%" }); // r reaches the corners
	} else {
		n = svgEl(ctx, "linearGradient");
		attrs(n, linearEnds(g, w, h));
	}
	n.setAttribute("id", id);
	for (const s of g.stops) {
		const st = svgEl(ctx, "stop");
		attrs(st, { offset: `${s.pos}%`, "stop-color": shadeFill(s.color, mode) });
		n.appendChild(st);
	}
	defs.appendChild(n);
	svg.appendChild(defs);
	return `url(#${id})`;
}

/** Adds an arrowhead marker and returns its reference. */
export function mkMarker(ctx: RenderContext, svg: SVGSVGElement, color: string, start: boolean): string {
	const id = ctx.defId(start ? "ab" : "ae");
	const mk = svgEl(ctx, "marker");
	attrs(mk, { id, markerWidth: 9, markerHeight: 7, refX: start ? 1 : 8, refY: 3.5, orient: "auto" });
	const pl = svgEl(ctx, "polygon");
	attrs(pl, { points: start ? "9 0, 0 3.5, 9 7" : "0 0, 9 3.5, 0 7", fill: color });
	mk.appendChild(pl);
	let defs = svg.querySelector("defs");
	if (!defs) {
		defs = svgEl(ctx, "defs");
		svg.appendChild(defs);
	}
	defs.appendChild(mk);
	return `url(#${id})`;
}

/* The text rectangle of a preset (<a:rect>); 137 of the 187 presets do not use the whole frame.
   Only the canvas needed this: export never writes <a:rect>, PowerPoint places text by the preset. */
export function textRect(sh: ShapeElement): { x: number; y: number; w: number; h: number } | null {
	const r = geomDef(sh.shape)?.[4];
	if (!r) return null;
	const V = geomEnv(sh.shape, sh.w, sh.h, adjVals(sh));
	if (!V) return null;
	const L = gv(r[0], V);
	const T = gv(r[1], V);
	const R = gv(r[2], V);
	const B = gv(r[3], V);
	// A degenerate rectangle (pie's default angles give an inverted one): use the whole frame instead
	if (!(R > L) || !(B > T)) return null;
	return { x: L, y: T, w: R - L, h: B - T };
}

/* ⚠ The fill rule depends on where the path came from; do not unify.
   custGeom -> even-odd: measured in PowerPoint (two same-direction squares leave a hole). Reverse
   winding in the preset data is not evidence for nonzero: even-odd also cuts holes with reversed
   winding.
   preset -> nonzero: PowerPoint draws presets from its own prstGeom and ignores this path data. Nine
   paths (7 actionButtons, horizontalScroll, verticalScroll) differ between the rules; even-odd would
   punch the button arrows out. They are not measured, so they stay nonzero. Once a preset is turned
   into custGeom it follows the custGeom rule, as PowerPoint then does too. */
export function shapeNodes(ctx: RenderContext, paths: readonly ShapePath[], fill: string | null | undefined, lineColor: string | null | undefined, sw: number, da: string, paint: PathPaint | null): SVGPathElement[] {
	const out: SVGPathElement[] = [];
	const mk = (sp: ShapePath): SVGPathElement => {
		const p = svgEl(ctx, "path");
		attrs(p, { d: sp.d, "fill-rule": sp.rule || "nonzero" });
		return p;
	};
	for (const sp of paths) {
		if (sp.fill === "none" || !fill) continue;
		const p = mk(sp);
		p.setAttribute("fill", paint ? paint(sp.fill) : shadeFill(fill, sp.fill));
		out.push(p);
	}
	if (lineColor !== null && lineColor !== undefined) {
		for (const sp of paths) {
			if (sp.noStroke) continue;
			const p = mk(sp);
			attrs(p, { fill: "none", stroke: `#${lineColor}`, "stroke-width": sw, "stroke-linejoin": "round" });
			if (da) p.setAttribute("stroke-dasharray", da);
			out.push(p);
		}
	}
	return out;
}

function lineInto(ctx: RenderContext, svg: SVGSVGElement, sh: ShapeElement, kind: LineKind): void {
	const { x1, y1, x2, y2 } = lineEnds(sh);
	const col = `#${sh.lineColor || "333333"}`;
	const sw = Math.max(1, pt2px(sh.linePt || 1.5));
	let node: SVGPolylineElement | SVGLineElement;
	if (kind.pptx === "bentConnector3") {
		// Elbow: horizontal, vertical, horizontal; the bend sits at adj1 (per mille of the width)
		node = svgEl(ctx, "polyline");
		const mx = ((adjVals(sh)[0] ?? 0) / OOX_PCT) * sh.w;
		attrs(node, { points: `${x1},${y1} ${mx},${y1} ${mx},${y2} ${x2},${y2}`, fill: "none" });
	} else {
		node = svgEl(ctx, "line");
		attrs(node, { x1, y1, x2, y2 });
	}
	attrs(node, { stroke: col, "stroke-width": sw });
	const da = dashArray(sh, sw);
	if (da) node.setAttribute("stroke-dasharray", da);
	const heads = lineArrows(sh);
	if (heads?.end) node.setAttribute("marker-end", mkMarker(ctx, svg, col, false));
	if (heads?.begin) node.setAttribute("marker-start", mkMarker(ctx, svg, col, true));
	svg.appendChild(node);
}

export function renderShapeInto(ctx: RenderContext, box: HTMLElement, sh: ShapeElement): void {
	box.replaceChildren();
	const kind = own(LINE_KINDS, sh.shape);
	const svg = svgEl(ctx, "svg");
	attrs(svg, { width: Math.max(sh.w, 1), height: Math.max(sh.h, 1) });
	if (kind) {
		lineInto(ctx, svg, sh, kind);
		box.appendChild(svg);
		return;
	}
	// Flips mirror the geometry (svg) only, not the text, as PowerPoint does
	const fl: string[] = [];
	if (sh.flipH) fl.push("scaleX(-1)");
	if (sh.flipV) fl.push("scaleY(-1)");
	if (fl.length) {
		svg.style.transform = fl.join(" ");
		svg.classList.add("flip");
	}
	const sw = Math.max(1, pt2px(sh.linePt || 1));
	const da = dashArray(sh, sw);
	const paint = sh.grad ? gradPaints(ctx, svg, sh, sh.grad) : null;
	for (const p of shapeNodes(ctx, shapePaths(sh), sh.fill, sh.lineColor, sw, da, paint)) svg.appendChild(p);
	box.appendChild(svg);
	if (sh.paras) {
		const t = txtBlock(ctx, sh);
		t.classList.add("txtAbs");
		const tr = textRect(sh);
		if (tr) {
			t.style.left = `${tr.x}px`;
			t.style.top = `${tr.y}px`;
			t.style.width = `${tr.w}px`;
			t.style.height = `${tr.h}px`;
		} else t.classList.add("fill");
		box.appendChild(t);
	}
}

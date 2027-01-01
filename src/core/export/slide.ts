/* Fixes to one slide part (or the master layout), in a fixed order: later steps depend on earlier
 * ones (ids are deduplicated after the footer placeholders are added; equations go in after the
 * fonts). */
import type JSZip from "jszip";
import { adjCustom, adjVals, geomDef, LINE_KINDS } from "../model/shapes";
import type { DeckElement, Gradient, PageElement, Transition } from "../model/types";
import { own } from "../model/util";
import { patchChartAxes } from "./chart-axes";
import { patchBubbles } from "./chart-bubble";
import { patchChartFills } from "./chart-fills";
import { patchChartLabels } from "./chart-labels";
import { patchChartLayout } from "./chart-layout";
import { patchPieTexts } from "./chart-pie";
import { patchChartPoints } from "./chart-points";
import { patchRadar } from "./chart-radar";
import { patchScatter } from "./chart-scatter";
import { patchScatterLooks } from "./chart-scatter-look";
import { dropBlankPoints } from "./chart-values";
import { patchSeeThrough } from "./chart-see-through";
import { patchChartSeries, patchSlideCharts } from "./chart-xml";
import { isTextPath } from "./elements";
import { injectHf } from "./footer";
import { injectMath } from "./math";
import type { PackageContext } from "./package";
import { patchParaEnds } from "./para-end";
import { dedupeParaProps, dedupeShapeIds, fixTableFrames, gradXml, patchPartFonts, reEsc, transitionXml, xmlAttr } from "./xml";

export interface SlidePart {
	readonly pc: PackageContext;
	readonly isMst: boolean;
	/** 0-based page of a slide part; null for the master layout. */
	readonly pageIndex: number | null;
	/** Elements on the part (master elements first), or null when the part has no page. */
	readonly els: readonly PageElement[] | null;
	readonly transition: Transition | null;
}

const shown = (els: readonly PageElement[] | null): DeckElement[] => (els ?? []).filter((e): e is DeckElement => !e.hidden);

/* Adjust handles as native avLst guides. Only adjusted shapes get them, so untouched shapes use the
   preset's defaults in PowerPoint and on the canvas alike. ⚠ All or nothing: an avLst must hold every
   guide of the preset, one missing and PowerPoint calls the shape damaged. The library writes an empty
   pair <a:avLst></a:avLst>; connectors have a self-closing prstGeom without avLst. */
function injectAdj(s: string, els: DeckElement[]): string {
	let out = s;
	for (const el of els) {
		if (el.type !== "shape" || !adjCustom(el)) continue;
		const vals = adjVals(el);
		const av = geomDef(el.shape)?.[0] ?? [];
		const gds = av.map(([n], i) => `<a:gd name="${n}" fmla="val ${Math.round(vals[i] ?? 0)}"/>`).join("");
		// The elbow connector's preset is bentConnector3, not the shape key
		const prst = own(LINE_KINDS, el.shape)?.pptx ?? el.shape;
		const reEmpty = new RegExp(`(name="${reEsc(el.id)}"[\\s\\S]*?<a:prstGeom prst="${prst}">)<a:avLst\\s*(?:/>|>\\s*</a:avLst>)`);
		if (reEmpty.test(out)) out = out.replace(reEmpty, `$1<a:avLst>${gds}</a:avLst>`);
		else {
			const reSelf = new RegExp(`(name="${reEsc(el.id)}"[\\s\\S]*?)<a:prstGeom prst="${prst}"\\s*/>`);
			out = out.replace(reSelf, `$1<a:prstGeom prst="${prst}"><a:avLst>${gds}</a:avLst></a:prstGeom>`);
		}
	}
	return out;
}

/* Gradients replace the anchor solidFill: only the one inside spPr before <a:ln>, since the outline
   color is a solidFill too. ⚠ The boundary is "<a:ln" followed by a space or ">": custom geometry has
   <a:lnTo> path commands, and plain indexOf("<a:ln") cut inside the geometry, so custom shapes never
   got their gradient. */
function injectGrad(s: string, els: DeckElement[]): string {
	let out = s;
	for (const el of els) {
		const grad = (el as { grad?: Gradient }).grad;
		if (!grad) continue;
		const re = new RegExp(`(name="${reEsc(el.id)}"[\\s\\S]*?<p:spPr[^>]*>)([\\s\\S]*?)(</p:spPr>)`);
		out = out.replace(re, (m, head: string, body: string, tail: string) => {
			const i = /<a:ln[\s>]/.exec(body)?.index ?? -1;
			const pre = i < 0 ? body : body.slice(0, i);
			const post = i < 0 ? "" : body.slice(i);
			if (!/<a:solidFill>/.test(pre)) return m;
			return head + pre.replace(/<a:solidFill>[\s\S]*?<\/a:solidFill>/, gradXml(grad)) + post + tail;
		});
	}
	return out;
}

/* (6) Picture descr: without alt text the library writes its internal path there ("preencoded.png",
   or the dedupe hash); it is cleared. Shapes, text and tables have no descr from the library, so their
   alt text is added; images, charts and local videos already got theirs as altText. */
function fixDescr(s: string, els: DeckElement[], internal: (v: string) => boolean): string {
	let out = s.replace(/ descr="([^"]*)"/g, (m, v: string) => (internal(v) ? ' descr=""' : m));
	for (const el of els) {
		if (!el.alt || el.type === "image" || el.type === "chart" || (el.type === "video" && el.mode === "local")) continue;
		out = out.replace(new RegExp(`(<p:cNvPr id="\\d+" name="${reEsc(el.id)}")(?![^>]*descr=)`), `$1 descr="${xmlAttr(el.alt)}"`);
	}
	return out;
}

/* (8) Element links of text boxes and filled shapes, which the library cannot write (see
   isTextPath): <a:hlinkClick> as the first child of cNvPr (CT_NonVisualDrawingProps) plus the
   relationship. A shape that is not found gets no relationship, so none is left dangling. */
async function injectLinks(zip: JSZip, name: string, part: SlidePart, s: string, els: DeckElement[]): Promise<string> {
	const relName = (part.isMst ? "ppt/slideLayouts/_rels/" : "ppt/slides/_rels/") + (name.split("/").pop() ?? "") + ".rels";
	const relFile = zip.file(relName);
	if (!relFile) return s;
	const rels = await relFile.async("string");
	let maxR = Math.max(0, ...[...rels.matchAll(/Id="rId(\d+)"/g)].map((m) => Number(m[1])));
	let add = "";
	let out = s;
	for (const el of els) {
		const link = el.link;
		if (!link || !isTextPath(el)) continue;
		const re = new RegExp(`(<p:cNvPr id="\\d+" name="${reEsc(el.id)}"[^>]*?)(\\/>|>)`);
		if (!re.test(out)) continue;
		const rid = `rId${++maxR}`;
		if (link.url) add += `<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink"` + ` Target="${xmlAttr(link.url)}" TargetMode="External"/>`;
		else {
			const n = Math.max(1, Math.min(part.pc.deck.pages.length, Math.round(link.slide ?? 0) || 1));
			add += `<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide"` + ` Target="slide${n}.xml"/>`;
		}
		const hl = `<a:hlinkClick r:id="${rid}"` + (link.url ? "" : ' action="ppaction://hlinksldjump"') + (link.tooltip ? ` tooltip="${xmlAttr(link.tooltip)}"` : "") + "/>";
		out = out.replace(re, (_m, head: string, close: string) => (close === "/>" ? `${head}>${hl}</p:cNvPr>` : `${head}>${hl}`));
	}
	if (add) zip.file(relName, rels.replace("</Relationships>", add + "</Relationships>"));
	return out;
}

/* (9) What the library cannot write into a native chart: per-series settings of line charts (chart-xml.ts),
   the shape and size of data points and the lines of areas (chart-points.ts), areas and borders (chart-fills.ts),
   settings of the axes (chart-axes.ts), labels per series and point (chart-labels.ts), what the labels of a pie say
   (chart-pie.ts), empty points (chart-values.ts), the rows of each scatter series (chart-scatter.ts), its points and lines
   (chart-scatter-look.ts), see-through colors (chart-see-through.ts) and the places of the legend and the axis names (chart-layout.ts). */
async function patchCharts(zip: JSZip, name: string, part: SlidePart, s: string, els: DeckElement[]): Promise<void> {
	const page = part.isMst ? 0 : (part.pageIndex ?? 0) + 1;
	const patches = new Map<string, (xml: string) => string>();
	for (const el of els) {
		if (el.type !== "chart") continue;
		const lines = part.pc.lineSeries.get(`${page}:${el.id}`);
		const extras = part.pc.chartExtras?.get(`${page}:${el.id}`);
		if (!lines && !extras) continue;
		patches.set(el.id, (xml) => {
			const own = extras?.rows === undefined ? xml : patchScatter(xml, extras.rows);
			const placed = extras?.looks ? patchScatterLooks(own, extras.looks) : extras?.bubbles ? patchBubbles(own, extras.bubbles) : extras?.radar ? patchRadar(own, extras.radar) : own;
			const out = patchChartAxes(patchChartFills(patchChartPoints(patchChartSeries(placed, lines ?? []), extras?.points ?? []), extras?.fills ?? []), extras?.axes ?? [], extras?.turned);
			const labelled = patchChartLabels(extras?.layout ? patchChartLayout(out, extras.layout) : out, extras?.labels ?? []);
			const told = extras?.pieTexts ? patchPieTexts(labelled, extras.pieTexts) : labelled;
			return dropBlankPoints(extras?.seeThrough ? patchSeeThrough(told, extras.seeThrough) : told);
		});
	}
	const relName = (part.isMst ? "ppt/slideLayouts/_rels/" : "ppt/slides/_rels/") + (name.split("/").pop() ?? "") + ".rels";
	await patchSlideCharts(zip, name, relName, s, patches);
}

export async function patchSlide(zip: JSZip, name: string, part: SlidePart): Promise<void> {
	const f = zip.file(name);
	if (!f) return;
	const { pc } = part;
	const els = shown(part.els);
	let s = fixTableFrames(await f.async("string"));
	s = injectAdj(s, els);
	s = injectGrad(s, els);
	s = patchParaEnds(dedupeParaProps(s), els);
	s = fixDescr(s, els, pc.isInternalMediaPath);
	if (!part.isMst) s = injectHf(s, pc, pc.deck.fontMode === "inherit", part.pageIndex);
	s = dedupeShapeIds(s);
	if (part.els) s = await injectLinks(zip, name, part, s, els);
	if (part.els) await patchCharts(zip, name, part, s, els);
	// Transition order in the schema is cSld, clrMapOvr, transition: before </p:sld> is valid
	const tx = transitionXml(part.transition);
	if (tx) s = s.replace(/<\/p:sld>\s*$/, tx + "</p:sld>");
	s = patchPartFonts(s, pc.deck.fontMode, pc.deck.fonts, pc.lang);
	if (part.els) s = injectMath(s, part.els, pc.math, part.isMst ? 0 : (part.pageIndex ?? 0) + 1);
	zip.file(name, s);
}

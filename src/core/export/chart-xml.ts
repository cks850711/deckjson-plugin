/* Per-series settings of native line charts. The export library takes smoothing, the data point
 * marker and the line width as chart-wide options only, so a chart with different values per series
 * would come out with one value for all. The chart is written with chart-wide values first (they
 * are also the fallback when the part cannot be found), then each series is patched here. */
import type JSZip from "jszip";
import { reEsc } from "./xml";

/** What one series of a line chart keeps from its ECharts series. */
export interface LineSeriesStyle {
	readonly smooth: boolean;
	/** false: no data point markers. */
	readonly marker: boolean;
	/** Line width in points; 0 is no line. */
	readonly width: number;
}

const EMU_PER_PT = 12700;

/* The series line is the first <a:ln> of the series' own <c:spPr>, written before the marker; the
   marker has an outline of its own further down, which must stay as it is. A width of 0 is written
   as no line, the way the library writes a chart-wide 0. */
function patchSeries(ser: string, st: LineSeriesStyle): string {
	let out = ser.replace(/<c:smooth val="\d"\/>/, `<c:smooth val="${st.smooth ? 1 : 0}"/>`);
	out = out.replace(/(<c:marker>\s*<c:symbol val=")\w+("\/>)/, `$1${st.marker ? "circle" : "none"}$2`);
	return out.replace(/(<c:spPr>[\s\S]*?)<a:ln\b[^>]*>[\s\S]*?<\/a:ln>/, (m: string, head: string) => {
		if (st.width <= 0) return `${head}<a:ln><a:noFill/></a:ln>`;
		return m.replace(/<a:ln w="\d+"/, `<a:ln w="${Math.round(st.width * EMU_PER_PT)}"`);
	});
}

/** The chart part with each series (in order) given its own smoothing, marker and line width. */
export function patchChartSeries(xml: string, styles: readonly LineSeriesStyle[]): string {
	let i = 0;
	return xml.replace(/<c:ser>[\s\S]*?<\/c:ser>/g, (ser) => {
		const st = styles[i++];
		return st ? patchSeries(ser, st) : ser;
	});
}

/** Path of a relationship target relative to the part that owns the .rels file. */
function resolveTarget(from: string, target: string): string {
	if (target.startsWith("/")) return target.slice(1);
	const dir = from.split("/").slice(0, -1);
	for (const seg of target.split("/")) {
		if (seg === "..") dir.pop();
		else if (seg !== ".") dir.push(seg);
	}
	return dir.join("/");
}

/** Part name of the chart drawn by the element with this name on a slide (or layout), or null. */
export function chartPartOf(slideName: string, slideXml: string, relsXml: string, elementId: string): string | null {
	const at = slideXml.indexOf(`name="${elementId}"`);
	if (at < 0) return null;
	const end = slideXml.indexOf("</p:graphicFrame>", at);
	const rid = /<c:chart r:id="(rId\d+)"/.exec(slideXml.slice(at, end < 0 ? undefined : end))?.[1];
	if (!rid) return null;
	const rel = [...relsXml.matchAll(/<Relationship\b[^>]*\/>/g)].map((m) => m[0]).find((r) => new RegExp(`\\bId="${reEsc(rid)}"`).test(r));
	const target = rel ? /\bTarget="([^"]+)"/.exec(rel)?.[1] : undefined;
	return target ? resolveTarget(slideName, target) : null;
}

/** Writes the per-series settings of the charts on one slide. `styles` is keyed by element id. */
export async function patchSlideCharts(zip: JSZip, slideName: string, relName: string, slideXml: string, styles: ReadonlyMap<string, readonly LineSeriesStyle[]>): Promise<void> {
	const relFile = zip.file(relName);
	if (!relFile || !styles.size) return;
	const rels = await relFile.async("string");
	for (const [id, list] of styles) {
		const part = chartPartOf(slideName, slideXml, rels, id);
		const f = part ? zip.file(part) : null;
		if (part && f) zip.file(part, patchChartSeries(await f.async("string"), list));
	}
}

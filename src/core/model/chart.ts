/* Chart data checks. The chart option is an ECharts option and is handed to ECharts unchanged,
 * except for the repairs below. Map registration with ECharts belongs to drawing; here only the
 * data is checked. */
import { radarRefusal } from "./chart-radar";
import { isNativeXy } from "./chart-xy";
import { dataNumber } from "./option-number";
import { hasOwn, isObj, isRec, own, setOwn, str, type Rec } from "./util";

/** Problems found while normalizing; the caller decides whether and how to show them. */
export interface NormalizeReport {
	/** Chart colors that got a "#" added. */
	colorFixed: number;
	/** Chart colors that are not valid even with "#" (first 20, as "key: value"). Left unchanged. */
	colorBad: string[];
	/** Map series that name a map the deck does not contain. */
	mapMissing: string[];
	/** Region names of map series not found in the map's GeoJSON (first 20). */
	mapNameBad: string[];
	/** Elements whose type is not known; page 0 is the master. */
	unknown: { page: number; id: string; type: string }[];
	/** Hyperlinks dropped because their address is javascript:, vbscript: or data: (S06). */
	linksDropped: number;
	/** Where each dropped link was: the page number (0 is the master) and the address as written (S09). */
	linksDroppedAt: { page: number; url: string }[];
}

export const emptyReport = (): NormalizeReport => ({ colorFixed: 0, colorBad: [], mapMissing: [], mapNameBad: [], unknown: [], linksDropped: 0, linksDroppedAt: [] });

/** The option inserted for a chart element without one. `months` are the four category labels. */
export function sampleChart(months: readonly string[]): Rec {
	return {
		grid: { left: 44, right: 16, top: 30, bottom: 30 },
		xAxis: { type: "category", data: months.slice(0, 4) },
		yAxis: { type: "value" },
		series: [{ type: "bar", data: [52, 88, 64, 120], itemStyle: { color: "#4D9DE0" } }],
	};
}

/** Series as a list. A single series object becomes a one-element list; anything that is neither
 *  an array nor an object (including a missing key) becomes an empty list. */
export function seriesList(v: unknown): unknown[] {
	if (Array.isArray(v)) return v;
	return isRec(v) ? [v] : [];
}

/* ---- chart colors ----
   Chart colors must be valid CSS colors (canvas fillStyle), while the rest of the deck writes bare
   hex ("1A1A1A"). Two conventions in one file once turned seven charts black: canvas silently
   keeps the previous color for an invalid string, with no error.

   Only strings that are not valid colors but become a valid 6- or 8-digit hex color with "#" are
   changed. Both conditions are needed: valid values (named colors, rgba(), transparent) must stay,
   and the length limit matters because words such as "fade" or "beef" are valid 4-digit hex with
   "#". Bare hex is 6 digits by convention, so 3 and 4 digits are reported, not fixed. */
const CHART_COLOR_KEY = /^(color|borderColor|backgroundColor|shadowColor|textBorderColor|textShadowColor|areaColor|fill|stroke)$/;

function fixChartColor(v: string, k: string, out: NormalizeReport, isColor: (v: string) => boolean): string | undefined {
	if (!CHART_COLOR_KEY.test(k) || !v) return undefined;
	if (isColor(v)) return undefined;
	if (/^[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/.test(v) && isColor(`#${v}`)) {
		out.colorFixed++;
		return `#${v}`;
	}
	if (out.colorBad.length < 20) out.colorBad.push(`${k}: ${v.slice(0, 24)}`);
	return undefined; // still invalid with "#": keep as is, only report
}

/** Repairs chart colors in place. Array items inherit their parent's key (a top-level palette
 *  `color: [...]`, `visualMap.inRange.color: [...]`). */
export function normChartColors(node: unknown, key: string, out: NormalizeReport, isColor: (v: string) => boolean): void {
	if (Array.isArray(node)) {
		const list = node as unknown[];
		list.forEach((v, i) => {
			if (typeof v === "string") {
				const f = fixChartColor(v, key, out, isColor);
				if (f !== undefined) list[i] = f;
			} else normChartColors(v, key, out, isColor);
		});
		return;
	}
	if (!isObj(node)) return;
	for (const k of Object.keys(node)) {
		const v = node[k];
		if (typeof v === "string") {
			const f = fixChartColor(v, k, out, isColor);
			if (f !== undefined) node[k] = f;
		} else normChartColors(v, k, out, isColor);
	}
}

/* ---- deck maps ----
   A map series needs echarts.registerMap(name, GeoJSON), a runtime call outside the option, so the
   option alone cannot carry map geometry. The deck keeps GeoJSON in deck.maps, which makes map
   charts portable. Map series have no native PowerPoint equivalent and export as images. */
/* registerMap() does not take only GeoJSON. A definition with an `svg` field is read as an SVG map,
   and the <image> in that SVG is a picture the chart loads from its address, so opening the page
   would send a request (S07). `geoJson` and `geoJSON` are the other two wrappers it unpacks. None of
   the three is GeoJSON, so a definition that has one is not a map of this deck. */
const MAP_WRAPPER_KEYS = ["svg", "geoJson", "geoJSON"];

/** Whether `g` is GeoJSON itself and not one of ECharts' other ways to give a map. */
export const isPlainGeoJson = (g: Rec): boolean => !MAP_WRAPPER_KEYS.some((k) => hasOwn(g, k));

export function normMaps(m: unknown): Rec | null {
	if (!isRec(m)) return null;
	const o: Rec = {};
	for (const k of Object.keys(m)) {
		const g = m[k];
		const name = str(k).trim().slice(0, 40);
		if (!name || !isObj(g) || !isPlainGeoJson(g)) continue;
		// Only the two GeoJSON top-level shapes. registerMap accepts anything and fails later, while
		// drawing, with an error that does not point back here.
		const ok = g.type === "FeatureCollection" ? Array.isArray(g.features) : g.type === "GeometryCollection" ? Array.isArray(g.geometries) : false;
		if (ok) setOwn(o, name, g);
	}
	return Object.keys(o).length ? o : null;
}

/* Two silent failures of map series, both showing as "that region is not colored" rather than an
   error: series.map names a map that does not exist (blank chart), or data[].name does not match
   the GeoJSON properties.name (that region keeps the base color; seen in practice with a trailing
   " City"). */
export function checkMapSeries(s: unknown, out: NormalizeReport, maps: Rec | null): void {
	if (!isObj(s) || s.type !== "map" || !s.map) return;
	const name = str(s.map);
	const mp = maps ? own(maps, name) : undefined;
	if (!isObj(mp)) {
		if (!out.mapMissing.includes(name)) out.mapMissing.push(name);
		return;
	}
	const names = new Set<unknown>();
	for (const f of Array.isArray(mp.features) ? (mp.features as unknown[]) : []) {
		const props = isObj(f) && isObj(f.properties) ? f.properties : {};
		names.add(props.name);
	}
	for (const d of Array.isArray(s.data) ? (s.data as unknown[]) : []) {
		if (!isObj(d) || !d.name || names.has(d.name)) continue;
		const n = str(d.name);
		if (out.mapNameBad.length < 20 && !out.mapNameBad.includes(n)) out.mapNameBad.push(n);
	}
}

/* ---- native PowerPoint charts ----
   Series types without a native PowerPoint chart; such charts always export as images. */
const NATIVE_UNSUPPORTED: Readonly<Record<string, true>> = {
	sankey: true, treemap: true, sunburst: true, gauge: true, graph: true, heatmap: true, candlestick: true,
	boxplot: true, funnel: true, parallel: true, themeRiver: true, tree: true, map: true, pictorialBar: true,
	custom: true, effectScatter: true,
};

function truthyLength(v: unknown): boolean {
	if (typeof v === "string") return v.length > 0;
	return isObj(v) && !!v.length;
}

function isCategoryAxis(ax: unknown): boolean {
	return isObj(ax) && ax.type === "category" && Array.isArray(ax.data);
}

/** A coordinate as a number. A name or a date is none: the axes of a native scatter chart only know numbers. */
const coordinate = (v: unknown): number | null => (typeof v === "string" && v.trim() === "" ? null : dataNumber(v));

/** x and y of an entry of a scatter series, null for what is missing. Without an x there is no y either:
 *  PowerPoint would put such a point at its number in the list. */
export function scatterPoint(d: unknown): [x: number | null, y: number | null] {
	const v = isRec(d) ? d.value : d;
	const x = Array.isArray(v) ? coordinate(v[0]) : null;
	return [x, x === null ? null : coordinate((v as unknown[])[1])];
}

const hasScatterPoint = (s: Rec): boolean => Array.isArray(s.data) && (s.data as unknown[]).some((d) => scatterPoint(d)[1] !== null);

/** Whether the option maps to a native PowerPoint chart. The `native` flag is kept only when it
 *  does, so a deck never carries a state that fails at export. Export builds the actual mapping on
 *  the same conditions. */
export function nativeChartOk(op: unknown): boolean {
	if (!isObj(op)) return false;
	const ss = seriesList(op.series).filter(isObj);
	const s0 = ss[0];
	if (!s0) return false;
	const t0 = s0.type;
	if (ss.some((s) => own(NATIVE_UNSUPPORTED, s.type))) return false;
	// Scatter series among series with lines from point to point: one kind of chart in PowerPoint
	if (isNativeXy(op, ss)) return ss.some(hasScatterPoint);
	if (ss.some((s) => s.type !== t0)) return false;
	if (t0 === "radar") return radarRefusal(op, ss) === null;
	if (t0 === "pie") return truthyLength(s0.data || []);
	if (!isCategoryAxis(op.xAxis) && !isCategoryAxis(op.yAxis)) return false;
	return t0 === "bar" || t0 === "line";
}

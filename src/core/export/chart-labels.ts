/* Data labels of native charts (X13). The export library has one switch, size and color for the labels of all
 * series and nothing for a single point, so what each series and point sets is written into the finished chart
 * part. Fonts keep the mark of chart-fonts.ts and are settled there afterwards. */
import { fontPoints, TEXT_PT } from "../model/option-number";
import { isObj, type Rec } from "../model/util";
import { ownFace, pointFace } from "./chart-fonts";
import type { LossCode } from "./chart-losses";
import { piePlaceLost, sliceLabelShown } from "./chart-pie";

export interface LabelStyle {
	readonly show: boolean;
	/** In points. */
	readonly size: number;
	/** Six hex digits. */
	readonly color: string;
}

export interface PointLabel extends LabelStyle {
	readonly index: number;
	/** The font of this one label ("" for the fonts of the deck), or null for the one of its series. */
	readonly face: string | null;
}

export interface SeriesLabels extends LabelStyle {
	readonly points: readonly PointLabel[];
}

const rec = (v: unknown): Rec => (isObj(v) ? v : {});

/* What the library writes for a label without a color. */
const COLOR = "000000";

/** Whether the canvas draws a label with these settings. */
const shownIn = (s: Rec | undefined): ((label: Rec) => boolean) => (s?.type === "pie" ? sliceLabelShown : (label) => !!label.show);

const styleOf = (label: Rec, show: boolean, hex: (c: unknown) => string | null): LabelStyle => ({
	show,
	size: fontPoints(label.fontSize) ?? TEXT_PT,
	color: hex(label.color) ?? COLOR,
});

/** The labels of one series. A point's label takes what it does not set from the series, as on the canvas. */
export function seriesLabels(s: Rec, hex: (c: unknown) => string | null): SeriesLabels {
	const base = rec(s.label);
	const shown = shownIn(s);
	const all = styleOf(base, shown(base), hex);
	const points: PointLabel[] = [];
	(Array.isArray(s.data) ? (s.data as unknown[]) : []).forEach((d, index) => {
		const label = isObj(d) && !Array.isArray(d) ? d.label : null;
		if (!isObj(label)) return;
		const st = styleOf({ ...base, ...label }, shown({ ...base, ...label }), hex);
		const face = typeof label.fontFamily === "string" && label.fontFamily !== base.fontFamily ? ownFace(label) : null;
		if (st.show === all.show && (!st.show || (st.size === all.size && st.color === all.color && face === null))) return;
		points.push({ ...st, index, face });
	});
	return { ...all, points };
}

/** What the labels lose: a text of their own, a place other than the one written for the whole chart, or the one
 *  outside, where the chart cannot have it (`placeOf` then names another). The slices of a pie each have their own. */
export function lostLabelSettings(ss: readonly Rec[], placeOf: (position: unknown) => string | undefined): LossCode[] {
	if (ss[0]?.type === "pie") return piePlaceLost(ss[0]) ? ["labelPosition"] : [];
	const lost = new Set<LossCode>();
	const place = placeOf(rec(ss[0]?.label).position);
	const check = (label: Rec): void => {
		if (!label.show) return;
		if (placeOf(label.position) !== place) lost.add("labelPosition");
		if (label.position === "outside" && placeOf("outside") !== "outEnd") lost.add("labelOutside");
	};
	for (const s of ss) {
		const base = rec(s.label);
		check(base);
		for (const d of Array.isArray(s.data) ? (s.data as unknown[]) : []) {
			if (!isObj(d) || Array.isArray(d) || !isObj(d.label)) continue;
			if (typeof d.label.formatter === "string") lost.add("labelFormatter");
			check({ ...base, ...d.label });
		}
	}
	return [...lost];
}

const restyle = (xml: string, st: LabelStyle): string =>
	xml
		.replace(/(<a:defRPr\b[^>]*?\bsz=")\d+/, `$1${Math.round(st.size * 100)}`)
		.replace(/(<a:srgbClr val=")[0-9A-Fa-f]{6}/, `$1${st.color}`)
		.replace(/(<c:showVal val=")\d/, `$1${st.show ? 1 : 0}`);

/** The label of one point; one that is hidden is written as deleted, the way PowerPoint itself writes it. */
function pointXml(p: PointLabel, body: string): string {
	const idx = `<c:idx val="${p.index}"/>`;
	if (!p.show) return `<c:dLbl>${idx}<c:delete val="1"/></c:dLbl>`;
	const styled = restyle(body, p);
	const face = p.face;
	return `<c:dLbl>${idx}${face === null ? styled : styled.replace(/(<a:latin typeface=")[^"]*/, (_m, head: string) => head + pointFace(face))}</c:dLbl>`;
}

/* A pie has a label for each item already; the settings after them are not those of a label that is drawn. */
function pieLabels(group: string, st: SeriesLabels): string {
	return group.replace(/<c:dLbl>\s*<c:idx val="(\d+)"\/>([\s\S]*?)<\/c:dLbl>/g, (m, idx: string, body: string) => {
		const p = st.points.find((x) => x.index === Number(idx));
		return p ? pointXml(p, body) : restyle(m, st);
	});
}

function labelGroup(group: string, st: SeriesLabels): string {
	if (group.includes("<c:dLbl>")) return pieLabels(group, st);
	const body = restyle(group.slice("<c:dLbls>".length, -"</c:dLbls>".length), st);
	// Leader lines belong to the group, not to a single label
	const single = body.replace(/\s*<c:showLeaderLines\b[^>]*\/>/, "");
	return `<c:dLbls>${st.points.map((p) => pointXml(p, single)).join("")}${body}</c:dLbls>`;
}

const GROUP = /<c:dLbls>[\s\S]*?<\/c:dLbls>/;

/** The chart part with the labels of each series (in order) and of its points. */
export function patchChartLabels(xml: string, labels: readonly SeriesLabels[]): string {
	// The series of a scatter chart have no labels of their own, only the chart has: each gets a copy
	const shared = GROUP.exec(xml.slice(xml.lastIndexOf("</c:ser>")))?.[0];
	let i = 0;
	return xml.replace(/<c:ser>[\s\S]*?<\/c:ser>/g, (ser) => {
		const st = labels[i++];
		if (!st) return ser;
		if (GROUP.test(ser)) return ser.replace(GROUP, (group) => labelGroup(group, st));
		return shared && labels.some((l) => l.show || l.points.length > 0) ? ser.replace("<c:xVal>", () => `${labelGroup(shared, st)}<c:xVal>`) : ser;
	});
}

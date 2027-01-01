/* Minor grid lines and hidden labels of the value axes of native charts (X12). The export library has no
 * option for the first, and none for the labels of a scatter chart, so both are read from the ECharts
 * option here and written into the axes of the finished chart part. */
import { axisStep, lineWidth } from "../model/option-number";
import { isObj, own, type Rec } from "../model/util";
import type { SeeThrough } from "./chart-see-through";
import type { BubbleLooks } from "./chart-bubble";
import type { SeriesFill } from "./chart-fills";
import type { SeriesLabels } from "./chart-labels";
import type { ChartLayout } from "./chart-layout";
import type { Report } from "./chart-losses";
import type { PieText } from "./chart-pie";
import type { SeriesPoints } from "./chart-points";
import type { RadarLooks } from "./chart-radar";
import type { RowSpan } from "./chart-scatter";
import type { ScatterLook } from "./chart-scatter-look";
import { patchTurned, type TurnedAxes } from "./chart-turned";

/** What a value axis of the native chart gets from the axis (or axes) of the option. */
export interface AxisExtras {
	readonly hideLabels: boolean;
	readonly minor: MinorGrid | null;
	/** The major unit the minor grid belongs to; null without one, and when it is left to PowerPoint. */
	readonly step: number | null;
}

export interface MinorGrid {
	/** Six hex digits. */
	readonly color: string;
	readonly width: number;
	readonly dash: "solid" | "dash" | "dot";
	/** Distance of the lines on the axis; null leaves it to PowerPoint. */
	readonly unit: number | null;
}

const rec = (v: unknown): Rec => (isObj(v) ? v : {});
const DASH: Readonly<Record<string, MinorGrid["dash"]>> = { dashed: "dash", dotted: "dot" };
const EMU_PER_PT = 12700;

/* What ECharts draws when the option does not say: a very light line, a step in five parts. */
const MINOR_COLOR = "F4F7FD";
const PARTS = 5;

/** The distance of the major lines, given into how many parts the minor ones divide it; null when it is not known. */
export type StepOf = (parts: number) => number | null;

/** The minor grid of one axis with the step it belongs to, or null. */
function minorGrid(ax: Rec, stepOf: StepOf, hex: (c: unknown) => string | null, lost: Report): { grid: MinorGrid; step: number | null } | null {
	const minor = rec(ax.minorSplitLine);
	const st = rec(minor.lineStyle);
	const width = lineWidth(st.width, 1);
	if (!minor.show || ax.show === false || !(width > 0)) return null;
	const n = axisStep(rec(ax.minorTick).splitNumber);
	const parts = n !== undefined && n < 100 ? n : PARTS;
	/* Without a step PowerPoint picks the major unit, and a fifth of it for the minor one: a distance written
	   here for a unit that is not known would put the minor lines out of step with the major ones. */
	const step = stepOf(parts);
	const unit = step === null ? null : (axisStep(Number((step / parts).toPrecision(12))) ?? null);
	if (unit === null) lost("minorGridInterval");
	return { grid: { color: hex(st.color) ?? MINOR_COLOR, width, dash: own(DASH, st.type) ?? "solid", unit }, step: unit === null ? null : step };
}

/** What the value axis of the native chart gets. `axis` is a key of the option: an axis, or a list of them when the
 *  chart has two; those share one axis in the native chart, so its labels go only when all of them hide theirs.
 *  `stepOf` is called only for minor grid lines that are drawn: it may have to ask ECharts. */
export function valueAxisExtras(axis: unknown, stepOf: StepOf, hex: (c: unknown) => string | null, lost: Report): AxisExtras {
	const all = (Array.isArray(axis) ? (axis as unknown[]) : [axis]).filter(isObj);
	const hidden = all.filter((ax) => rec(ax.axisLabel).show === false).length;
	if (hidden > 0 && hidden < all.length) lost("hiddenValueLabels");
	const minors = all.map((ax) => minorGrid(ax, stepOf, hex, lost)).filter((m) => m !== null);
	if (minors.length > 1) lost("minorGrid");
	return { hideLabels: hidden > 0 && hidden === all.length, minor: minors[0]?.grid ?? null, step: minors[0]?.step ?? null };
}

function patchAxis(xml: string, x: AxisExtras): string {
	/* Not <c:delete>: that takes the axis line and its ticks away with the labels. */
	let out = x.hideLabels ? xml.replace(/(<c:tickLblPos val=")\w+/, "$1none") : xml;
	const m = x.minor;
	if (!m) return out;
	const lines =
		`<c:minorGridlines><c:spPr><a:ln w="${Math.round(m.width * EMU_PER_PT)}" cap="flat"><a:solidFill><a:srgbClr val="${m.color}"/></a:solidFill>` +
		`<a:prstDash val="${m.dash}"/><a:round/></a:ln></c:spPr></c:minorGridlines>`;
	out = out.replace(/<c:axPos\b[^>]*\/>(?:\s*<c:majorGridlines>[\s\S]*?<\/c:majorGridlines>)?/, (head) => head + lines);
	return m.unit === null ? out : out.replace(/<\/c:valAx>$/, (end) => `<c:minorUnit val="${String(m.unit)}"/>${end}`);
}

/** What is written into the finished chart part because the export library cannot. */
export interface ChartExtras {
	/** In the order of the part: category (or x) axis first. */
	readonly axes: readonly (AxisExtras | null)[];
	/** The places of both axes when one of them runs the other way. */
	readonly turned?: TurnedAxes | null;
	/** The data labels of each series, in the order of the part. */
	readonly labels: readonly SeriesLabels[];
	/** Where the parts stand; known once the size of the element is. */
	readonly layout?: ChartLayout;
	/** Areas, bars and slices of each series; lines and points have none. */
	readonly fills?: readonly SeriesFill[];
	/** The data points of each series of a line chart, or the lines of an area chart. */
	readonly points?: readonly SeriesPoints[];
	/** Only for pies and doughnuts: what the label of each slice says, null for one that says nothing. */
	readonly pieTexts?: readonly (PieText | null)[];
	/** Only for scatter charts: the rows of each series, null when all series share theirs. */
	readonly rows?: readonly RowSpan[] | null;
	/** Only for scatter charts: the points and the line of each series. */
	readonly looks?: readonly ScatterLook[];
	/** Only for bubble charts: their scale and the look of each series. */
	readonly bubbles?: BubbleLooks;
	/** Only for radar charts: the look of each shape. */
	readonly radar?: RadarLooks;
	/** The see-through colors, by the digits written in place of them. */
	readonly seeThrough?: SeeThrough;
}

/** The chart part with the extras written into its axes. */
export function patchChartAxes(xml: string, axes: ChartExtras["axes"], turned?: TurnedAxes | null): string {
	let i = 0;
	return (turned ? patchTurned(xml, turned) : xml).replace(/<c:(catAx|valAx)>[\s\S]*?<\/c:\1>/g, (ax) => {
		const x = axes[i++];
		return x ? patchAxis(ax, x) : ax;
	});
}

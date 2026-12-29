/* The order of bars that lie or stand side by side (X18, X24). On the canvas the first series is the upper or the left
 * bar of its category, always: ECharts 5.5.1 counts the bars of a category in px from the top or the left
 * (layout/barGrid.js), whichever way the axes run. In the format it is the one next to the start of the category axis:
 * at the bottom, and with orientation maxMin at the top or at the right. Where the two differ, the series are written
 * the other way round, with all that goes by their number; the columns of the sheet follow, as the export library makes
 * them from the same list. PowerPoint lists the bars of an axis that starts at the bottom in the legend from the last to
 * the first, too. Turning c:order alone would leave the columns as they are, but LibreOffice does not read it. */
import type { ChartExtras } from "./chart-axes";
import { reverseNumberFaces } from "./chart-fonts";
import { barsFromEnd } from "./chart-turned";
import type { ChartSeriesData } from "./native-chart";
import type { Opts } from "./runs";

/** The parts of a chart that go by the number of the series; `lineSeries` does too, but bars have none. */
interface BySeries {
	readonly data: ChartSeriesData[];
	readonly opts: Opts;
	readonly extras: ChartExtras;
}

/** The chart with its series in the order they are written; the same object when that is the one of the option. A chart
 *  with a stack puts all its series on top of one another, from the axis on as the canvas does. */
export function inWrittenOrder<T extends BySeries>(chart: T): T {
	const { data, opts, extras } = chart;
	if (opts.barGrouping !== "clustered" || data.length < 2 || !barsFromEnd(opts)) return chart;
	return {
		...chart,
		data: [...data].reverse(),
		opts: { ...opts, chartColors: [...(opts.chartColors as string[])].reverse(), dataLabelFontFace: reverseNumberFaces(opts.dataLabelFontFace) },
		extras: { ...extras, labels: [...extras.labels].reverse(), fills: [...(extras.fills ?? [])].reverse() },
	};
}

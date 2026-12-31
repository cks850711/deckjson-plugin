/* The visual page of the chart window as a description (C02): which fields there are for this
 * option, what each shows and what writing it does. Built from the option without touching it. The
 * editor draws it; the window's keys, the tests and the language check read it. */
import { chartKind, chartShape } from "./chart-edit";
import type { ChartForm, ChartFormCtx } from "./chart-form-base";
import { bubbleItems, bubbleSeriesSection } from "./chart-form-bubble";
import { radarAxisSection, radarGridSection, radarSeriesSection } from "./chart-form-radar";
import { joinItems, xyAxisSection, xyGridSection, xySeriesSection } from "./chart-form-xy";
import { labelSection, layoutSection, legendSection, seriesSection } from "./chart-form-rest";
import { axisSection, gridSection, kindSection, titleSection, type Part } from "./chart-form-top";
import type { Rec } from "./util";

export * from "./chart-form-base";

export function buildChartForm(op: Rec, ctx: ChartFormCtx): ChartForm {
	const sh = chartShape(op);
	const p: Part = { op, sh, kind: chartKind(op, sh), ctx };
	const xy = sh.kind === "xy";
	const kind = kindSection(p);
	const bubble = p.kind === "bubble";
	if (xy) kind.rows[0]?.push(...(bubble ? bubbleItems(p) : joinItems(op)));
	const radar = sh.kind === "radar";
	const axis = radar ? radarAxisSection : xy ? xyAxisSection : axisSection;
	const grid = radar ? radarGridSection : xy ? xyGridSection : gridSection;
	const look = radar ? radarSeriesSection : bubble ? bubbleSeriesSection : xy ? xySeriesSection : seriesSection;
	const all = [kind, titleSection(p), axis(p), grid(p), legendSection(p), labelSection(p), look(p), layoutSection(p)];
	return { sections: all.filter((s) => s !== null) };
}

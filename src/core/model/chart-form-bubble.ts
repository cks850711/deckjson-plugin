/* The parts of the chart window's visual page that only a bubble chart has (C05): how large the bubbles are, and what
 * those of each series look like. The rest of the page is that of a scatter chart (chart-form-xy.ts). */
import { CHART_PAL } from "../export/chart-palette";
import { countUndrawn, largestPx, setLargest } from "./chart-bubble";
import { cvSet } from "./chart-edit";
import { colorF, get, hexOf, hint, numberF, rowName, section, type Item, type Section } from "./chart-form-base";
import { AUTO, indexed, seriesOf, type Part } from "./chart-form-top";
import { settingNumber } from "./option-number";
import { text } from "./util";

/** ECharts draws the points of a scatter chart a little transparent. */
const SOLID = 0.8;
const NEW_PX = 60;

export function bubbleItems({ op, ctx }: Part): Item[] {
	const ss = seriesOf(op);
	const px = largestPx(op, ss);
	// Circles that do not follow the sizes are drawn whatever the size is
	const gone = px === null ? 0 : countUndrawn(ss);
	return [
		numberF("泡泡大小", px, (o, v) => setLargest(seriesOf(o), v && v > 0 ? v : (ctx.bubble?.(o) ?? NEW_PX)), { min: 4, max: 600, unit: "px", placeholder: AUTO, tip: "最大那顆泡泡的直徑；其他的面積照數字的比例" }),
		...(px === null ? [hint("（圓的大小是手寫的，沒有跟著數字；設定泡泡大小後就會跟著）")] : []),
		...(gone ? [hint(["（有 {0} 顆沒有畫出來：大小要大於 0）", gone])] : []),
	];
}

export function bubbleSeriesSection({ op }: Part): Section {
	const rows = indexed(op).map(([s, i]): Item[] => {
		const at = (k: string): string => `series.${String(i)}.itemStyle.${k}`;
		const border = Number(get(s, "itemStyle.borderWidth")) || 0;
		return [
			rowName(s.name ? { raw: text(s.name) } : ["數列 {0}", i + 1]),
			colorF("系列顏色", hexOf(get(s, "itemStyle.color"), CHART_PAL[i % CHART_PAL.length] ?? "5470C6"), (o, h) => cvSet(o, at("color"), `#${h}`)),
			numberF("不透明度", Math.round((settingNumber(get(s, "itemStyle.opacity")) ?? SOLID) * 100), (o, v) => cvSet(o, at("opacity"), v === undefined ? undefined : Math.max(0, Math.min(100, v)) / 100), { min: 0, max: 100, unit: "%", placeholder: "80" }),
			numberF("邊框", border, (o, v) => {
				cvSet(o, at("borderWidth"), v || undefined);
				/* The canvas draws a border only when it has a color. */
				if (v && !get(o, at("borderColor"))) cvSet(o, at("borderColor"), "#FFFFFF");
			}, { min: 0, max: 10, unit: "px" }),
			...(border > 0 ? [colorF("邊框顏色", hexOf(get(s, "itemStyle.borderColor"), "FFFFFF"), (o, h) => cvSet(o, at("borderColor"), `#${h}`))] : []),
		];
	});
	return section("系列外觀", rows);
}

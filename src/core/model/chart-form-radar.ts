/* The parts of the chart window's visual page that only a radar chart has (C06): the ends of its spokes, its rings, and
 * the line, the fill and the points of each shape. */
import { CHART_PAL } from "../export/chart-palette";
import { cvSet } from "./chart-edit";
import { checkF, colorF, get, hexOf, hint, numberF, rowName, section, selectF, type Item, type Section, type Text } from "./chart-form-base";
import { AUTO, LINE_TYPES, PNG_ONLY, seriesOf, type Part } from "./chart-form-top";
import { fullShape, hasPoints, markName, radarParts, setMax, sharedScale, type RadarParts } from "./chart-radar";
import { settingNumber } from "./option-number";
import { cloneJson, isRec, text, type Rec } from "./util";

const partsOf = (op: Rec): RadarParts | null => radarParts(op, seriesOf(op));
/** Writes to the radar of the option. */
const onRadar = (o: Rec, path: string, v: unknown): void => {
	const p = partsOf(o);
	if (p) cvSet(p.radar, path, v);
};

/** The value all spokes have under `key`, or undefined. */
function common(marks: readonly Rec[], key: string): unknown {
	const [first] = marks;
	return marks.every((m) => settingNumber(m[key]) === settingNumber(first?.[key])) ? first?.[key] : undefined;
}

function endItems({ marks }: RadarParts): Item[] {
	const differ = (key: string): boolean => common(marks, key) === undefined && marks.some((m) => m[key] !== undefined);
	return [
		numberF("最大值", common(marks, "max"), (o, v) => {
			const p = partsOf(o);
			if (p) setMax(p, v);
		}, { width: 72, placeholder: differ("max") ? "各項不同" : AUTO, tip: "全部項目共用；清空就依資料自動給一個整數" }),
		numberF("最小值", common(marks, "min"), (o, v) => partsOf(o)?.marks.forEach((m) => cvSet(m, "min", v)), { width: 72, placeholder: differ("min") ? "各項不同" : "0", tip: "全部項目共用" }),
		hint(sharedScale(marks) ? "（全部項目共用）" : "（各項目的最大值或最小值不同，匯出成 PowerPoint 會是圖片）"),
	];
}

const markItems = ({ marks }: RadarParts): Item[] => [
	hint("各項目的最大值"),
	...marks.flatMap((m, i): Item[] => [
		rowName(markName(m) ? { raw: markName(m) } : ["項目 {0}", i + 1]),
		numberF("", m.max, (o, v) => {
			const mark = partsOf(o)?.marks[i];
			if (mark) cvSet(mark, "max", v);
		}, { width: 72, placeholder: AUTO }),
	]),
];

export function radarAxisSection({ op }: Part): Section | null {
	const p = partsOf(op);
	if (!p) return null;
	const { radar } = p;
	const style = (path: string): unknown => get(radar, path);
	return section("座標軸", [
		endItems(p),
		markItems(p),
		[
			checkF("項目名稱", style("axisName.show") !== false, (o, v) => onRadar(o, "axisName.show", v ? undefined : false)),
			numberF("字級", style("axisName.fontSize"), (o, v) => onRadar(o, "axisName.fontSize", v), { min: 6, max: 36, placeholder: "12", unit: "px" }),
			colorF("項目名稱的顏色", hexOf(style("axisName.color") ?? style("axisLine.lineStyle.color"), "BBBBBB"), (o, h) => onRadar(o, "axisName.color", `#${h}`)),
			checkF("數值軸標籤", style("axisLabel.show") === true, (o, v) => onRadar(o, "axisLabel.show", v || undefined)),
		],
		[
			checkF("軸線", style("axisLine.show") !== false, (o, v) => onRadar(o, "axisLine.show", v ? undefined : false)),
			colorF("軸線顏色", hexOf(style("axisLine.lineStyle.color"), "BBBBBB"), (o, h) => onRadar(o, "axisLine.lineStyle.color", `#${h}`)),
			numberF("粗細", style("axisLine.lineStyle.width"), (o, v) => onRadar(o, "axisLine.lineStyle.width", v), { min: 0.5, max: 8, step: 0.5, placeholder: "1", unit: "px" }),
		],
	]);
}

const OUTLINES: readonly (readonly [string, Text])[] = [["polygon", "多邊形"], ["circle", "圓形"]];

export function radarGridSection({ op, ctx }: Part): Section | null {
	const p = partsOf(op);
	if (!p) return null;
	const style = (path: string): unknown => get(p.radar, path);
	return section("格線", [
		[
			rowName("雷達的外形"),
			selectF(style("shape") === "circle" ? "circle" : "polygon", OUTLINES, (o, v) => onRadar(o, "shape", v === "circle" ? v : undefined), { tip: "PowerPoint 的雷達圖只有多邊形" }),
		],
		[
			checkF("格線", style("splitLine.show") !== false, (o, v) => onRadar(o, "splitLine.show", v ? undefined : false)),
			colorF("格線顏色", hexOf(style("splitLine.lineStyle.color"), "E0E6F1"), (o, h) => onRadar(o, "splitLine.lineStyle.color", `#${h}`), { labelled: true }),
			numberF("線寬", style("splitLine.lineStyle.width"), (o, v) => onRadar(o, "splitLine.lineStyle.width", v), { min: 0.5, max: 6, step: 0.5, placeholder: "1", unit: "px" }),
			selectF(text(style("splitLine.lineStyle.type")) || "solid", LINE_TYPES, (o, v) => onRadar(o, "splitLine.lineStyle.type", v === "solid" ? undefined : v)),
		],
		[checkF("各圈底色", style("splitArea.show") !== false, (o, v) => onRadar(o, "splitArea.show", v), { png: true, ...(ctx.nat ? { lock: PNG_ONLY } : {}) })],
	]);
}

/** The shape at `n` to write into; one that is only its list of values becomes an object. */
function shapeAt(o: Rec, n: number): Rec | null {
	const p = partsOf(o);
	if (!p) return null;
	const shape = p.shapes[n];
	const own: Rec = isRec(shape) ? shape : { value: shape };
	p.shapes[n] = own;
	return own;
}

/** How large ECharts draws a point. */
const POINT_PX = 8;

/** How solid a fill is that is switched on here: what lies below it can still be read. */
const NEW_FILL = 0.3;

function setFill(o: Rec, n: number, on: boolean): void {
	const p = partsOf(o);
	const own = shapeAt(o, n);
	if (!p || !own) return;
	if (on) own.areaStyle = { opacity: NEW_FILL };
	else {
		// A fill set for all shapes at once goes to each of the others
		if (isRec(p.s.areaStyle)) for (let i = 0; i < p.shapes.length; i++) cvSet(shapeAt(o, i) ?? {}, "areaStyle", { ...cloneJson(p.s.areaStyle), ...(fullShape({}, p.shapes[i]).areaStyle as Rec | undefined) });
		Reflect.deleteProperty(p.s, "areaStyle");
		Reflect.deleteProperty(own, "areaStyle");
	}
}

function fillItems(full: Rec, n: number): Item[] {
	const filled = isRec(full.areaStyle);
	return [
		checkF("填色", filled, (o, v) => setFill(o, n, v)),
		...(filled ? [numberF("不透明度", Math.round((settingNumber(get(full, "areaStyle.opacity")) ?? 0.7) * 100), (o, v) => cvSet(shapeAt(o, n) ?? {}, "areaStyle.opacity", v === undefined ? undefined : Math.max(0, Math.min(100, v)) / 100), { min: 0, max: 100, unit: "%", placeholder: "70" })] : []),
	];
}

function shapeItems(s: Rec, shape: unknown, n: number): Item[] {
	const full = fullShape(s, shape);
	const set = (path: string, v: unknown) => (o: Rec): void => cvSet(shapeAt(o, n) ?? {}, path, v);
	const dots = hasPoints(full);
	return [
		rowName(full.name ? { raw: text(full.name) } : ["數列 {0}", n + 1]),
		colorF("線與資料點的顏色", hexOf(get(full, "itemStyle.color") ?? get(full, "lineStyle.color"), CHART_PAL[n % CHART_PAL.length] ?? "5470C6"), (o, h) => {
			set("itemStyle.color", `#${h}`)(o);
			/* The line and the fill follow it, unless they have a color of their own. */
			for (const k of ["lineStyle", "areaStyle"]) if (get(full, `${k}.color`) !== undefined) set(`${k}.color`, `#${h}`)(o);
		}),
		numberF("線寬", get(full, "lineStyle.width") ?? 2, (o, v) => set("lineStyle.width", v)(o), { min: 0.5, max: 12, step: 0.5, unit: "px" }),
		selectF(text(get(full, "lineStyle.type")) || "solid", LINE_TYPES, (o, v) => set("lineStyle.type", v)(o), { tip: "線的樣式" }),
		...fillItems(full, n),
		checkF("端點", dots, (o, v) => {
			if (v && full.symbol === "none") set("symbol", "circle")(o);
			set("symbolSize", v ? POINT_PX : 0)(o);
		}),
		...(dots ? [numberF("端點大小", full.symbolSize, (o, v) => set("symbolSize", v)(o), { min: 2, max: 30, placeholder: String(POINT_PX), unit: "px" })] : []),
	];
}

export function radarSeriesSection({ op }: Part): Section {
	const p = partsOf(op);
	return section("系列外觀", p ? p.shapes.map((shape, n) => shapeItems(p.s, shape, n)) : []);
}

/* The parts of the chart window's visual page that only a scatter chart has (C04): how its points are joined, two axes
 * with numbers, and what the points of each series look like. */
import { CHART_PAL } from "../export/chart-palette";
import { cvSet } from "./chart-edit";
import { checkF, colorF, get, hexOf, hint, numberF, rowName, section, selectF, type Item, type Section, type Text } from "./chart-form-base";
import { AUTO, axisLabelItems, axisLineRow, indexed, LINE_TYPES, seriesOf, type Part } from "./chart-form-top";
import { defaultPoint, joinOf, setJoin, type XyJoin } from "./chart-xy";
import { arr, isRec, own, text, type Rec } from "./util";

const JOINS: readonly (readonly [XyJoin, Text])[] = [["none", "不連線"], ["straight", "連直線"], ["smooth", "連平滑線"]];

/** Joins all series at once; the list says so when they are not alike. */
export function joinItems(op: Rec): Item[] {
	const ss = seriesOf(op);
	const joins = new Set(ss.map(joinOf));
	const [join] = joins;
	const same = joins.size === 1 && join !== undefined;
	return [
		hint("點和點之間"),
		selectF(same ? join : "", same ? JOINS : [["", "各系列不同"], ...JOINS], (o, v) => {
			if (v) for (const s of seriesOf(o)) setJoin(s, v as XyJoin);
		}),
		...(ss.some((s) => arr(s.data).some((d) => isRec(d) && d.name)) ? [hint("（類別名稱不是數字，X 先用 1、2、3…；換回其他圖種時名稱還在）")] : []),
	];
}

const AXES = [["xAxis", "X 軸最小"], ["yAxis", "Y 軸最小"]] as const;

export function xyAxisSection(p: Part): Section {
	const range = AXES.map(([key, least]) => {
		const num = (name: Text, k: string): Item => numberF(name, get(p.op, `${key}.${k}`), (o, v) => cvSet(o, `${key}.${k}`, v), { placeholder: AUTO, width: 72 });
		return [num(least, "min"), num("最大", "max"), num("刻度間隔", "interval"), checkF("反轉", !!get(p.op, `${key}.inverse`), (o, v) => cvSet(o, `${key}.inverse`, v || undefined))];
	});
	return section("座標軸", [...range, axisLineRow(p, "xAxis", "yAxis"), axisLabelItems(p, "xAxis", "yAxis", ["X 軸標籤", "Y 軸標籤", "X 軸標籤傾斜"])]);
}

/** Both axes are divided by lines unless they are switched off; the looks of the lines go to both. */
export function xyGridSection({ op }: Part): Section {
	const at = (key: string, k: string): string => `${key}.splitLine.${k}`;
	const style = (k: string): unknown => get(op, at("yAxis", `lineStyle.${k}`)) ?? get(op, at("xAxis", `lineStyle.${k}`));
	const both = (o: Rec, path: string, v: unknown): void => AXES.forEach(([key]) => cvSet(o, `${key}.${path}`, v));
	const lines = (name: Text, key: string): Item => checkF(name, get(op, at(key, "show")) !== false, (o, v) => cvSet(o, at(key, "show"), v ? undefined : false));
	return section("格線", [
		[
			lines("橫向格線", "yAxis"),
			lines("縱向格線", "xAxis"),
			colorF("格線顏色", hexOf(style("color"), "E0E0E0"), (o, h) => both(o, "splitLine.lineStyle.color", `#${h}`), { labelled: true }),
			numberF("線寬", style("width"), (o, v) => both(o, "splitLine.lineStyle.width", v), { min: 0.5, max: 6, step: 0.5, placeholder: "1", unit: "px" }),
			selectF(text(style("type")) || "solid", LINE_TYPES, (o, v) => both(o, "splitLine.lineStyle.type", v === "solid" ? undefined : v)),
		],
		[checkF("副格線", AXES.some(([key]) => !!get(op, `${key}.minorSplitLine.show`)), (o, v) => both(o, "minorSplitLine.show", v || undefined))],
	]);
}

/** The shapes PowerPoint has too. */
const SHAPES: readonly (readonly [string, Text])[] = [
	["circle", "圓形"], ["rect", "方形"], ["triangle", "三角形"], ["diamond", "菱形"],
	["emptyCircle", "空心圓形"], ["emptyRect", "空心方形"], ["emptyTriangle", "空心三角形"], ["emptyDiamond", "空心菱形"],
];
const SHAPE_NAMES = Object.fromEntries(SHAPES);

function pointItems(s: Rec, i: number): Item[] {
	const at = (k: string): string => `series.${String(i)}.${k}`;
	const joined = s.type === "line";
	const plain = defaultPoint(s);
	const shape = joined && s.showSymbol === false ? "none" : text(s.symbol) || plain.symbol;
	const options: (readonly [string, Text])[] = [...SHAPES, ...(joined ? [["none", "不畫點"] as const] : [])];
	/* A shape that was written by hand (a pin, a picture) stays until another one is picked. */
	if (shape !== "none" && !own(SHAPE_NAMES, shape)) options.push([shape, "自訂形狀"]);
	return [
		selectF(shape, options, (o, v) => {
			cvSet(o, at("symbol"), v);
			if (v !== "none") cvSet(o, at("showSymbol"), undefined);
		}, { tip: "點的形狀" }),
		...(shape === "none" ? [] : [numberF("點大小", s.symbolSize, (o, v) => cvSet(o, at("symbolSize"), v), { min: 2, max: 90, placeholder: String(plain.symbolSize), unit: "px" })]),
	];
}

function joinedItems(s: Rec, i: number): Item[] {
	const at = (k: string): string => `series.${String(i)}.lineStyle.${k}`;
	return [
		numberF("線寬", get(s, "lineStyle.width") ?? 2, (o, v) => cvSet(o, at("width"), v), { min: 0.5, max: 12, step: 0.5, unit: "px" }),
		selectF(text(get(s, "lineStyle.type")) || "solid", LINE_TYPES, (o, v) => cvSet(o, at("type"), v === "solid" ? undefined : v), { tip: "線的樣式" }),
	];
}

export function xySeriesSection({ op }: Part): Section {
	const rows = indexed(op).map(([s, i]): Item[] => {
		const at = (k: string): string => `series.${String(i)}.${k}`;
		const line = s.type === "line" ? get(s, "lineStyle.color") : undefined;
		return [
			rowName(s.name ? { raw: text(s.name) } : ["數列 {0}", i + 1]),
			colorF("線與資料點的顏色", hexOf(get(s, "itemStyle.color") ?? line, CHART_PAL[i % CHART_PAL.length] ?? "5470C6"), (o, h) => {
				cvSet(o, at("itemStyle.color"), `#${h}`);
				/* The line follows the points, unless it was given a colour of its own before. */
				if (get(s, "lineStyle.color") !== undefined) cvSet(o, at("lineStyle.color"), `#${h}`);
			}),
			...pointItems(s, i),
			selectF(joinOf(s), JOINS, (o, v) => {
				const [now] = indexed(o).find(([, n]) => n === i) ?? [];
				if (now) setJoin(now, v as XyJoin);
			}, { tip: "點和點之間" }),
			...(s.type === "line" ? joinedItems(s, i) : []),
		];
	});
	return section("系列外觀", rows);
}

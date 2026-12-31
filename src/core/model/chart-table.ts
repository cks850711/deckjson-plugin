/* Which charts the data table can show (C03). A chart gets a table only when every number in it has one
 * cell and every cell one number; for any other the reason is given, and its data is edited as JSON. In
 * doubt it is the reason: a table that shows the wrong numbers is worse than none. Nothing here changes
 * the option. */
import { seriesList } from "./chart";
import type { Text } from "./chart-edit";
import { isScalar, scalarOf } from "./chart-number";
import { catTable, itemTable, pairOf, radarTable, xyTable, type ChartTable } from "./chart-table-kinds";
import { isBubbles } from "./chart-bubble";
import { bubbleTable, pairsTable } from "./chart-table-pairs";
import { arr, isObj, isRec, own, text, type Rec } from "./util";

export type { ChartTable } from "./chart-table-kinds";
export type TableResult = { table: ChartTable } | { reason: Text };

/** Why there is no table: the end of a sentence that begins with "the data does not fit a table". */
export const NO_TABLE = {
	empty: "這張圖還沒有系列",
	parts: "設定分成好幾份（時間軸，或依大小切換）",
	dataset: "資料集中寫在 dataset 裡，不在各系列裡",
	kind: "「{0}」的資料不是一格一個數字",
	mixed: "不同種類的圖疊在一起",
	several: "這種圖有兩個以上的系列，名稱各自不同",
	polar: "用的不是一般的直角座標",
	encode: "資料用 encode 指定欄位",
	list: "資料不是一份清單",
	many: "一個點有好幾個數字",
	words: "有的數值不是數字",
	noAxis: "找不到寫著類別名稱的座標軸",
	twoAxes: "各系列用的類別不是同一組",
	otherX: "各系列的 X 不一樣",
	noRadar: "找不到雷達圖的指標",
} as const;

/** The names of kinds that have no table; one that is not here goes by the word in its `type`. */
export const KIND_NAMES: Readonly<Record<string, string>> = {
	map: "地圖",
	heatmap: "熱圖",
	candlestick: "K 線圖",
	boxplot: "盒鬚圖",
	sankey: "桑基圖",
	graph: "關係圖",
	tree: "樹狀圖",
	treemap: "矩形樹圖",
	sunburst: "旭日圖",
	parallel: "平行座標圖",
	themeRiver: "河流圖",
	lines: "路線圖",
	custom: "自訂圖",
};

const ITEMS = ["pie", "funnel", "gauge"];
const GRID = ["bar", "line", "scatter", "effectScatter", "pictorialBar"];

const no = (reason: Text): { reason: Text } => ({ reason });
const recs = (v: unknown): Rec[] => (Array.isArray(v) ? (v as unknown[]) : [v]).filter(isRec);
const points = (ss: Rec[]): unknown[] => ss.flatMap((s) => arr(s.data));

/** What is wrong with points that should each have one value; null when nothing is. */
function badValues(list: readonly unknown[]): { reason: Text } | null {
	if (list.some((p) => Array.isArray(scalarOf(p)))) return no(NO_TABLE.many);
	return list.every((p) => isScalar(scalarOf(p))) ? null : no(NO_TABLE.words);
}

/* An axis with a list of names is a category axis, also when it does not say so (ECharts reads it that way). */
const hasNames = (ax: unknown): ax is Rec => isRec(ax) && Array.isArray(ax.data) && (ax.type === undefined || ax.type === "category");

function onAxes(op: Rec, ss: Rec[]): TableResult {
	if (ss.some((s) => s.coordinateSystem !== undefined && s.coordinateSystem !== "cartesian2d")) return no(NO_TABLE.polar);
	if (ss.some((s) => s.encode !== undefined)) return no(NO_TABLE.encode);
	const named = (["xAxis", "yAxis"] as const).filter((key) => recs(op[key]).some(hasNames));
	const [key] = named;
	if (!key) return onValues(op, ss);
	const list = recs(op[key]);
	const used = new Set(ss.map((s) => list[Number(s[`${key}Index`] ?? 0)]));
	const [axis] = used;
	if (named.length > 1 || used.size > 1 || !hasNames(axis) || (list.length > 1 && ss.some((s) => s[`${key}Id`] !== undefined))) return no(NO_TABLE.twoAxes);
	return badValues(points(ss)) ?? { table: catTable(op, ss, axis) };
}

/** No axis has names: the points say where they are themselves. */
function onValues(op: Rec, ss: Rec[]): TableResult {
	const all = points(ss).map(pairOf);
	if (all.some((p) => p.length > 2)) return no(NO_TABLE.many);
	if (all.some((p) => p.length < 2) || (!all.length && ss.some((s) => s.type === "bar"))) return no(NO_TABLE.noAxis);
	if (!all.every((p) => isScalar(p[1]) && !isObj(p[0]))) return no(NO_TABLE.words);
	const xs = (s: Rec | undefined): string => JSON.stringify(arr(s?.data).map((p) => pairOf(p)[0] ?? null));
	const first = xs(ss[0]);
	return ss.every((s) => xs(s) === first) ? { table: xyTable(op, ss) } : no(NO_TABLE.otherX);
}

function radarOf(op: Rec, s: Rec): TableResult {
	const radar = recs(op.radar)[Number(s.radarIndex ?? 0)];
	if (!radar || !Array.isArray(radar.indicator) || !radar.indicator.length || !(radar.indicator as unknown[]).every(isRec)) return no(NO_TABLE.noRadar);
	if (!Array.isArray(s.data)) return no(NO_TABLE.list);
	const lists = (s.data as unknown[]).map(scalarOf);
	if (!lists.every((v) => Array.isArray(v))) return no(NO_TABLE.list);
	return lists.every((v) => (v as unknown[]).every(isScalar)) ? { table: radarTable(op, s, radar) } : no(NO_TABLE.words);
}

function kindReason(type: string): { reason: Text } {
	const known = own(KIND_NAMES, type);
	return no([NO_TABLE.kind, known === undefined ? type || "?" : [known]]);
}

/** The table of a chart as the data page shows it: that of tableOf(), and for a scatter chart whose series have X values
 *  of their own two columns for each series (C04), for a bubble chart three (C05). `apart` asks for those although the X values are the same. */
export function tableFor(op: Rec, apart: boolean): TableResult {
	const one = tableOf(op);
	const ss = seriesList(op.series).filter(isRec);
	if ("reason" in one && one.reason === NO_TABLE.many && isBubbles(ss) && ![op.xAxis, op.yAxis].some((ax) => recs(ax).some(hasNames))) {
		return points(ss).every((p) => pairOf(p).every(isScalar)) ? { table: bubbleTable(op, ss) } : no(NO_TABLE.words);
	}
	if ("reason" in one ? one.reason !== NO_TABLE.otherX : !apart || one.table.kind !== "xy") return one;
	return points(ss).every((p) => isScalar(pairOf(p)[0])) ? { table: pairsTable(op, ss) } : one;
}

/** The table of a chart option with one column of names or X values, or why it has none. */
export function tableOf(op: Rec): TableResult {
	if (["baseOption", "options", "timeline"].some((k) => op[k] !== undefined)) return no(NO_TABLE.parts);
	const ss = seriesList(op.series).filter(isRec);
	const [s0] = ss;
	if (!s0) return no(NO_TABLE.empty);
	const kinds = ss.map((s) => text(s.type));
	const odd = kinds.find((k) => k !== "radar" && !ITEMS.includes(k) && !GRID.includes(k));
	if (odd !== undefined) return kindReason(odd);
	if (op.dataset !== undefined && ss.some((s) => !Array.isArray(s.data))) return no(NO_TABLE.dataset);
	if (ss.some((s) => s.data !== undefined && s.data !== null && !Array.isArray(s.data))) return no(NO_TABLE.list);
	if (kinds.every((k) => GRID.includes(k))) return onAxes(op, ss);
	if (new Set(kinds).size > 1) return no(NO_TABLE.mixed);
	if (ss.length > 1) return no(NO_TABLE.several);
	if (s0.type === "radar") return radarOf(op, s0);
	if (!Array.isArray(s0.data)) return no(NO_TABLE.list);
	return badValues(s0.data) ?? { table: itemTable(op, s0) };
}

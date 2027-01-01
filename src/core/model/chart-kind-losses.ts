/* What a chart loses when its kind changes, and the question asked before (C04, C05, C06). The kinds keep all they have
 * a place for, and what the next one cannot show waits where it can; this is about the rest: numbers of a point beyond
 * its X and Y, the X of a point with a name, data that is not in the series, axes, and what was set for them. An axis
 * with its usual settings is no loss: the chart gets the same one again. */
import { CHART_KINDS, chartKind, chartShape, type ChartKind, type ChartShape, type Text } from "./chart-edit";
import { axesOf, beyondColumns, hasGrids, labelsOf, placed } from "./chart-places";
import { lostInCategories } from "./chart-xy";
import { arr, isRec, text, type Rec } from "./util";

const SAMPLE_CHARS = 30;
const isRound = (kind: ChartKind): boolean => kind === "pie" || kind === "doughnut";
const isPoints = (kind: ChartKind): boolean => kind === "scatter" || kind === "bubble";
const isSet = (v: unknown): boolean => v !== undefined && v !== null && v !== "";

/** Whether somebody gave the axis a range. That it starts at 0 is what an axis does by itself. */
const hasRange = (ax: Rec): boolean => ax.scale === true || isSet(ax.max) || (isSet(ax.min) && Number(ax.min) !== 0);

/** Which axes go, and which stay but become an axis of another type. */
function axesAt(op: Rec, sh: ChartShape, to: ChartKind): { gone: Rec[]; changed: Rec[]; extra: number } {
	const [xs, ys] = [axesOf(op.xAxis), axesOf(op.yAxis)];
	if (sh.kind !== "cat" && sh.kind !== "xy") return { gone: [], changed: [], extra: 0 };
	if (isRound(to) || to === "radar") return { gone: [...xs, ...ys], changed: [], extra: Math.max(0, xs.length - 1) + Math.max(0, ys.length - 1) };
	if (sh.kind === "cat") return { gone: [], changed: isPoints(to) ? axesOf(op[sh.catKey]) : [], extra: 0 };
	if (isPoints(to)) return { gone: [], changed: [], extra: 0 };
	const gone = [...xs.slice(1), ...(hasGrids(op) ? ys.slice(1) : [])];
	return { gone, changed: xs.slice(0, 1), extra: gone.length };
}

function axisLosses(op: Rec, sh: ChartShape, to: ChartKind): Text[] {
	const { gone, changed, extra } = axesAt(op, sh, to);
	const all = [...gone, ...changed];
	const names = gone.map((ax) => text(ax.name)).filter(Boolean);
	const lost: Text[] = [];
	if (extra) lost.push(["多出來的 {0} 條座標軸（各系列改用同一條）", extra]);
	if (names.length) lost.push(["座標軸的名稱：{0}", names.join(" / ")]);
	if (all.some(hasRange)) lost.push("座標軸的最小值、最大值");
	if (all.some((ax) => ax.type === "log")) lost.push("座標軸的對數刻度");
	if (all.some((ax) => isSet(ax.interval))) lost.push("座標軸的刻度間隔");
	if (gone.some((ax) => ax.inverse === true)) lost.push("座標軸的反轉");
	return lost;
}

/** Whether the numbers have to be put in another form: not within bars, lines and areas, nor within pies. */
const isRebuilt = (sh: ChartShape, to: ChartKind): boolean =>
	sh.kind === "cat" ? isRound(to) || isPoints(to) || to === "radar" : sh.kind === "pie" ? !isRound(to) : sh.kind === "xy";

function dataLosses(op: Rec, sh: Exclude<ChartShape, { kind: "none" }>, to: ChartKind): Text[] {
	if (!isRebuilt(sh, to)) return [];
	const ss = isRound(to) ? sh.ss.slice(0, 1) : sh.ss;
	const lost: Text[] = [];
	if (isSet(op.dataset) && ss.some((s) => !Array.isArray(s.data))) lost.push("放在 dataset 裡的資料點（帶不過去，要重新輸入）");
	const beyond = sh.kind === "pie" ? null : beyondColumns(ss, sh.kind === "xy");
	if (beyond) lost.push(["每個點第 {0} 欄起的資料，例如「{1}」", beyond.from, beyond.sample.length > SAMPLE_CHARS ? `${beyond.sample.slice(0, SAMPLE_CHARS)}…` : beyond.sample]);
	const labels = sh.kind === "cat" ? labelsOf(op[sh.catKey]) : [];
	const left = sh.kind === "cat" ? ss.reduce((n, s) => n + placed(s, labels, sh.catKey).left, 0) : 0;
	if (left) lost.push(["{0} 個點（同一個類別有不只一個點，或類別不在軸上）", left]);
	if (sh.kind === "xy" && !isPoints(to)) {
		const { xs, names } = lostInCategories(ss);
		if (xs) lost.push(["{0} 個點的 X 數值（改成只顯示點的名稱）", xs]);
		if (names) lost.push(["{0} 個點的名稱（同一個 X 只能留一個名稱）", names]);
	}
	return lost;
}

/** The series a pie has no room for: the name of the one that stays, and how many go. */
function seriesLoss(sh: Exclude<ChartShape, { kind: "none" }>, to: ChartKind): [name: Text, count: number] | null {
	const all = sh.kind === "radar" ? arr(sh.ss[0]?.data) : sh.ss;
	if (!isRound(to) || sh.kind === "pie" || all.length < 2) return null;
	const first = isRec(all[0]) ? all[0].name : undefined;
	return [first ? text(first) : ["數列 {0}", 1], all.length - 1];
}

/** As an argument of another text only a list is translated; a string is shown as it is. */
const translated = (t: Text): Text => (typeof t === "string" ? [t] : t);

/** The question before the chart becomes a `to`, or null when nothing gets lost. */
export function askBeforeKind(op: Rec, to: string): Text | null {
	const sh = chartShape(op);
	const kind = CHART_KINDS.find(([k]) => k === to);
	if (!kind || sh.kind === "none" || chartKind(op, sh) === kind[0]) return null;
	const series = seriesLoss(sh, kind[0]);
	const lost = [...dataLosses(op, sh, kind[0]), ...axisLosses(op, sh, kind[0])];
	if (series && !lost.length) return ["圓餅圖只能畫一個系列。轉換後只保留第一個系列「{0}」，其餘 {1} 個會被移除。要繼續嗎？", ...series];
	if (series) lost.unshift(["其餘 {1} 個系列（圓餅圖只能畫一個，保留第一個系列「{0}」）", ...series]);
	if (!lost.length) return null;
	const list = lost.reduce<Text>((all, item) => ["{0}\n・{1}", all, translated(item)], ["換成{0}後，這些會不見：", translated(kind[1])]);
	return ["{0}\n要繼續嗎？", list];
}

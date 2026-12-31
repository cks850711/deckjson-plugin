/* The first four sections of the chart window's visual page (C02): kind, title, axes and grid lines.
 * Every write touches its own cell of the option and nothing else. */
import { CHART_KINDS, chartShape, cvSet, setChartKind, type ChartKind, type ChartShape } from "./chart-edit";
import { checkF, colorF, get, hexOf, hint, numberF, section, selectF, textF, type ChartFormCtx, type Item, type Section, type Text } from "./chart-form-base";
import { seriesList } from "./chart";
import { arr, isRec, text, type Rec } from "./util";

/** The pieces every section is built from: the option, its shape and kind, and the language's names. */
export interface Part {
	op: Rec;
	sh: ChartShape;
	kind: ChartKind | null;
	ctx: ChartFormCtx;
}

/** The series that are objects: what a write to every series goes through. */
export const seriesOf = (op: Rec): Rec[] => seriesList(op.series).filter(isRec);

/** The series that are objects with their place in the list (a path like `series.1.label` needs the place). */
export const indexed = (op: Rec): [Rec, number][] => seriesList(op.series).flatMap((x, i): [Rec, number][] => (isRec(x) ? [[x, i]] : []));

export const AUTO: Text = "自動";

/** The two axes of a category chart: [category, value] keys. */
export const axes = (sh: ChartShape): [string, string] => (sh.kind === "cat" ? [sh.catKey, sh.valKey] : ["xAxis", "yAxis"]);

function askBeforePie(o: Rec, v: string): Text | null {
	const now = chartShape(o);
	if ((v !== "pie" && v !== "doughnut") || (now.kind !== "cat" && now.kind !== "xy" && now.kind !== "radar")) return null;
	const all = now.kind === "radar" ? arr(now.ss[0]?.data) : now.ss;
	if (all.length < 2) return null;
	const first = isRec(all[0]) ? all[0].name : undefined;
	return ["圓餅圖只能畫一個系列。轉換後只保留第一個系列「{0}」，其餘 {1} 個會被移除。要繼續嗎？", first ? text(first) : ["數列 {0}", 1], all.length - 1];
}

export function kindSection({ op, sh, kind, ctx }: Part): Section {
	const row: Item[] = [];
	if (kind) {
		row.push(selectF(kind, CHART_KINDS, (o, v) => setChartKind(o, v as ChartKind, ctx.item, ctx.bubble), { ask: askBeforePie }));
		if (sh.kind === "pie") row.push(hint("（圓餅與長條類互換會重排 data 的形狀，標籤與數值逐項保留）"));
	} else {
		const types = seriesOf(op).map((s) => s.type).filter(Boolean).join(" / ");
		row.push(selectF("", [["", "—"]], () => undefined, { disabled: true }), hint(["目前是 {0}，面板不涵蓋此圖種", types || ["（未知）"]]));
	}
	if (sh.kind === "cat" && (kind === "line" || kind === "area")) {
		row.push(
			checkF("平滑曲線", sh.ss.some((x) => x.smooth), (o, v) => {
				for (const x of seriesOf(o)) {
					if (v) x.smooth = true;
					else Reflect.deleteProperty(x, "smooth");
				}
			}),
		);
	}
	return section("圖種", [row]);
}

const ALIGNS: readonly (readonly [string, Text])[] = [["left", "靠左"], ["center", "置中"], ["right", "靠右"]];

function axisTitle(op: Rec, key: string, label: Text): Item[] {
	const items: Item[] = [
		textF(label, text(get(op, `${key}.name`)), (o, v) => {
			if (v) cvSet(o, `${key}.name`, v);
			else if (isRec(o[key])) Reflect.deleteProperty(o[key], "name");
		}, 100),
	];
	if (get(op, `${key}.name`)) {
		items.push(
			numberF("", get(op, `${key}.nameTextStyle.fontSize`), (o, v) => cvSet(o, `${key}.nameTextStyle.fontSize`, v), { min: 6, max: 48, placeholder: "12", width: 56, unit: "px" }),
			colorF("軸標題顏色", hexOf(get(op, `${key}.nameTextStyle.color`), "666666"), (o, h) => cvSet(o, `${key}.nameTextStyle.color`, `#${h}`)),
		);
	}
	return items;
}

export function titleSection({ op, sh }: Part): Section {
	const ti = isRec(op.title) ? op.title : null;
	const has = !!(ti && ti.text);
	const rows: Item[][] = [
		[
			textF("圖表標題", ti && typeof ti.text === "string" ? ti.text : "", (o, v) => {
				if (v) {
					cvSet(o, "title.text", v);
					if (!get(o, "title.left")) cvSet(o, "title.left", "center");
				} else if (isRec(o.title)) Reflect.deleteProperty(o.title, "text");
			}, 180),
			selectF(text(ti && ti.left) || "center", ALIGNS, (o, v) => cvSet(o, "title.left", v), { disabled: !has }),
			numberF("字級", get(op, "title.textStyle.fontSize"), (o, v) => cvSet(o, "title.textStyle.fontSize", v), { min: 8, max: 72, placeholder: "18", unit: "px" }),
			...(has ? [colorF("標題顏色", hexOf(get(op, "title.textStyle.color"), "333333"), (o, h) => cvSet(o, "title.textStyle.color", `#${h}`))] : []),
		],
	];
	if (sh.kind === "cat") rows.push([...axisTitle(op, sh.catKey, "類別軸標題"), ...axisTitle(op, sh.valKey, "數值軸標題")]);
	if (sh.kind === "xy") rows.push([...axisTitle(op, "xAxis", "X 軸標題"), ...axisTitle(op, "yAxis", "Y 軸標題")]);
	return section("標題", rows);
}

const both = (cat: string, val: string, path: string, v: unknown, o: Rec): void => {
	for (const k of [cat, val]) cvSet(o, `${k}.${path}`, v);
};

/** Whether the axis part `sub` of a key is shown (only `show: false` hides it). */
const shown = (op: Rec, key: string, sub: string): boolean => get(op, `${key}.${sub}.show`) !== false;

export function axisLineRow({ op }: Part, cat: string, val: string): Item[] {
	return [
		checkF("軸線", shown(op, cat, "axisLine") && shown(op, val, "axisLine"), (o, v) => both(cat, val, "axisLine.show", v ? undefined : false, o)),
		colorF("軸線顏色", hexOf(get(op, `${cat}.axisLine.lineStyle.color`), "888888"), (o, h) => both(cat, val, "axisLine.lineStyle.color", `#${h}`, o)),
		numberF("粗細", get(op, `${cat}.axisLine.lineStyle.width`), (o, v) => both(cat, val, "axisLine.lineStyle.width", v, o), { min: 0.5, max: 8, step: 0.5, placeholder: "1", unit: "px" }),
		checkF("刻度", shown(op, cat, "axisTick") && shown(op, val, "axisTick"), (o, v) => both(cat, val, "axisTick.show", v ? undefined : false, o)),
	];
}

/** `names` are those of the two ticks and of the angle. */
export function axisLabelItems({ op }: Part, cat: string, val: string, names: readonly [Text, Text, Text]): Item[] {
	return [
		checkF(names[0], shown(op, cat, "axisLabel"), (o, v) => cvSet(o, `${cat}.axisLabel.show`, v ? undefined : false)),
		checkF(names[1], shown(op, val, "axisLabel"), (o, v) => cvSet(o, `${val}.axisLabel.show`, v ? undefined : false)),
		numberF("字級", get(op, `${cat}.axisLabel.fontSize`), (o, v) => both(cat, val, "axisLabel.fontSize", v, o), { min: 6, max: 36, placeholder: "12", unit: "px" }),
		colorF("軸標籤顏色", hexOf(get(op, `${cat}.axisLabel.color`), "666666"), (o, h) => both(cat, val, "axisLabel.color", `#${h}`, o)),
		numberF(names[2], get(op, `${cat}.axisLabel.rotate`), (o, v) => cvSet(o, `${cat}.axisLabel.rotate`, v), { min: -90, max: 90, placeholder: "0", unit: "°" }),
	];
}

export const PNG_ONLY: Text = "原生圖表無此設定。要使用請先取消側欄的「匯出為原生圖表」";

export function axisSection(p: Part): Section | null {
	if (p.sh.kind !== "cat") return null;
	const [cat, val] = axes(p.sh);
	const num = (name: Text, key: string): Item => numberF(name, get(p.op, `${val}.${key}`), (o, v) => cvSet(o, `${val}.${key}`, v), { placeholder: AUTO, width: 72 });
	return section("座標軸", [
		axisLineRow(p, cat, val),
		axisLabelItems(p, cat, val, ["類別軸標籤", "數值軸標籤", "類別傾斜"]),
		[num("數值軸最小", "min"), num("最大", "max"), num("刻度間隔", "interval"), checkF("數值軸反轉", !!get(p.op, `${val}.inverse`), (o, v) => cvSet(o, `${val}.inverse`, v || undefined))],
	]);
}

export const LINE_TYPES: readonly (readonly [string, Text])[] = [["solid", "實線"], ["dashed", "虛線"], ["dotted", "點線"]];

export function gridSection({ op, sh }: Part): Section | null {
	if (sh.kind !== "cat") return null;
	/* The line of a grid belongs to the axis that is divided: the value axis draws the horizontal ones. */
	const hAx = sh.catKey === "xAxis" ? sh.valKey : sh.catKey;
	const vAx = sh.catKey === "xAxis" ? sh.catKey : sh.valKey;
	const ls = (k: string): unknown => get(op, `${hAx}.splitLine.lineStyle.${k}`);
	// Only a value axis has minor lines, so this one is not the horizontal axis when the bars lie down
	const minor = !!get(op, `${sh.valKey}.minorSplitLine.show`);
	return section("格線", [
		[
			checkF("橫向格線", get(op, `${hAx}.splitLine.show`) !== false, (o, v) => cvSet(o, `${hAx}.splitLine.show`, v ? undefined : false), { tip: "數值軸的分隔線" }),
			checkF("縱向格線", get(op, `${vAx}.splitLine.show`) === true, (o, v) => cvSet(o, `${vAx}.splitLine.show`, v ? true : undefined), { tip: "類別軸的分隔線（ECharts 預設關閉）" }),
			colorF("格線顏色", hexOf(ls("color"), "E0E0E0"), (o, h) => cvSet(o, `${hAx}.splitLine.lineStyle.color`, `#${h}`), { labelled: true }),
			numberF("線寬", ls("width"), (o, v) => cvSet(o, `${hAx}.splitLine.lineStyle.width`, v), { min: 0.5, max: 6, step: 0.5, placeholder: "1", unit: "px" }),
			selectF(text(ls("type")) || "solid", LINE_TYPES, (o, v) => cvSet(o, `${hAx}.splitLine.lineStyle.type`, v === "solid" ? undefined : v)),
		],
		[
			checkF("副格線", minor, (o, v) => cvSet(o, `${sh.valKey}.minorSplitLine.show`, v || undefined)),
			...(get(op, `${sh.valKey}.minorTick`) ? [] : [hint("（需同時開啟數值軸的次刻度才看得到）")]),
		],
	]);
}

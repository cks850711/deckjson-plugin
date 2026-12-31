/* The other sections of the chart window's visual page (C02): legend, data labels, series (or the
 * colours of the slices of a pie), layout, and the notes at the foot. */
import { cvNum, cvSet } from "./chart-edit";
import { allowLabels, radarParts } from "./chart-radar";
import { checkF, colorF, get, hexOf, hint, numberF, rowName, section, selectF, type Item, type Note, type Section, type Text } from "./chart-form-base";
import { AUTO, PNG_ONLY, indexed, seriesOf, type Part } from "./chart-form-top";
import { CHART_PAL } from "../export/chart-palette";
import { arr, isRec, text, type Rec } from "./util";

const SIDES = ["top", "bottom", "left", "right"] as const;
const SIDE_NAMES: readonly (readonly [string, Text])[] = [["top", "上"], ["bottom", "下"], ["left", "左"], ["right", "右"]];

/** The legend object of the option, made when there is none. */
function legendOf(o: Rec): Rec {
	if (isRec(o.legend)) return o.legend;
	const lg: Rec = {};
	o.legend = lg;
	return lg;
}

export function legendSection({ op }: Part): Section {
	const on = !!(isRec(op.legend) && op.legend.show !== false);
	const row: Item[] = [
		checkF("顯示", on, (o, v) => {
			if (v) {
				const lg = legendOf(o);
				Reflect.deleteProperty(lg, "show");
				if (!SIDES.some((k) => lg[k] !== undefined && lg[k] !== null)) lg.bottom = 5;
			} else cvSet(o, "legend.show", false);
		}),
		selectF(
			SIDES.find((k) => get(op, `legend.${k}`) !== undefined && get(op, `legend.${k}`) !== null) ?? "bottom",
			SIDE_NAMES,
			(o, v) => {
				const lg = legendOf(o);
				for (const k of SIDES) Reflect.deleteProperty(lg, k);
				lg[v] = 5;
			},
			{ disabled: !on },
		),
	];
	if (on) {
		row.push(
			numberF("字級", get(op, "legend.textStyle.fontSize"), (o, v) => cvSet(o, "legend.textStyle.fontSize", v), { min: 6, max: 36, placeholder: "12", unit: "px" }),
			colorF("圖例文字顏色", hexOf(get(op, "legend.textStyle.color"), "333333"), (o, h) => cvSet(o, "legend.textStyle.color", `#${h}`)),
		);
	}
	return section("圖例", [row]);
}

const PIE_POS: readonly (readonly [string, Text])[] = [["outside", "外側"], ["inside", "內側"], ["center", "中央"]];
const XY_POS: readonly (readonly [string, Text])[] = [["top", "上方"], ["bottom", "下方"], ["left", "左側"], ["right", "右側"], ["inside", "內部"]];
const CAT_POS: readonly (readonly [string, Text])[] = [["top", "上方"], ["inside", "內部"], ["insideTop", "內部上"], ["insideBottom", "內部下"]];

/** The shapes of a radar chart that have labels of their own. */
const ownLabels = (op: Rec): Rec[] => seriesOf(op).filter((s) => s.type === "radar").flatMap((s) => arr(s.data)).filter(isRec).filter((x) => isRec(x.label));

export function labelSection({ op, sh }: Part): Section {
	const ss = seriesOf(op);
	const labelled = [...ss, ...ownLabels(op)];
	const [places, usual] = sh.kind === "pie" ? [PIE_POS, "outside"] : sh.kind === "xy" || sh.kind === "radar" ? [XY_POS, ss[0]?.type === "scatter" ? "inside" : "top"] : [CAT_POS, "top"];
	const locked = labelled.some((x) => isRec(x.label) && x.label.formatter !== undefined && x.label.formatter !== null);
	const on = labelled.some((x) => isRec(x.label) && !!x.label.show);
	const each = (o: Rec, path: string, v: unknown): void => {
		indexed(o).forEach(([, i]) => cvSet(o, `series.${String(i)}.${path}`, v));
		ownLabels(o).forEach((x) => cvSet(x, path, v));
	};
	const row: Item[] = [
		checkF("顯示", on, (o, v) => {
			indexed(o).forEach(([x, i]) => {
				/* A number inside a point is hardly to be read, and that is where a scatter series puts it by itself. */
				if (v && sh.kind === "xy" && !get(x, "label.position")) cvSet(o, `series.${String(i)}.label.position`, "top");
				if (v) cvSet(o, `series.${String(i)}.label.show`, true);
				else if (isRec(x.label)) Reflect.deleteProperty(x.label, "show");
			});
			ownLabels(o).forEach((x) => cvSet(x, "label.show", v || undefined));
			const radar = v ? radarParts(o, seriesOf(o)) : null;
			if (radar) allowLabels(radar);
		}, locked ? { lock: "有自訂 formatter 樣板，請用 option JSON 分頁編輯" } : {}),
	];
	if (on && !locked) {
		const l0 = get(op, "series.0.label") ?? ownLabels(op)[0]?.label;
		row.push(
			selectF(text(get(l0, "position")) || usual, places, (o, v) => each(o, "label.position", v)),
			numberF("字級", get(l0, "fontSize"), (o, v) => each(o, "label.fontSize", v), { min: 6, max: 36, placeholder: "12", unit: "px" }),
			colorF("標籤顏色", hexOf(get(l0, "color"), "333333"), (o, h) => each(o, "label.color", `#${h}`)),
		);
	}
	const notes: Note[] = locked ? [{ cls: "lock", parts: ["🔒 資料標籤設了自訂 ", { code: "formatter" }, " 樣板。面板只能表達開／關，存下去會把樣板洗掉，因此鎖住——請切「option JSON」分頁編輯。"] }] : [];
	return section("資料標籤", [row], notes);
}

function pieSeries({ op }: Part): Item[][] {
	const s0 = seriesOf(op)[0] ?? {};
	const slices = (Array.isArray(s0.data) ? s0.data : []).flatMap((v, i): Item[] => [
		rowName(isRec(v) && v.name ? { raw: text(v.name) } : ["項目 {0}", i + 1]),
		colorF("", hexOf(get(v, "itemStyle.color"), CHART_PAL[i % CHART_PAL.length] ?? "5470C6"), (o, h) => {
			const data = (seriesOf(o)[0] ?? {}).data;
			if (!Array.isArray(data)) return;
			const d: unknown = (data as unknown[])[i];
			/* Only an itemStyle is added: the slice keeps its value and name. */
			const slice: Rec = isRec(d) ? d : { value: cvNum(d) };
			slice.itemStyle = { ...(isRec(slice.itemStyle) ? slice.itemStyle : {}), color: `#${h}` };
			data[i] = slice;
		}),
	]);
	const radius = Array.isArray(s0.radius) ? parseFloat(String(s0.radius[0])) : 0;
	const border = Number(get(s0, "itemStyle.borderWidth")) || 0;
	return [
		slices,
		[
			numberF("內圈大小", radius, (o, v) => {
				const inner = Math.max(0, Math.min(90, v || 0));
				const s = seriesOf(o)[0];
				if (!s) return;
				if (inner > 0) s.radius = [`${String(inner)}%`, "70%"];
				else Reflect.deleteProperty(s, "radius");
			}, { min: 0, max: 90, unit: "%", tip: "0＝實心圓餅" }),
			numberF("起始角度", s0.startAngle, (o, v) => cvSet(o, "series.0.startAngle", v), { min: 0, max: 360, placeholder: "90", unit: "°" }),
			numberF("扇形邊框", border, (o, v) => cvSet(o, "series.0.itemStyle.borderWidth", v || undefined), { min: 0, max: 10, unit: "px" }),
			...(border > 0 ? [colorF("邊框顏色", hexOf(get(s0, "itemStyle.borderColor"), "FFFFFF"), (o, h) => cvSet(o, "series.0.itemStyle.borderColor", `#${h}`))] : []),
		],
	];
}

function barItems(x: Rec, i: number, nat: boolean): Item[] {
	const border = Number(get(x, "itemStyle.borderWidth")) || 0;
	const at = (k: string): string => `series.${String(i)}.${k}`;
	return [
		numberF("邊框", border, (o, v) => cvSet(o, at("itemStyle.borderWidth"), v || undefined), { min: 0, max: 10, unit: "px" }),
		...(border > 0 ? [colorF("邊框顏色", hexOf(get(x, "itemStyle.borderColor"), "FFFFFF"), (o, h) => cvSet(o, at("itemStyle.borderColor"), `#${h}`))] : []),
		/* A bar has no corner radius in PowerPoint: only the picture shows it. */
		numberF("圓角", Number(get(x, "itemStyle.borderRadius")) || 0, (o, v) => cvSet(o, at("itemStyle.borderRadius"), v || undefined), { min: 0, max: 40, unit: "px", png: true, ...(nat ? { lock: PNG_ONLY } : {}) }),
		numberF("柱寬", x.barWidth === undefined || x.barWidth === null ? null : parseFloat(text(x.barWidth)), (o, v) => cvSet(o, at("barWidth"), v === undefined ? undefined : `${String(v)}%`), { min: 5, max: 100, unit: "%", placeholder: AUTO }),
	];
}

function lineItems(x: Rec, i: number): Item[] {
	const at = (k: string): string => `series.${String(i)}.${k}`;
	const width = get(x, "lineStyle.width");
	return [
		numberF("線寬", width !== undefined && width !== null ? width : 2, (o, v) => cvSet(o, at("lineStyle.width"), v), { min: 0.5, max: 12, step: 0.5, unit: "px" }),
		checkF("端點", x.symbol !== "none", (o, v) => cvSet(o, at("symbol"), v ? undefined : "none")),
		...(x.symbol !== "none" ? [numberF("端點大小", x.symbolSize, (o, v) => cvSet(o, at("symbolSize"), v), { min: 2, max: 30, placeholder: "4", unit: "px" })] : []),
	];
}

function catSeries({ op, kind, ctx }: Part): Item[][] {
	const bars = kind === "bar" || kind === "barH";
	const rows = indexed(op).map(([x, i]): Item[] => {
		const at = (k: string): string => `series.${String(i)}.${k}`;
		const own = get(x, "itemStyle.color");
		/* A line's colour and its points' colour are two keys in ECharts; both are written, and the line colour is what shows when only it is set. */
		const shownColor = own || (!bars && get(x, "lineStyle.color"));
		return [
			rowName(x.name ? { raw: text(x.name) } : ["數列 {0}", i + 1]),
			colorF(bars ? "系列顏色" : "線與資料點的顏色", hexOf(shownColor, CHART_PAL[i % CHART_PAL.length] ?? "5470C6"), (o, h) => {
				cvSet(o, at("itemStyle.color"), `#${h}`);
				if (!bars) cvSet(o, at("lineStyle.color"), `#${h}`);
			}),
			...(bars ? barItems(x, i, ctx.nat) : lineItems(x, i)),
		];
	});
	if (seriesOf(op).length > 1) {
		rows.push([
			checkF("堆疊", seriesOf(op).some((x) => x.stack), (o, v) => {
				for (const x of seriesOf(o)) {
					if (v) x.stack = ctx.stack;
					else Reflect.deleteProperty(x, "stack");
				}
			}),
		]);
	}
	return rows;
}

export function seriesSection(p: Part): Section {
	if (p.sh.kind === "pie") return section("各項顏色", pieSeries(p));
	if (p.sh.kind !== "none") return section("系列外觀", catSeries(p));
	return section("系列外觀", [], [{ cls: "lock", parts: [["🔒 {0}。標題、圖例等其餘設定仍可調整。", typeof p.sh.reason === "string" ? [p.sh.reason] : p.sh.reason]] }]);
}

const BR = { mark: "br" } as const;
const PNG = { mark: "png" } as const;

const NOTE_ON: Note = {
	cls: "note",
	parts: ["改動", { b: "即時反映在畫布上" }, "，可用 Cmd/Ctrl+Z 復原。面板擋到圖表時拖標題列移開。", BR, { b: "資料（類別名、數值、系列名）不在這裡改" }, "——請切「資料」分頁，可以直接打字或貼上 Excel 的範圍。", BR, "面板只寫它自己那幾格，手寫的 ", { code: "markLine" }, "、", { code: "tooltip" }, "、", { code: "visualMap" }, " 等設定不會被動到。"],
};

export function layoutSection({ op, sh, ctx }: Part): Section {
	const rows: Item[][] = [];
	if (sh.kind === "cat" || sh.kind === "xy") {
		rows.push([
			hint("繪圖區留白"),
			...([["left", "左"], ["right", "右"], ["top", "上"], ["bottom", "下"]] as const).map(([k, name]) => numberF(name, typeof get(op, `grid.${k}`) === "number" ? get(op, `grid.${k}`) : null, (o, v) => cvSet(o, `grid.${k}`, v), { min: 0, max: 300, placeholder: AUTO, unit: "px", width: 60 })),
		]);
	}
	const bg = typeof op.backgroundColor === "string";
	rows.push([
		checkF("圖表底色", bg, (o, v) => {
			if (v) o.backgroundColor = "#FFFFFF";
			else Reflect.deleteProperty(o, "backgroundColor");
		}),
		...(bg ? [colorF("圖表底色", hexOf(op.backgroundColor, "FFFFFF"), (o, h) => void (o.backgroundColor = `#${h}`))] : [hint("（透明，沿用投影片背景）")]),
	]);
	const png: Note["parts"] = ctx.nat ? [BR, { b: "已勾「匯出為原生圖表」" }, "：標", PNG, "的設定原生無對應，已停用。"] : [BR, "標", PNG, "的設定沒有原生圖表對應，勾了原生匯出就不會呈現。"];
	const notes: Note[] = [{ cls: NOTE_ON.cls, parts: [...NOTE_ON.parts, ...png] }];
	if (ctx.nat) notes.push({ cls: "note", parts: [{ b: "原生圖表" }, "：畫布上是 ECharts 的樣子，PPT 內的實際排版由 PowerPoint 決定，兩者不會完全一致。"] });
	return section("版面", rows, notes);
}

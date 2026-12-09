/* Names of the gallery's shapes and categories in the interface language. Shapes are named by
 * preset key in a table per language (PowerPoint names its shapes differently in each language);
 * the line kinds and category headings are ordinary translator strings. */
import type { Translate } from "./i18n";
import { SHAPES_EN } from "./i18n/shapes-en";
import { SHAPES_ZH } from "./i18n/shapes-zh";

const LINE_NAMES: Readonly<Record<string, string>> = {
	line: "直線",
	arrow: "箭頭",
	doubleArrow: "雙頭箭頭",
	elbow: "肘形連接線",
	elbowArrow: "肘形箭頭",
	elbowDoubleArrow: "肘形雙箭頭",
};

const CATEGORY_NAMES: Readonly<Record<string, string>> = {
	rc: "矩形", bs: "基本圖案", ar: "箭號圖案", eq: "方程式圖形", fl: "流程圖", st: "星星及綵帶", cl: "圖說文字", ab: "動作按鈕",
};

const has = (table: object, key: string): boolean => Object.prototype.hasOwnProperty.call(table, key);

export function categoryName(t: Translate, code: string): string {
	return t(has(CATEGORY_NAMES, code) ? (CATEGORY_NAMES[code] ?? code) : code);
}

/** Name of a gallery shape: a line kind, or a preset. Falls back to the key itself. */
export function shapeName(t: Translate, lang: "zh" | "en", key: string): string {
	if (has(LINE_NAMES, key)) return t(LINE_NAMES[key] ?? key);
	if (key === "custGeom") return t("自訂幾何");
	const table = lang === "zh" ? SHAPES_ZH : SHAPES_EN;
	return has(table, key) ? (table[key] ?? key) : key;
}

/* The effects tab (K16): the link of the whole object, with a tooltip, and its native shadow. Only
 * the kinds of element that have them show them (core layoutKind): a text box has no object link
 * (its text carries links instead), a line and a table have no shadow. The rows that depend on a
 * link or a shadow being there are part of the build; props.ts builds the panel again when one is
 * switched on or off. */
import { SHADOW_DEF } from "../core/model/constants";
import { layoutKind, linkText, newShadow, parseLink, shadowValue, type ShadowKey } from "../core/model/layout-props";
import { NUM_FIELDS, type NumSpec } from "../core/model/text-props";
import { isSafeUrl } from "../core/model/link-safety";
import { linkFlag } from "../core/model/link-scan";
import type { ElementLink, Shadow } from "../core/model/types";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { mutate } from "./props-layout";
import type { PropsState } from "./props-state";
import { colorRow, fieldRow, panelTarget, sub } from "./props-tabs";
import { checkField, numberField, row, textField, type Builder } from "./props-widgets";
import type { Editable } from "./text-edit";
import { showEntered } from "./typed-field";

type Linked = { link?: ElementLink; shadow?: Shadow };
const linkOf = (el: Editable): ElementLink | undefined => (el as Linked).link;
const shadowOf = (el: Editable): Shadow | undefined => (el as Linked).shadow;

const SHADOW_ROWS: readonly (readonly [ShadowKey, string, string, string, NumSpec])[] = [
	["blur", "shadow-blur", "模糊", "pt", NUM_FIELDS.shadowBlur],
	["offset", "shadow-offset", "位移", "pt", NUM_FIELDS.shadowOffset],
	["angle", "shadow-angle", "方向", "°", NUM_FIELDS.shadowAngle],
	["opacity", "shadow-opacity", "濃度", "%", NUM_FIELDS.shadowOpacity],
];

function shadowShown(el: Editable, key: ShadowKey): number {
	const s = shadowOf(el);
	if (key === "opacity") return Math.round((s?.opacity ?? SHADOW_DEF.opacity) * 100);
	return s?.[key] ?? SHADOW_DEF[key];
}

/** The sentence under the link field for a link that deserves a look (S09); "" for any other. */
function flagText(b: Builder, el: Editable): string {
	const flag = linkFlag(linkOf(el));
	if (flag === "network") return b.ed.t("指向別台電腦上的檔案：Windows 開啟時可能自動送出登入資訊，換一台電腦也多半打不開。連結照原樣保留與匯出。");
	return flag === "unusual" ? b.ed.t("使用特殊協定：點下去會交給系統裡對應的程式處理，只在裝了該程式的電腦上有用。連結照原樣保留與匯出。") : "";
}

function linkRows(b: Builder, el: Editable): HTMLElement[] {
	const why = flagText(b, el);
	const mark = why ? [h(b.ed.doc, "span", { cls: "dje-link-mark", role: "link-mark", text: "⚠", attrs: { title: why } })] : [];
	const out = [
		sub(b, "超連結（整個物件）"),
		row(b, "連結", textField(b, "object-link", "填網址；或填「#頁碼」跳到本簡報該頁。整個物件變成可點擊。", "https://… 或 #3", (_s, e) => linkText(linkOf(e))), ...mark),
	];
	if (why) out.push(h(b.ed.doc, "div", { cls: "dje-prop-unit dje-link-flag", role: "link-flag", text: why }));
	if (linkOf(el)) out.push(row(b, "提示", textField(b, "object-link-tip", "PowerPoint 中滑鼠停在物件上顯示的提示文字（OOXML hlinkClick 的 tooltip）", "滑過時顯示（選填）", (_s, e) => linkOf(e)?.tooltip ?? "")));
	return out;
}

function shadowRows(b: Builder, st: PropsState, el: Editable): HTMLElement[] {
	const out = [sub(b, "陰影"), row(b, null, checkField(b, "shadow-toggle", "原生投影", (_s, e) => !!shadowOf(e)))];
	if (!shadowOf(el)) return out;
	out.push(...colorRow(b, st, "shadow-color", "陰影色", "陰影色", (_s) => shadowOf(el)?.color ?? SHADOW_DEF.color));
	for (const [key, role, label, unitText, spec] of SHADOW_ROWS) {
		out.push(fieldRow(b, label, numberField(b, role, label, spec, (_s, e) => shadowShown(e, key)), unitText));
	}
	return out;
}

export function effectRows(b: Builder, st: PropsState, el: Editable): HTMLElement[] {
	const k = layoutKind(el);
	return [...(k.link ? linkRows(b, el) : []), ...(k.shadow ? shadowRows(b, st, el) : [])];
}

/** Writes one field of the shadow (the element has one: its fields exist only then). */
export function setShadow(ed: EditorInstance, patch: Partial<Shadow>): void {
	mutate(ed, (el) => void Object.assign(el, { shadow: { ...shadowOf(el), ...patch } }));
}

type Change = (ed: EditorInstance, node: HTMLInputElement | HTMLSelectElement) => void;

/* The field keeps the focus after Enter, so it is given the value the shadow really has (held to its
   range) once the page is drawn again. */
const shadowField = (key: ShadowKey): Change => (ed, node) => {
	setShadow(ed, { [key]: shadowValue(key, node.value) });
	showEntered(ed, node, ed.render(), () => {
		const el = panelTarget(ed);
		return el ? String(shadowShown(el, key)) : undefined;
	});
};

export const EFFECT_CHANGES: ReadonlyMap<string, Change> = new Map<string, Change>([
	["object-link", (ed, node) => {
		const link = parseLink(node.value);
		if (link?.url !== undefined && !isSafeUrl(link.url)) {
			// Refused as a whole: the link and the field stay as they were (S06).
			ed.services.notify?.(ed.t("這個連結位址不能用：javascript:、vbscript:、data: 開頭的位址會被拒絕。已維持原樣。"));
			const target = panelTarget(ed);
			node.value = target ? linkText(linkOf(target)) : "";
			return;
		}
		mutate(ed, (el) => {
			const next = parseLink(node.value, linkOf(el)?.tooltip);
			if (next) Object.assign(el, { link: next });
			else Reflect.deleteProperty(el, "link");
		});
	}],
	["object-link-tip", (ed, node) => mutate(ed, (el) => {
		const link = linkOf(el);
		const tip = node.value.trim();
		if (!link) return;
		if (tip) link.tooltip = tip;
		else delete link.tooltip;
	})],
	["shadow-toggle", (ed, node) => mutate(ed, (el) => {
		if ((node as HTMLInputElement).checked) Object.assign(el, { shadow: newShadow() });
		else Reflect.deleteProperty(el, "shadow");
	})],
	...(["blur", "offset", "angle", "opacity"] as const).map((k): [string, Change] => [`shadow-${k}`, shadowField(k)]),
]);

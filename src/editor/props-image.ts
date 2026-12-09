/* The picture tab of the panel (K34): Fit (clears the crop), Crop (starts and ends crop mode, with a
 * hint while it lasts) and the circular crop box. The buttons follow the picture and the crop mode in
 * place (their state is in `data-on` and `data-state`, which the comparison tests read), so the panel
 * is not built again when the mode starts or ends. */
import { clearCrop } from "../core/model/crop";
import type { ImageElement } from "../core/model/types";
import { cropIsEmpty, cropOf } from "../core/render/media";
import { cropId, endCrop, startCrop } from "./crop";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { mutate } from "./props-layout";
import { altChanged, recodePressed, recodeRows } from "./props-recode";
import { button, checkField, row, type Builder } from "./props-widgets";
import { panelTarget } from "./props-tabs";

const asImage = (el: { type: unknown }): ImageElement => el as ImageElement;

/** Marks a button as lit the way the comparison tests read it. */
function lit(node: HTMLElement, on: boolean): void {
	if (on) node.dataset.on = "true";
	else delete node.dataset.on;
}

export function imageRows(b: Builder): HTMLElement[] {
	const ed = b.ed;
	const full = button(b, { role: "img-crop-full", title: "清除裁切，整張塞進框並回到原圖比例", text: ed.t("完整"), on: (_s, el) => cropIsEmpty(cropOf(asImage(el))) });
	const crop = button(b, { role: "img-crop", title: "雙擊圖片也可進入。裁切中：拖曳移動構圖、滾輪縮放、Enter 或 Esc 完成", text: ed.t("裁切…"), on: (_s, el) => cropId(ed) === el.id || !cropIsEmpty(cropOf(asImage(el))) });
	const hint = h(ed.doc, "div", { cls: "dje-prop-row dje-prop-hint", role: "crop-hint", text: ed.t("裁切中：框內拖曳移動構圖 · 滾輪縮放 · 拉外框把手改裁切範圍（圖片不動，寬高可各自調）· Enter 完成。可把圖拖出框外裁出留白。改動即時生效，反悔用 Undo。") });
	b.syncs.push((_s, el) => {
		const inCrop = cropId(ed) === el.id;
		lit(full, cropIsEmpty(cropOf(asImage(el))));
		lit(crop, inCrop || !cropIsEmpty(cropOf(asImage(el))));
		crop.dataset.state = inCrop ? "done" : "enter";
		crop.textContent = ed.t(inCrop ? "完成裁切" : "裁切…");
		hint.hidden = !inCrop;
	});
	return [row(b, null, full, crop), hint, row(b, null, checkField(b, "img-round", "圓形裁切", (_s, el) => !!asImage(el).round)), ...recodeRows(b)];
}

/** What the picture tab's buttons do; false for any other role. */
export function imagePressed(ed: EditorInstance, role: string, node?: HTMLElement): boolean {
	if (role === "img-recode" && node) {
		void recodePressed(ed, node.dataset.preset, node);
		return true;
	}
	if (role !== "img-crop" && role !== "img-crop-full") return false;
	const el = panelTarget(ed);
	if (!el || el.type !== "image") return true;
	if (role === "img-crop") {
		if (cropId(ed) === el.id) endCrop(ed);
		else startCrop(ed, el);
		return true;
	}
	endCrop(ed, false);
	mutate(ed, (e) => clearCrop(asImage(e)));
	return true;
}

/** The circular crop box (one undo step, the frame untouched) and the alt text. */
export const IMAGE_CHANGES: ReadonlyMap<string, (ed: EditorInstance, node: HTMLInputElement | HTMLSelectElement) => void> = new Map([
	["media-alt", altChanged],
	["img-round", (ed, node) => mutate(ed, (e) => {
		if ((node as HTMLInputElement).checked) asImage(e).round = true;
		else delete asImage(e).round;
	})],
]);

/* The picture tab's alt text and its three size buttons (K35). A button says before it is pressed
 * what it will make ("540×360") and, once it has been worked out, how many KB that is ("→ 10 KB"):
 * this is the one thing in the editor that cannot be taken back byte for byte, so nothing is left to
 * guess. A size the original is too small for is switched off. The KB figure needs a real encode, so
 * it is worked out a moment after the panel settles (a pause per button, so dragging the frame does not
 * start one encode per frame) and kept by picture, size and bytes. */
import { dataUrlBytes, fmtBytes, presetDisabled, RECODE_PRESETS, recodeTarget, savedPercent, setAlt, type RecodePreset } from "../core/model/recode";
import type { ImageElement } from "../core/model/types";
import { isDataImage } from "../core/render/media";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { mutate } from "./props-layout";
import { recodeImage } from "./recode";
import { row, textField, unit, type Builder } from "./props-widgets";
import { panelTarget } from "./props-tabs";

const ESTIMATE_DELAY_MS = 250;
const asImage = (el: { type: unknown }): ImageElement => el as ImageElement;

interface Done {
	id: string;
	before: number;
	after: number;
}
interface Memory {
	/** KB figures already worked out: key is picture, bytes in the data URL and target size. */
	estimates: Map<string, number>;
	timers: WeakMap<HTMLElement, number>;
	busy: Set<string>;
	last: Done | null;
}
const memories = new WeakMap<EditorInstance, Memory>();
function memoryOf(ed: EditorInstance): Memory {
	let m = memories.get(ed);
	if (!m) memories.set(ed, (m = { estimates: new Map(), timers: new WeakMap(), busy: new Set(), last: null }));
	return m;
}

/** Forgets the saving the panel last reported (a batch has changed pictures behind it). */
export function forgetRecode(ed: EditorInstance): void {
	memoryOf(ed).last = null;
}

const sizeText = (w: number, h: number): string => `${w}×${h}`;
/** The original's size, or question marks when the picture does not say. */
const natText = (el: ImageElement): string => (el.natW && el.natH ? sizeText(el.natW, el.natH) : "?×?");

function showEstimate(ed: EditorInstance, node: HTMLElement, bytes: number | null): void {
	node.querySelector(".dje-estimate")?.remove();
	if (bytes === null) {
		delete node.dataset.estimate;
		return;
	}
	const text = fmtBytes(bytes);
	node.dataset.estimate = text;
	node.appendChild(h(ed.doc, "span", { cls: "dje-estimate", text: `→ ${text}` }));
}

/** Brings a button's KB figure up to date: shown at once if known, else worked out after a pause. */
function estimate(ed: EditorInstance, node: HTMLElement, el: ImageElement, tw: number, th: number): void {
	const m = memoryOf(ed);
	const key = `${el.id}|${el.dataUrl.length}|${tw}x${th}`;
	if (node.dataset.estimateKey === key) return;
	node.dataset.estimateKey = key;
	showEstimate(ed, node, m.estimates.get(key) ?? null);
	const old = m.timers.get(node);
	if (old !== undefined) ed.win.clearTimeout(old);
	if (m.estimates.has(key)) return;
	const url = el.dataUrl;
	m.timers.set(node, ed.win.setTimeout(() => {
		void recodeImage(ed, url, tw, th)
			.then((r) => {
				if (!r || ed.isDestroyed()) return;
				m.estimates.set(key, dataUrlBytes(r.dataUrl));
				if (node.isConnected && node.dataset.estimateKey === key) showEstimate(ed, node, dataUrlBytes(r.dataUrl));
			})
			.catch(() => undefined);
	}, ESTIMATE_DELAY_MS));
}

function presetButton(b: Builder, p: RecodePreset): HTMLElement {
	const { ed } = b;
	const main = h(ed.doc, "b", { text: "" });
	const sub = h(ed.doc, "span", { cls: "dje-rec-sub", text: `${p.mul}× · ${ed.t(p.label)}` });
	const node = h(ed.doc, "button", { cls: "dje-prop-btn dje-recode", role: "img-recode", attrs: { type: "button", "data-preset": p.key } }, [h(ed.doc, "span", {}, [main, h(ed.doc, "span", { text: " " }), sub])]);
	b.syncs.push((_s, target) => {
		const el = asImage(target);
		const [tw, th] = recodeTarget(el, p.mul);
		const foreign = !isDataImage(el.dataUrl);
		const off = foreign || presetDisabled(el.natW, el.natH, tw, th);
		main.textContent = sizeText(tw, th);
		node.dataset.size = sizeText(tw, th);
		node.disabled = off || node.dataset.busy === "true";
		node.title = foreign ? ed.t("這張圖的來源不是簡報內嵌的圖片（網址或路徑），不會去載入，因此不估算也不能壓縮") : off ? ed.t("原圖只有 {0}，已經小於這個檔位——再壓只會失真不會變小", natText(el)) : ed.t("縮成 {0}（顯示尺寸的 {1} 倍，約 {2} PPI）。不可逆，但可以 Undo 還原", sizeText(tw, th), p.mul, p.ppi);
		if (off) {
			delete node.dataset.estimateKey;
			showEstimate(ed, node, null);
		} else estimate(ed, node, el, tw, th);
	});
	return node;
}

/** The line above the buttons: the original, what the frame really uses, what the last press saved. */
function infoRow(b: Builder): HTMLElement {
	const text = unit(b, "");
	b.syncs.push((_s, target) => {
		const el = asImage(target);
		const [uw, uh] = recodeTarget(el, 1);
		const over = el.natW && el.w ? el.natW / uw : 0;
		const last = memoryOf(b.ed).last;
		text.textContent = [
			b.ed.t("原圖 {0}", natText(el)),
			fmtBytes(dataUrlBytes(el.dataUrl)),
			b.ed.t("框內只用到 {0}", sizeText(uw, uh)) + b.ed.t(over > 1.6 ? "，可省空間" : "，已相稱"),
			...(last && last.id === el.id ? [b.ed.t("已省 {0}%", savedPercent(last.before, last.after))] : []),
		].join(" · ");
	});
	return row(b, null, text);
}

/** The alt text field and the size buttons, for the picture tab. */
export function recodeRows(b: Builder): HTMLElement[] {
	const alt = textField(b, "media-alt", "寫入 pptx 的圖片說明（descr），螢幕閱讀器與「替代文字」窗格會讀到", "無障礙說明", (_s, el) => asImage(el).alt ?? "");
	return [row(b, "替代文字", alt), infoRow(b), ...RECODE_PRESETS.map((p) => row(b, null, presetButton(b, p)))];
}

/** The alt text field changed: written trimmed, one undo step. Enter leaves the field, as the
 *  reference does (it builds the panel again): a Ctrl+Z that follows undoes the deck and not the text
 *  of the field. */
export function altChanged(ed: EditorInstance, node: HTMLInputElement | HTMLSelectElement): void {
	mutate(ed, (e) => setAlt(e as unknown as { alt?: string }, node.value));
	node.value = node.value.trim();
	node.blur();
}

/** A size button pressed: draw the picture smaller; one undo step, or a word to the person when that
 *  would not make it smaller. The picture is looked up again when the work is done, because the person
 *  may have moved on meanwhile. */
export async function recodePressed(ed: EditorInstance, preset: string | undefined, node: HTMLElement): Promise<void> {
	const p = RECODE_PRESETS.find((x) => x.key === preset);
	const first = panelTarget(ed);
	if (!p || first?.type !== "image") return;
	const m = memoryOf(ed);
	const id = first.id;
	if (m.busy.has(id)) return;
	const el = asImage(first);
	const [tw, th] = recodeTarget(el, p.mul);
	const url = el.dataUrl;
	if (!isDataImage(url)) return;
	m.busy.add(id);
	node.dataset.busy = "true";
	(node as HTMLButtonElement).disabled = true;
	try {
		const r = await recodeImage(ed, url, tw, th);
		const now = ed.elements().find((e) => e.id === id);
		if (ed.isDestroyed() || now?.type !== "image" || (now as ImageElement).dataUrl !== url) return;
		if (!r) {
			ed.services.notify?.(ed.t("這張圖壓不出效益（原圖 {0}，目標 {1}），因此未變更。", natText(el), sizeText(tw, th)));
			return;
		}
		ed.commitUndo();
		Object.assign(now, { dataUrl: r.dataUrl, natW: r.natW, natH: r.natH });
		m.last = { id, before: dataUrlBytes(url), after: dataUrlBytes(r.dataUrl) };
		await ed.render();
	} catch (err) {
		ed.services.notify?.(ed.t("壓縮失敗：{0}", err instanceof Error ? err.message : String(err)));
	} finally {
		m.busy.delete(id);
		delete node.dataset.busy;
		const cur = ed.elements().find((e) => e.id === id);
		if (node.isConnected && cur?.type === "image") {
			const [w, h] = recodeTarget(asImage(cur), p.mul);
			(node as HTMLButtonElement).disabled = !isDataImage(asImage(cur).dataUrl) || presetDisabled(asImage(cur).natW, asImage(cur).natH, w, h);
		}
	}
}

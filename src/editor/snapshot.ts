/* Snapshots (K40): the toolbar's camera button opens a dialog with the format (PNG or JPG), the
 * resolution (1x to 3x) and two buttons: this page as one picture, all pages as a zip. The picture
 * of a page is drawn off screen from the deck (core/export/snapshot.ts), so the slide on screen, the
 * selection, the zoom and the undo history are never touched. The files go to the shell through
 * `services.saveFile`; the editor starts no browser download. The format and resolution live in the
 * dialog's own controls, so each tab keeps its own and they are still there when it is opened again.
 * The close button, Escape and a press on the dark area close the dialog and take nothing. */
import { snapshotPage } from "../core/export/snapshot";
import { zipFiles, type ZipInput } from "../core/io/zip-files";
import { SNAP_SCALES, snapEntryName, snapFileName, snapFormat, snapScale, snapZipName, type SnapFormat } from "../core/model/snapshot";
import { cloneJson } from "../core/model/util";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { commitTextEdit } from "./text-edit";
import { isElement, isInput } from "./realm";

interface SnapUi {
	modal: HTMLElement;
	radios: HTMLInputElement[];
	scale: HTMLSelectElement;
	current: HTMLButtonElement;
	all: HTMLButtonElement;
	busy: boolean;
}

const uis = new WeakMap<EditorInstance, SnapUi>();

export const snapshotOpen = (ed: EditorInstance): boolean => {
	const ui = uis.get(ed);
	return !!ui && !ui.modal.hidden;
};

export function openSnapshot(ed: EditorInstance): void {
	const ui = uis.get(ed);
	if (ui) ui.modal.hidden = false;
}

/** Closes the dialog if it is open; false when it was not. */
export function closeSnapshot(ed: EditorInstance): boolean {
	const ui = uis.get(ed);
	if (!ui || ui.modal.hidden) return false;
	ui.modal.hidden = true;
	return true;
}

const chosenFormat = (ui: SnapUi): SnapFormat => snapFormat(ui.radios.find((r) => r.checked)?.dataset.format);

function setBusy(ed: EditorInstance, ui: SnapUi, busy: boolean): void {
	ui.busy = busy;
	ui.all.disabled = busy;
	ui.current.disabled = busy;
	ui.all.textContent = busy ? ed.t("匯出中…") : ed.t("全部（zip）");
}

function failed(ed: EditorInstance, e: unknown): void {
	ed.services.notify?.(ed.t("快照輸出失敗：{0}", e instanceof Error ? e.message : String(e)));
}

/** Whether the shell can take the files; when not, the person is told and nothing is drawn. */
function canSave(ed: EditorInstance): boolean {
	if (ed.services.saveFile) return true;
	ed.services.notify?.(ed.t("目前的環境不能存檔，沒有輸出快照"));
	return false;
}

const optionsOf = (ed: EditorInstance, format: SnapFormat, scale: number) => ({ idPrefix: `${ed.idPrefix}-snap`, lang: ed.envLang, defaults: ed.defaults, format, scale });

async function takeCurrent(ed: EditorInstance, ui: SnapUi): Promise<void> {
	const format = chosenFormat(ui);
	const scale = snapScale(ui.scale.value);
	closeSnapshot(ed);
	if (ui.busy || !canSave(ed)) return;
	commitTextEdit(ed, false);
	const index = ed.pageIndex();
	const name = snapFileName(ed.deck.title, index, format);
	setBusy(ed, ui, true);
	try {
		await ed.services.saveFile?.(name, await snapshotPage(ed.deck, index, ed.doc, optionsOf(ed, format, scale)));
	} catch (e) {
		failed(ed, e);
	} finally {
		setBusy(ed, ui, false);
	}
}

async function takeAll(ed: EditorInstance, ui: SnapUi): Promise<void> {
	const format = chosenFormat(ui);
	const scale = snapScale(ui.scale.value);
	closeSnapshot(ed);
	if (ui.busy || !canSave(ed)) return;
	commitTextEdit(ed, false);
	/* The deck is copied: the person may go on editing while the pages are drawn one after the other. */
	const deck = cloneJson(ed.deck);
	setBusy(ed, ui, true);
	try {
		const files: ZipInput[] = [];
		for (let i = 0; i < deck.pages.length; i++) files.push({ name: snapEntryName(deck.title, i, format), data: await snapshotPage(deck, i, ed.doc, optionsOf(ed, format, scale)) });
		await ed.services.saveFile?.(snapZipName(deck.title), await zipFiles(ed.win, files));
	} catch (e) {
		failed(ed, e);
	} finally {
		setBusy(ed, ui, false);
	}
}

export function attachSnapshot(ed: EditorInstance): void {
	const doc = ed.doc;
	const radio = (format: SnapFormat, label: string) => {
		const input = h(doc, "input", { role: "snap-format", attrs: { type: "radio", "data-format": format } });
		input.checked = format === "png";
		return { input, node: h(doc, "label", { cls: "dje-snap-opt" }, [input, doc.createTextNode(` ${label}`)]) };
	};
	const png = radio("png", "PNG");
	const jpg = radio("jpeg", "JPG");
	const scale = h(doc, "select", { role: "snap-scale" }, SNAP_SCALES.map((n) => h(doc, "option", { text: `${String(n)}×`, attrs: { value: String(n) } })));
	scale.value = "2";
	const row = h(doc, "form", { cls: "dje-snap-row" }, [png.node, jpg.node, h(doc, "label", { cls: "dje-snap-opt" }, [doc.createTextNode(`${ed.t("解析度")} `), scale])]);
	const close = h(doc, "button", { cls: "dje-json-close", role: "snap-close", text: "×", attrs: { type: "button", title: ed.t("關閉") } });
	const head = h(doc, "div", { cls: "dje-json-head" }, [h(doc, "b", { text: ed.t("快照匯出") }), h(doc, "span", { cls: "dje-json-sub", text: ed.t("圖片") }), close]);
	const note = h(doc, "div", { cls: "dje-json-note", text: ed.t("把投影片輸出成圖片（不含輔助線與把手）。全部輸出打包成 zip。JPG 沒有透明背景。") });
	const all = h(doc, "button", { cls: "dje-json-btn", role: "snap-all", text: ed.t("全部（zip）"), attrs: { type: "button" } });
	const current = h(doc, "button", { cls: "dje-json-btn dje-json-primary", role: "snap-current", text: ed.t("本頁"), attrs: { type: "button" } });
	const foot = h(doc, "div", { cls: "dje-json-foot" }, [all, current]);
	const box = h(doc, "div", { cls: "dje-json-box dje-snap-box" }, [head, row, note, foot]);
	const modal = h(doc, "div", { cls: "dje-json-modal", role: "snap-modal", attrs: { hidden: "" } }, [box]);
	const ui: SnapUi = { modal, radios: [png.input, jpg.input], scale, current, all, busy: false };
	uis.set(ed, ui);
	ed.root.appendChild(modal);
	ed.listen(row, "submit", (e) => {
		e.preventDefault();
	});
	/* The two radios are one choice; they are told so by hand because a name would join the radios of every
	   editor in the document. */
	ed.listen(row, "click", (e) => {
		const t = e.target;
		if (!(isInput(t)) || t.type !== "radio") return;
		for (const r of ui.radios) r.checked = r === t;
	});
	ed.listen(modal, "click", (e) => {
		if (e.target === modal) {
			closeSnapshot(ed);
			return;
		}
		const node = isElement(e.target) ? e.target.closest<HTMLElement>("button[data-role]") : null;
		if (node?.dataset.role === "snap-current") void takeCurrent(ed, ui);
		else if (node?.dataset.role === "snap-all") void takeAll(ed, ui);
		else if (node) closeSnapshot(ed);
	});
}

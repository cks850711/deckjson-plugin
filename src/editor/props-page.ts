/* The page panel (K25): what the property panel shows while nothing is selected. It is a list of
 * sections, each a function that returns its rows (PAGE_SECTIONS); an item that adds to the page
 * panel (batch picture compression, the master entrance) adds a section to the list and does not
 * touch the others. The rules for what each control writes are in core page-props.ts.
 *
 * Every change is one undo step that takes its snapshot first, and draws the page again. The panel
 * is built again only when what decides its rows changes (the page, a section or background picture
 * being there, the master being on, the palette); the values of the controls are brought up to date
 * in place on every draw, so an undo or a change of page shows at once. */
import { IMAGE_ACCEPT, isInsertableImageType } from "../core/model/image";
import {
	clearPageBgImage,
	endSection,
	renameSection,
	setNotes,
	setPageBg,
	setPageBgImage,
	setPageFlag,
	setTransition,
	setTransitionDur,
	SECTION_MAX,
	startSection,
	transitionChoice,
	MORPH_MAX_MS,
	MORPH_MIN_MS,
} from "../core/model/page-props";
import type { Page } from "../core/model/types";
import { h } from "./dom";
import { decodeSize, readDataUrl } from "./images";
import type { EditorInstance } from "./instance";
import type { PropsState } from "./props-state";
import { mergeDeck } from "./merge";
import { pageJsonButton } from "./page-json";
import { colorRow, sub } from "./props-tabs";
import { button, checkField, numberField, row, selectField, textField, unit, type Builder } from "./props-widgets";
import { batchKey, batchPressed, batchRows, hasTools as hasToolTab, pageTabBar, shownPageTab, toolRows } from "./props-batch";
import { openTemplates } from "./templates";
import { showEntered } from "./typed-field";
import { isInput } from "./realm";

type PageSection = (b: Builder, st: PropsState) => HTMLElement[];

const pageOf = (b: Builder): Page => b.ed.page();

function styleSection(b: Builder, st: PropsState): HTMLElement[] {
	const clear = pageOf(b).bgImage === undefined ? [] : [button(b, { role: "page-bg-clear", title: "移除背景圖", text: b.ed.t("清除") })];
	return [
		sub(b, "頁面樣式"),
		...colorRow(b, st, "page-bg-color", "底色", "底色", () => pageOf(b).bg),
		row(b, null, button(b, { role: "page-bg-image", title: "選一張圖當本頁滿版背景（匯出為原生頁面背景）", text: b.ed.t("背景圖") }), ...clear),
		...batchRows(b, "pagebg"),
	];
}

/** The transition list (none, Morph, fade, push, wipe) and, only on a Morph page, the duration and the
 *  note that says how Morph pairs elements. Reference order: after the background, before the flags. */
const TRANSITION_NAMES: readonly (readonly [string, string])[] = [["", "無"], ["morph", "平滑（Morph）"], ["fade", "淡出"], ["push", "推入"], ["wipe", "擦去"]];

function transitionSection(b: Builder): HTMLElement[] {
	const out = [row(b, "轉場", selectField(b, "page-transition", TRANSITION_NAMES, () => transitionChoice(pageOf(b))))];
	if (transitionChoice(pageOf(b)) !== "morph") return out;
	const dur = numberField(b, "page-transition-dur", "時長", { min: MORPH_MIN_MS, max: MORPH_MAX_MS, step: 100 }, () => pageOf(b).transition?.dur ?? 0);
	const note = h(b.ed.doc, "span", {
		cls: "dje-prop-unit",
		role: "page-transition-note",
		text: b.ed.t("Morph 是看元素 id 去配對前一頁的同名元素，所以「複製此頁」會保留 id，就是為了讓它配得到。太舊的 PowerPoint 不支援 Morph，會自動退成淡出。"),
	});
	return [...out, row(b, "時長", dur, unit(b, "ms")), row(b, null, note)];
}

function flagsSection(b: Builder): HTMLElement[] {
	const master = b.ed.deck.master?.on === true;
	return [
		...(master ? [row(b, null, checkField(b, "page-no-master", "本頁不套母版", () => pageOf(b).noMaster === true))] : []),
		row(b, null, checkField(b, "page-skip", "不放映此頁", () => pageOf(b).skip === true)),
	];
}

function sectionSection(b: Builder): HTMLElement[] {
	const out = [sub(b, "章節"), row(b, null, checkField(b, "page-section", "從本頁開始新章節", () => pageOf(b).section !== undefined))];
	if (pageOf(b).section === undefined) return out;
	const name = textField(b, "page-section-name", "章節名", "", () => pageOf(b).section ?? "");
	name.maxLength = SECTION_MAX;
	out.push(row(b, "章節名", name), row(b, null, unit(b, b.ed.t("本頁到下一個章節起點之間的頁面同屬此章。章節名必須唯一，撞名會自動補「(2)」——PowerPoint 是靠名稱認章節的。"))));
	return out;
}

function notesSection(b: Builder): HTMLElement[] {
	const notes = h(b.ed.doc, "textarea", { cls: "dje-prop-notes", role: "page-notes", attrs: { rows: "4", placeholder: b.ed.t("此頁備忘稿（匯出寫入 pptx 備忘稿）") } });
	b.syncs.push(() => {
		if (b.ed.viewDoc.activeElement !== notes) notes.value = pageOf(b).notes || "";
	});
	return [sub(b, "備忘稿"), row(b, null, notes)];
}

function templateSection(b: Builder): HTMLElement[] {
	return [
		sub(b, "範本與合併"),
		row(b, null, button(b, { role: "template-open", title: "插入版型頁", text: b.ed.t("套範本") }), button(b, { role: "merge-deck", title: "把另一份 .deck 的頁附加進來", text: b.ed.t("合併簡報") })),
	];
}

function actionSection(b: Builder): HTMLElement[] {
	return [sub(b, "動作"), row(b, null, pageJsonButton(b))];
}

/** The sections of the page panel, top to bottom. */
export const PAGE_SECTIONS: readonly PageSection[] = [styleSection, transitionSection, flagsSection, sectionSection, notesSection, templateSection, actionSection];

/** The rows of the page panel for the page that is open: the page's own sections, and when there are
 *  pictures to compress a tab bar with the tools (the compression groups) on the second tab. */
export function pageRows(b: Builder, st: PropsState): HTMLElement[] {
	const shown = shownPageTab(b.ed, st);
	const rows = shown === "content" ? toolRows(b) : PAGE_SECTIONS.flatMap((s) => s(b, st));
	return [...(hasToolTab(b.ed) ? [pageTabBar(b, shown)] : []), ...rows];
}

/** What decides the rows of the page panel, for the panel's key. */
export function pageKey(ed: EditorInstance): string {
	const st = ed.propsState;
	const p = ed.page();
	return JSON.stringify(["page", p.id, p.bgImage !== undefined, p.section !== undefined, transitionChoice(p), ed.deck.master?.on === true, st.palette, st.paletteTab, shownPageTab(ed, st), batchKey(ed)]);
}

/** Changes the open page as one undo step and draws again. */
function change(ed: EditorInstance, fn: (page: Page, pages: Page[], index: number) => void): Promise<void> {
	ed.commitUndo();
	const page = ed.page();
	fn(page, ed.deck.pages, ed.pageIndex());
	return ed.render();
}

export function setPageBgColor(ed: EditorInstance, hex: string): void {
	void change(ed, (p) => setPageBg(p, hex));
}

/** The "Background" button: the shell lets the person pick a picture, it is read and, if it can be
 *  decoded, becomes the background of the page that was open when the button was pressed. */
async function pickBackground(ed: EditorInstance): Promise<void> {
	if (!ed.services.pickFile) return;
	const id = ed.pageId;
	let file: File | null;
	try {
		file = await ed.services.pickFile(IMAGE_ACCEPT);
	} catch {
		return;
	}
	if (!file) return;
	if (!isInsertableImageType(file.type)) {
		ed.services.notify?.(ed.t("只能插入 PNG 或 JPEG 圖片"));
		return;
	}
	const dataUrl = await readDataUrl(ed, file);
	const size = dataUrl === null ? null : await decodeSize(ed, dataUrl);
	if (ed.isDestroyed()) return;
	const page = ed.deck.pages.find((p) => p.id === id);
	if (dataUrl === null || !size) {
		ed.services.notify?.(ed.t("這張圖片讀不出來，沒有設成背景"));
		return;
	}
	if (!page) return;
	ed.commitUndo();
	setPageBgImage(page, dataUrl);
	void ed.render();
}

/** What the page panel's buttons do; false for any other role. */
export function pagePressed(ed: EditorInstance, role: string, node?: HTMLElement): boolean {
	if (role === "page-bg-image") void pickBackground(ed);
	else if (role === "page-bg-clear") void change(ed, clearPageBgImage);
	else if (role === "template-open") openTemplates(ed);
	else if (role === "merge-deck") void mergeDeck(ed);
	else if (role === "batch-recode" && node) void batchPressed(ed, node);
	else return false;
	return true;
}

/** What a changed checkbox, field or text area of the page panel does; false for any other role. */
export function pageChange(ed: EditorInstance, node: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement): boolean {
	const on = isInput(node) && node.checked;
	switch (node.dataset.role) {
		case "page-skip":
			void change(ed, (p) => setPageFlag(p, "skip", on));
			return true;
		case "page-no-master":
			void change(ed, (p) => setPageFlag(p, "noMaster", on));
			return true;
		case "page-section":
			void change(ed, (_p, pages, i) => (on ? startSection(pages, i, ed.t("章節 {0}", i + 1)) : endSection(pages, i)));
			return true;
		case "page-section-name":
			/* Enter leaves the field, as the reference does (it builds the panel again): a Ctrl+Z that
			   follows undoes the deck and not the text of the field. A repeated name was given a
			   suffix, so the field shows what the page really has once it is drawn. */
			showEntered(ed, node, change(ed, (_p, pages, i) => renameSection(pages, i, node.value, ed.t("章節"))), () => ed.page().section);
			node.blur();
			return true;
		case "page-notes":
			void change(ed, (p) => setNotes(p, node.value));
			return true;
		case "page-transition":
			void change(ed, (p) => setTransition(p, node.value));
			return true;
		case "page-transition-dur":
			showEntered(ed, node, change(ed, (p) => void setTransitionDur(p, Number(node.value))), () => ed.page().transition?.dur?.toString());
			/* Enter leaves the box, as the reference does, so a Ctrl+Z that follows undoes the deck and not the box's text. */
			node.blur();
			return true;
		default:
			return false;
	}
}

/* Editing the master (K26). The master is one set of elements drawn under every page that uses it.
 * While it is edited the canvas draws the master's elements as ordinary, selectable elements and
 * hides the page's own, and every tool (select, move, resize, insert, delete, type, the property
 * panel) goes on acting on `ed.elements()`, which is then the master's list. The way in is the
 * button at the bottom of the page list; the way out is that button again, the bar over the canvas,
 * the button in the property panel, or opening any page.
 *
 * What is here: the view the canvas is drawn from, the button, the bar and frame, the panel shown
 * while nothing is selected, and the switch (EditorInstance.setMasterEdit does the state change). */
import type { Deck } from "../core/model/types";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { pageJsonButton } from "./page-json";
import { sub } from "./props-tabs";
import { button, row, unit, type Builder } from "./props-widgets";
import { commitTextEdit } from "./text-edit";
import { isElement } from "./realm";

/** The roles of the controls that start or end master editing. */
const ROLES = ["master-item", "master-bar-done", "master-panel-done"];

/** The deck the canvas draws while the master is edited: the open page shows the master's elements as
 *  its own (so the renderer gives them the box of an ordinary element) and the master itself is
 *  empty. Nothing is copied but the containers; the editor's deck is not changed. */
export function masterView(deck: Deck, index: number): Deck {
	const page = deck.pages[index];
	if (!page) return deck;
	const pages = deck.pages.slice();
	pages[index] = { ...page, elements: deck.master?.elements ?? [] };
	return { ...deck, ...(deck.master ? { master: { ...deck.master, elements: [] } } : {}), pages };
}

/** The page list's master button for the state the editor is in: "+ Master" when the deck has none
 *  switched on, "Master" when it has, "Finish editing" while it is edited. */
export function drawMasterItem(ed: EditorInstance, node: HTMLElement): void {
	const on = ed.deck.master?.on === true;
	const label = ed.masterEdit ? "完成編輯" : on ? "母版" : "＋ 母版";
	const tip = ed.masterEdit ? "離開母版編輯，回到原本那一頁" : on ? "編輯母版：畫布只顯示母版元素，一般工具全部照用" : "啟用母版並開始編輯：把 Logo／頁尾等每頁都要的東西放在一份「信紙」上，改一次全部頁面跟著變";
	node.textContent = ed.t(label);
	node.title = ed.t(tip);
	node.classList.toggle("dje-on", ed.masterEdit);
	node.classList.toggle("dje-off", !on);
}

export function buildMasterItem(ed: EditorInstance): HTMLElement {
	return h(ed.doc, "button", { cls: "dje-master-item", role: "master-item", attrs: { type: "button" } });
}

/** Shows or hides the frame and the bar for the state the editor is in. */
export function drawMaster(ed: EditorInstance): void {
	ed.layout.masterFrame.hidden = !ed.masterEdit;
	ed.layout.masterBar.hidden = !ed.masterEdit;
}

/** The master button: in, out, or switch the master on and go in (one undo step, taken before the
 *  master is created, so undoing it also leaves master editing). */
function toggleMaster(ed: EditorInstance): void {
	if (ed.masterEdit) {
		ed.setMasterEdit(false);
		return;
	}
	commitTextEdit(ed, false);
	if (ed.deck.master?.on !== true) {
		ed.commitUndo();
		ed.deck.master = { flatten: false, elements: [], ...ed.deck.master, on: true };
	}
	ed.setMasterEdit(true);
}

/** What the controls of master editing do; false for any other role. */
export function masterPressed(ed: EditorInstance, role: string): boolean {
	if (!ROLES.includes(role)) return false;
	if (role === "master-item") toggleMaster(ed);
	else ed.setMasterEdit(false);
	return true;
}

/** The buttons that are not in the property panel: the one under the page list and the bar's. */
export function attachMaster(ed: EditorInstance): void {
	for (const place of [ed.layout.masterSlot, ed.layout.masterBar]) {
		ed.listen(place, "click", (e) => {
			const node = isElement(e.target) ? e.target.closest<HTMLElement>("[data-role]") : null;
			if (node?.dataset.role) masterPressed(ed, node.dataset.role);
		});
	}
}

/** What the property panel shows while the master is edited and nothing is selected: no page
 *  properties (they belong to the page the editor returns to), only what this is and the way out. */
export function masterRows(b: Builder): HTMLElement[] {
	const t = b.ed.t;
	return [
		sub(b, "母版"),
		row(b, null, unit(b, t("正在編輯母版。這裡放的元素會出現在每一頁，一般工具全部照用，點任何一個母版元素就能在這裡改它的屬性。"))),
		row(b, null, unit(b, t("底色、背景圖、備忘稿、章節這些屬於個別頁面，母版模式下改不到。整份簡報的設定請按工具列的全簡報設定。"))),
		row(b, null, button(b, { role: "master-panel-done", title: "離開母版編輯", text: t("完成，回到頁面") })),
		sub(b, "動作"),
		row(b, null, pageJsonButton(b)),
	];
}

/* The template library (K39): a dialog over the whole window with the five layout pages. Choosing one
 * puts the page in after the current page as one undo step, opens it and closes the dialog; the
 * close button, the cancel button, Escape and a press on the dark area close it and insert nothing.
 * The rules for what the pages are live in core templates.ts. */
import { insertPages } from "../core/model/pages";
import { TEMPLATES, templatePage } from "../core/model/templates";
import { randomId } from "../core/model/util";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { drawPages } from "./pages";
import { commitTextEdit } from "./text-edit";
import { isElement } from "./realm";

const modals = new WeakMap<EditorInstance, HTMLElement>();

export const templatesOpen = (ed: EditorInstance): boolean => {
	const m = modals.get(ed);
	return !!m && !m.hidden;
};

export function openTemplates(ed: EditorInstance): void {
	const m = modals.get(ed);
	if (m) m.hidden = false;
}

/** Closes the library if it is open; false when it was not. */
export function closeTemplates(ed: EditorInstance): boolean {
	const m = modals.get(ed);
	if (!m || m.hidden) return false;
	m.hidden = true;
	return true;
}

function insert(ed: EditorInstance, name: string): void {
	const spec = TEMPLATES.find((s) => ed.t(s.name) === name);
	if (!spec) return;
	commitTextEdit(ed, false);
	ed.commitUndo();
	const page = templatePage(spec, randomId("p"), ed.t, () => randomId("e"));
	insertPages(ed.deck.pages, ed.pageIndex(), [page]);
	closeTemplates(ed);
	ed.openPage(page.id);
	/* The slide may take a while to draw (a chart waits for its renderer); the list shows the new page at once. */
	drawPages(ed);
}

export function attachTemplates(ed: EditorInstance): void {
	const doc = ed.doc;
	const close = h(doc, "button", { cls: "dje-json-close", role: "template-close", text: "×", attrs: { type: "button", title: ed.t("關閉") } });
	const head = h(doc, "div", { cls: "dje-json-head" }, [h(doc, "b", { text: ed.t("插入範本頁") }), close]);
	const options = TEMPLATES.map((s) => {
		const name = ed.t(s.name);
		return h(doc, "button", { cls: "dje-json-btn dje-tpl-option", role: "template-option", text: name, attrs: { type: "button", "data-name": name } });
	});
	const grid = h(doc, "div", { cls: "dje-tpl-grid" }, options);
	const note = h(doc, "div", { cls: "dje-json-note", text: ed.t("於目前頁之後插入一張新頁；文字元素帶 role（title／body／caption），為日後對應母版鋪路。") });
	const cancel = h(doc, "button", { cls: "dje-json-btn", role: "template-cancel", text: ed.t("取消"), attrs: { type: "button" } });
	const foot = h(doc, "div", { cls: "dje-json-foot" }, [cancel]);
	const box = h(doc, "div", { cls: "dje-json-box dje-tpl-box" }, [head, grid, note, foot]);
	const modal = h(doc, "div", { cls: "dje-json-modal", role: "template-modal", attrs: { hidden: "" } }, [box]);
	modals.set(ed, modal);
	ed.root.appendChild(modal);
	ed.listen(modal, "click", (e) => {
		if (e.target === modal) {
			closeTemplates(ed);
			return;
		}
		const node = isElement(e.target) ? e.target.closest<HTMLElement>("button[data-role]") : null;
		if (node?.dataset.role === "template-option") insert(ed, node.dataset.name ?? "");
		else if (node) closeTemplates(ed);
	});
}

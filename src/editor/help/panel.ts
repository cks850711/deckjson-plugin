/* The help panel (K41): a dialog over the whole window with the manual of the editor's language, one tab
 * per section and the section's pictures. It is built the first time it is opened and kept: closing and
 * opening again returns to the tab the reader was on. The close buttons, Escape and a press on the dark
 * area close it. */
import { setHTML } from "../../core/render/sanitize";
import { h } from "../dom";
import type { EditorInstance } from "../instance";
import { groupTabs, helpContent } from "./content";
import { fitFigure, helpFigure } from "./figure";
import { isElement } from "../realm";

interface HelpState {
	readonly modal: HTMLElement;
	watch?: ResizeObserver;
}

const states = new WeakMap<EditorInstance, HelpState>();

export const helpOpen = (ed: EditorInstance): boolean => {
	const s = states.get(ed);
	return !!s && !s.modal.hidden;
};

/** Closes the panel if it is open; false when it was not. */
export function closeHelp(ed: EditorInstance): boolean {
	const s = states.get(ed);
	if (!s || s.modal.hidden) return false;
	s.modal.hidden = true;
	return true;
}

function buildBody(ed: EditorInstance): HTMLElement {
	const doc = ed.doc;
	const content = helpContent(ed.lang);
	const body = h(doc, "div", { cls: "dje-help-body", role: "help-body" });
	const scratch = h(doc, "div");
	setHTML(scratch, content.html);
	const tabs = groupTabs(scratch);
	const bar = h(doc, "div", { cls: "dje-help-tabs", role: "help-tabs" });
	const panes = tabs.map((t) => h(doc, "div", { cls: "dje-help-pane", role: "help-pane" }, [...t.nodes]));
	const buttons = tabs.map((t) => h(doc, "button", { cls: "dje-help-tab", role: "help-tab", text: t.name, attrs: { type: "button" } }));
	for (const p of panes) {
		for (const ph of Array.from(p.querySelectorAll<HTMLElement>("[data-fig]"))) {
			const id = ph.getAttribute("data-fig") ?? "";
			const spec = content.figs[id];
			if (spec) ph.replaceWith(helpFigure(ed, id, spec));
			else ph.remove(); // no picture for it: no empty box
		}
	}
	const show = (i: number): void => {
		panes.forEach((p, j) => (p.hidden = j !== i));
		buttons.forEach((b, j) => b.classList.toggle("on", j === i));
		body.scrollTop = 0;
	};
	buttons.forEach((b, i) => ed.listen(b, "click", () => show(i)));
	bar.append(...buttons);
	body.append(bar, ...panes);
	show(0);
	return body;
}

function build(ed: EditorInstance): HelpState {
	const doc = ed.doc;
	const close = h(doc, "button", { cls: "dje-json-close", role: "help-close", sign: "×", attrs: { type: "button", title: ed.t("關閉") } });
	const head = h(doc, "div", { cls: "dje-json-head" }, [h(doc, "b", { text: ed.t("使用說明") }), close]);
	const body = buildBody(ed);
	const ok = h(doc, "button", { cls: "dje-json-btn dje-json-primary", role: "help-ok", text: ed.t("關閉"), attrs: { type: "button" } });
	const foot = h(doc, "div", { cls: "dje-json-foot" }, [ok]);
	const box = h(doc, "div", { cls: "dje-json-box dje-help-box" }, [head, body, foot]);
	const modal = h(doc, "div", { cls: "dje-json-modal", role: "help-modal", attrs: { hidden: "" } }, [box]);
	ed.root.appendChild(modal);
	ed.listen(modal, "click", (e) => {
		if (e.target === modal) {
			closeHelp(ed);
			return;
		}
		const node = isElement(e.target) ? e.target.closest<HTMLElement>("button[data-role]") : null;
		if (node?.dataset.role === "help-close" || node?.dataset.role === "help-ok") closeHelp(ed);
	});
	return { modal };
}

export function openHelp(ed: EditorInstance): void {
	let s = states.get(ed);
	if (!s) {
		s = build(ed);
		states.set(ed, s);
	}
	s.modal.hidden = false;
	watchFigures(ed, s);
}

/** Keeps the pictures as wide as their column (K80). Watched again at every opening, with the observer
 *  of the window the tab is in now. */
function watchFigures(ed: EditorInstance, s: HelpState): void {
	s.watch?.disconnect();
	const Observer = ed.viewDoc.defaultView?.ResizeObserver;
	if (!Observer) return;
	s.watch = new Observer((entries) => entries.forEach((e) => fitFigure(e.target)));
	for (const box of Array.from(s.modal.querySelectorAll(".dje-help-fig"))) s.watch.observe(box);
}

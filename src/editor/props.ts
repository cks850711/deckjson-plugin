/* The property panel. A text box or a shape with text gets four tabs (layout, text, paragraph,
 * effects; K14, K15), a picture gets its size (K12). The text controls act on the characters
 * selected while the text is edited in place, and on the whole box otherwise; what the controls
 * do is in props-actions.ts, what each tab holds in props-tabs.ts.
 *
 * Focus: the panel's buttons take no focus (mousedown is cancelled), so the text keeps its focus and
 * its selection; the fields do take focus, which the text editor allows (text-edit.ts). The panel is
 * built again only when what it shows changes (another element or tab, the palette opened or
 * closed, an outline or list switched on or off); a moving caret only updates the controls in
 * place. One listener per event type sits on the panel node and finds the control by its
 * `data-role`. */
import type { PanelRun } from "../core/model/runs";
import type { EditorInstance } from "./instance";
import { CHANGES, isColorRole, isTab, pressed, setColor, setSize } from "./props-actions";
import { applySide, buildImagePanel, imageTarget, syncSize } from "./props-size";
import type { PanelSync } from "./props-state";
import { contentRows, layoutRows, paragraphRows, tabBar } from "./props-tabs";
import type { Builder } from "./props-widgets";
import { formatTarget, panelState, type Editable } from "./text-edit";

/** What the panel was built from: when this changes the panel is built again. */
function keyOf(ed: EditorInstance, el: Editable, s: PanelRun): string {
	const st = ed.propsState;
	return JSON.stringify([el.id, el.type, st.tab, st.palette, !!s.outline, !!s.glow, s.bullet?.type ?? ""]);
}

function build(ed: EditorInstance, el: Editable, s: PanelRun): PanelSync {
	const st = ed.propsState;
	const b: Builder = { ed, syncs: [] };
	const body = { layout: () => layoutRows(b, el), content: () => contentRows(b, st), paragraph: () => paragraphRows(b, st, s), effects: () => [] }[st.tab]();
	ed.layout.props.replaceChildren(tabBar(b, st, el.type === "shape"), ...body);
	return (now, target) => {
		for (const f of b.syncs) f(now, target);
	};
}

/** Draws the panel for the current selection. Cheap to call: it rebuilds only when it has to. */
export function drawProps(ed: EditorInstance): void {
	const st = ed.propsState;
	const img = imageTarget(ed);
	const el = img ?? formatTarget(ed);
	if (!el) {
		if (st.sync || st.size) ed.layout.props.replaceChildren();
		st.sync = null;
		st.size = null;
		st.key = "";
		st.palette = null;
		return;
	}
	const s = img ? null : panelState(ed);
	const key = img ? JSON.stringify(["picture", el.id]) : keyOf(ed, el, s as PanelRun);
	if (key !== st.key || !(img ? st.size : st.sync)) {
		st.sync = null;
		st.size = null;
		if (img) st.size = buildImagePanel(ed);
		else st.sync = build(ed, el, s as PanelRun);
		st.key = key;
	}
	if (img && st.size) syncSize(ed, st.size, img);
	else syncProps(ed);
}

/** Follows the caret or selection: shows its style in the controls. Builds the panel again when the
 *  style brought in or took away rows (an outline, a list), unless a control of the panel has the
 *  focus (it is being used, and building would take it away). */
export function syncProps(ed: EditorInstance): void {
	const st = ed.propsState;
	const el = formatTarget(ed);
	const s = panelState(ed);
	if (!st.sync || !el || !s) return;
	const a = ed.doc.activeElement;
	if (keyOf(ed, el, s) !== st.key && !(a && ed.layout.props.contains(a))) {
		drawProps(ed);
		return;
	}
	st.sync(s, el);
}

/** Closes the colour palette if it is open; false when it was not. */
export function closePalette(ed: EditorInstance): boolean {
	if (!ed.propsState.palette) return false;
	ed.propsState.palette = null;
	drawProps(ed);
	return true;
}

function click(ed: EditorInstance, node: HTMLElement): void {
	const st = ed.propsState;
	const role = node.dataset.role;
	if (role === "prop-tab") {
		if (isTab(node.dataset.tab) && node.dataset.tab !== st.tab) {
			st.tab = node.dataset.tab;
			st.palette = null;
			drawProps(ed);
		}
	} else if (isColorRole(role)) {
		st.palette = st.palette === role ? null : role;
		drawProps(ed);
	} else if (role === "palette-swatch") {
		const owner = st.palette;
		if (!node.dataset.color || !owner) return;
		st.palette = null;
		setColor(ed, owner, node.dataset.color);
		drawProps(ed);
	} else if (role) pressed(ed, role, node);
}

export function attachProps(ed: EditorInstance): void {
	const props = ed.layout.props;
	const control = (e: Event): HTMLElement | null => (e.target instanceof ed.win.Element ? e.target.closest<HTMLElement>("[data-role]") : null);
	ed.listen(props, "mousedown", (e) => {
		/* Buttons and checkboxes act on the text; taking the focus would end its selection. */
		if (e.target instanceof ed.win.Element && e.target.closest("button, input[type=checkbox]")) e.preventDefault();
	});
	ed.listen(props, "click", (e) => {
		const node = control(e);
		if (node) click(ed, node);
	});
	ed.listen(props, "change", (e) => {
		const node = control(e);
		if (!(node instanceof ed.win.HTMLInputElement || node instanceof ed.win.HTMLSelectElement)) return;
		const role = node.dataset.role;
		if (role === "font-size" && node instanceof ed.win.HTMLInputElement) setSize(ed, node, syncProps);
		const img = imageTarget(ed);
		const size = ed.propsState.size;
		if (img && size && (role === "size-w" || role === "size-h")) applySide(ed, size, img, role === "size-w");
		const change = role === undefined ? undefined : CHANGES.get(role);
		if (change) change(ed, node);
	});
}

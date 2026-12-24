/* The property panel. Every element gets a layout tab (K12, K16) and the effects tab if it has
 * anything for it; a text box or a shape also gets the text and paragraph tabs (K14, K15). The text
 * controls act on the characters selected while the text is edited in place, and on the whole box
 * otherwise; what the controls do is in props-actions.ts, what each tab holds in props-tabs.ts,
 * props-layout.ts and props-effects.ts.
 *
 * Focus: the panel's buttons take no focus (mousedown is cancelled), so the text keeps its focus and
 * its selection; the fields do take focus, which the text editor allows (text-edit.ts). The panel is
 * built again only when what it shows changes (another element or tab, the palette opened or
 * closed, an outline or list switched on or off); a moving caret only updates the controls in
 * place. One listener per event type sits on the panel node and finds the control by its
 * `data-role`. */
import { layoutKind, isDimUnit } from "../core/model/layout-props";
import { linkFlag } from "../core/model/link-scan";
import { isLineEl } from "../core/model/shapes";
import { panelRun, type PanelRun } from "../core/model/runs";
import type { EditorInstance } from "./instance";
import { keepFocus } from "./keep-focus";
import { masterRows } from "./master";
import { isPaletteTab, syncCode, typedColor } from "./palette";
import { CHANGES, isColorRole, isTab, pressed, setColor, setSize } from "./props-actions";
import { cellChange, cellKey, cellsRows } from "./props-cells";
import { effectRows } from "./props-effects";
import { chartRows } from "./props-chart";
import { imageRows } from "./props-image";
import { videoRows } from "./props-video";
import { setPageTab } from "./props-batch";
import { pageChange, pageKey, pageRows } from "./props-page";
import { footRows } from "./props-foot";
import { layoutRows } from "./props-layout";
import { attachRanges } from "./props-range";
import { attachAdj } from "./props-adj";
import { shapeKey, shapeRows } from "./props-shape";
import { structureRows } from "./props-table";
import type { PanelSync, PanelTab } from "./props-state";
import { multiKey, multiRows } from "./props-multi";
import { availableTabs, contentRows, multiTarget, panelTarget, paragraphRows, shownTab, tabBar } from "./props-tabs";
import type { Builder } from "./props-widgets";
import { panelState, type Editable } from "./text-edit";
import { isElement, isInput, isTextArea } from "./realm";
import { holding, listenTyped } from "./typed-field";

/** What the style controls show for an element without text: the defaults. */
const NO_RUN = panelRun([], null);
const runOf = (ed: EditorInstance): PanelRun => panelState(ed) ?? NO_RUN;

/** What the panel was built from: when this changes the panel is built again. */
function keyOf(ed: EditorInstance, el: Editable, s: PanelRun): string {
	const st = ed.propsState;
	const many = multiTarget(ed);
	if (many) return JSON.stringify([multiKey(many), st.dimUnit]);
	const o = el as { shadow?: unknown; link?: unknown; mode?: unknown };
	return JSON.stringify([el.id, el.type, shownTab(ed, el), st.palette, st.paletteTab, !!s.outline, !!s.glow, s.bullet?.type ?? "", st.dimUnit, layoutKind(el), !!o.shadow, !!o.link, linkFlag(o.link), el.type === "video" ? o.mode : "", shapeKey(el), !!el.groupId, cellKey(ed, el)]);
}

function build(ed: EditorInstance, el: Editable, s: PanelRun, tab: PanelTab): PanelSync {
	const st = ed.propsState;
	const b: Builder = { ed, syncs: [] };
	const body = { layout: () => layoutRows(b, el), structure: () => structureRows(b, el), cells: () => cellsRows(b, st, el), content: () => (el.type === "image" ? imageRows(b) : el.type === "chart" ? chartRows(b) : el.type === "video" ? videoRows(b, el) : isLineEl(el) ? shapeRows(b, st, el) : [...contentRows(b, st), ...shapeRows(b, st, el)]), paragraph: () => paragraphRows(b, st, s), effects: () => effectRows(b, st, el) }[tab]();
	ed.layout.props.replaceChildren(tabBar(b, tab, availableTabs(el), String(el.type)), ...body, ...footRows(b, el));
	return (now, target) => {
		for (const f of b.syncs) f(now, target);
	};
}

/** What the panel is for: the one element, or the first of several (the panel of a selection reads
 *  the whole selection itself; the element is only handed to the controls' updates). */
const subject = (ed: EditorInstance): Editable | null => panelTarget(ed) ?? multiTarget(ed)?.[0] ?? null;

function buildMulti(ed: EditorInstance, els: Editable[]): PanelSync {
	const b: Builder = { ed, syncs: [] };
	ed.layout.props.replaceChildren(...multiRows(b, els));
	return (now, target) => {
		for (const f of b.syncs) f(now, target);
	};
}

/** The key of the panel a master being edited shows while nothing is selected (K26). */
const MASTER_KEY = "master";

/** The page panel: what nothing selected shows. A master being edited has the master's own (K26). */
function drawPage(ed: EditorInstance): void {
	const st = ed.propsState;
	if (ed.masterEdit) {
		st.palette = null;
		if (st.key === MASTER_KEY && st.sync) return;
		const b: Builder = { ed, syncs: [] };
		ed.layout.props.replaceChildren(...masterRows(b));
		st.sync = () => undefined;
		st.key = MASTER_KEY;
		return;
	}
	if (st.palette && st.palette.role !== "page-bg-color") st.palette = null;
	const key = pageKey(ed);
	if (key !== st.key || !st.sync) {
		const b: Builder = { ed, syncs: [] };
		ed.layout.props.replaceChildren(...pageRows(b, st));
		st.sync = (s, el) => {
			for (const f of b.syncs) f(s, el);
		};
		st.key = key;
	}
	st.sync(NO_RUN, ed.page() as unknown as Editable);
}

/** Draws the panel for the current selection. Cheap to call: it rebuilds only when it has to. The control that has
 *  the focus keeps it while the panel is for the same thing. */
export function drawProps(ed: EditorInstance): void {
	keepFocus(ed, ed.layout.props, JSON.stringify([ed.pageId, ed.masterEdit, ed.selIds]), () => draw(ed));
}

function draw(ed: EditorInstance): void {
	const st = ed.propsState;
	const el = subject(ed);
	/* Not built again under a field that is being typed in (typed-field.ts): that would take it away. */
	if (st.sync && holding(ed, ed.layout.props)) {
		st.sync(el ? runOf(ed) : NO_RUN, el ?? (ed.page() as unknown as Editable));
		return;
	}
	if (!el) {
		drawPage(ed);
		return;
	}
	if (st.palette?.role === "page-bg-color") st.palette = null;
	const s = runOf(ed);
	const key = keyOf(ed, el, s);
	if (key !== st.key || !st.sync) {
		const many = multiTarget(ed);
		if (many) st.palette = null;
		st.sync = many ? buildMulti(ed, many) : build(ed, el, s, shownTab(ed, el));
		st.key = key;
	}
	st.sync(s, el);
}

/** Follows the caret or selection: shows its style in the controls. Builds the panel again when the
 *  style brought in or took away rows (an outline, a list), unless a control of the panel has the
 *  focus (it is being used, and building would take it away). */
export function syncProps(ed: EditorInstance): void {
	const st = ed.propsState;
	const el = subject(ed);
	if (!st.sync || !el) return;
	const s = runOf(ed);
	const a = ed.viewDoc.activeElement;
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

/** Writes the colour to the field the palette is open for, and closes the palette. */
function pickColor(ed: EditorInstance, hex: string): void {
	const owner = ed.propsState.palette;
	if (!owner) return;
	ed.propsState.palette = null;
	setColor(ed, owner.role, hex, owner.index);
	drawProps(ed);
}

function click(ed: EditorInstance, node: HTMLElement): void {
	const st = ed.propsState;
	const role = node.dataset.role;
	if (role === "prop-tab" && !subject(ed)) {
		if (setPageTab(st, node.dataset.tab)) drawProps(ed);
	} else if (role === "prop-tab") {
		if (isTab(node.dataset.tab) && node.dataset.tab !== st.tab) {
			st.tab = node.dataset.tab;
			st.palette = null;
			drawProps(ed);
		}
	} else if (isColorRole(role)) {
		const index = Number(node.dataset.index ?? 0);
		const same = st.palette?.role === role && st.palette.index === index;
		st.palette = same ? null : { role, index };
		drawProps(ed);
	} else if (role === "palette-tab") {
		if (isPaletteTab(node.dataset.tab) && node.dataset.tab !== st.paletteTab) {
			st.paletteTab = node.dataset.tab;
			drawProps(ed);
		}
	} else if (role === "palette-swatch") {
		if (node.dataset.color) pickColor(ed, node.dataset.color);
	} else if (role === "palette-apply") {
		const code = typedColor(node.closest('[data-role="palette"]') ?? node);
		if (code) pickColor(ed, code);
		else ed.services.notify?.(ed.t("請輸入 6 位十六進位色碼"));
	} else if (role === "dim-unit" && isDimUnit(node.dataset.unit)) {
		st.dimUnit = node.dataset.unit;
		drawProps(ed);
	} else if (role) pressed(ed, role, node);
}

export function attachProps(ed: EditorInstance): void {
	const props = ed.layout.props;
	attachRanges(ed);
	attachAdj(ed);
	const control = (e: Event): HTMLElement | null => (isElement(e.target) ? e.target.closest<HTMLElement>("[data-role]") : null);
	ed.listen(props, "mousedown", (e) => {
		/* Buttons and checkboxes act on the text; taking the focus would end its selection. */
		if (isElement(e.target) && e.target.closest("button, input[type=checkbox]")) e.preventDefault();
	});
	ed.listen(props, "click", (e) => {
		const node = control(e);
		if (node) click(ed, node);
	});
	/* The colour picker of the palette's full range page puts its colour into the code field. */
	ed.listen(props, "input", (e) => {
		const node = control(e);
		if (isInput(node) && node.dataset.role === "palette-color-input") syncCode(node);
	});
	/* A press anywhere in the editor outside the palette and the colour buttons closes the palette
	   without writing; the colour buttons decide for themselves (their own press switches or closes). */
	ed.listen(ed.root, "pointerdown", (e) => {
		if (!ed.propsState.palette || !(isElement(e.target))) return;
		if (e.target.closest('[data-role="palette"]')) return;
		if (isColorRole(e.target.closest<HTMLElement>("[data-role]")?.dataset.role)) return;
		closePalette(ed);
	});
	listenTyped(ed, props, (node) => entered(ed, node), () => {
		if (!ed.isDestroyed()) drawProps(ed);
	});
}

/** A field, list or checkbox of the panel was entered. */
function entered(ed: EditorInstance, node: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): void {
	if (pageChange(ed, node)) return;
	if (isTextArea(node)) return;
	const role = node.dataset.role;
	if (cellChange(ed, node, syncProps)) return;
	if (role === "font-size" && isInput(node)) setSize(ed, node, syncProps);
	const change = role === undefined ? undefined : CHANGES.get(role);
	if (change) change(ed, node);
}

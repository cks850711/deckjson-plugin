/* The property panel. For now it has one section, the text controls of a text box or a shape (K14):
 * size, bold, italic, underline and colour. They act on the characters selected while the text is
 * edited in place, and on the whole box otherwise. The other sections (layout, paragraph, effects,
 * the rest of the text properties) come with K15 and the items after it.
 *
 * Focus: the panel's buttons take no focus (mousedown is cancelled), so the text keeps its focus and
 * its selection; the size field does take focus, which the text editor allows (text-edit.ts). The
 * panel is drawn again only when what it shows changes (another element, the palette opened or
 * closed); a moving caret only updates the buttons and fields in place. One listener per event type
 * sits on the panel node and finds the control by its `data-role`. */
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { buildPalette } from "./palette";
import { applySide, buildImagePanel, imageTarget, syncSize, type SizeRefs } from "./props-size";
import { applyFormat, formatTarget, panelState, toggleFormat } from "./text-edit";

/** What the panel keeps between draws. Lives on the editor instance. */
export interface PropsState {
	/** The colour palette is open. */
	palette: boolean;
	/** What the panel was last built from, so it is rebuilt only when that changes. */
	key: string;
	refs: PropRefs | null;
	/** The width and height fields while one picture is selected (K12). */
	size: SizeRefs | null;
}

interface PropRefs {
	size: HTMLInputElement;
	bold: HTMLElement;
	italic: HTMLElement;
	underline: HTMLElement;
	color: HTMLElement;
}

export const newPropsState = (): PropsState => ({ palette: false, key: "", refs: null, size: null });

const MAX_SIZE_PT = 1000;

function toggleButton(ed: EditorInstance, role: string, label: string, text: string): HTMLElement {
	const title = ed.t(label);
	return h(ed.doc, "button", { cls: "dje-prop-btn", role, text, attrs: { type: "button", title, "aria-label": title, "aria-pressed": "false" } });
}

function row(ed: EditorInstance, label: string | null, ...children: HTMLElement[]): HTMLElement {
	return h(ed.doc, "div", { cls: "dje-prop-row" }, [...(label ? [h(ed.doc, "label", { text: ed.t(label) })] : []), ...children]);
}

function build(ed: EditorInstance, shape: boolean): void {
	const st = ed.propsState;
	const doc = ed.doc;
	const tab = h(doc, "button", { cls: "dje-prop-tab dje-on", role: "prop-tab", text: ed.t(shape ? "形狀" : "文字"), attrs: { type: "button", "data-tab": "content" } });
	const size = h(doc, "input", { cls: "dje-prop-size", role: "font-size", attrs: { type: "number", min: "1", max: String(MAX_SIZE_PT), title: ed.t("字級") } });
	const bold = toggleButton(ed, "text-bold", "粗體", "B");
	const italic = toggleButton(ed, "text-italic", "斜體", "I");
	const underline = toggleButton(ed, "text-underline", "底線", "U");
	const color = h(doc, "button", { cls: "dje-prop-swatch", role: "text-color", attrs: { type: "button", title: ed.t("文字顏色"), "aria-expanded": String(st.palette) } });
	st.refs = { size, bold, italic, underline, color };
	ed.layout.props.replaceChildren(
		h(doc, "div", { cls: "dje-prop-tabs" }, [tab]),
		row(ed, "字級", size, h(doc, "span", { cls: "dje-prop-unit", text: "pt" })),
		row(ed, null, bold, italic, underline),
		row(ed, "文字", color),
		...(st.palette ? [buildPalette(doc)] : []),
	);
}

/** Draws the panel for the current selection. Cheap to call: it rebuilds only when it has to. */
export function drawProps(ed: EditorInstance): void {
	const st = ed.propsState;
	const img = imageTarget(ed);
	const el = img ?? formatTarget(ed);
	if (!el) {
		if (st.refs || st.size) ed.layout.props.replaceChildren();
		st.refs = null;
		st.size = null;
		st.key = "";
		st.palette = false;
		return;
	}
	const key = JSON.stringify([el.id, el.type, st.palette]);
	if (key !== st.key || !(img ? st.size : st.refs)) {
		st.refs = null;
		st.size = null;
		if (img) st.size = buildImagePanel(ed);
		else build(ed, el.type === "shape");
		st.key = key;
	}
	if (img && st.size) syncSize(ed, st.size, img);
	else syncProps(ed);
}

/** Shows the style at the caret or selection in the buttons and fields, without rebuilding them. */
export function syncProps(ed: EditorInstance): void {
	const refs = ed.propsState.refs;
	const s = panelState(ed);
	if (!refs || !s) return;
	for (const [node, on] of [[refs.bold, s.bold], [refs.italic, s.italic], [refs.underline, s.underline]] as const) {
		node.classList.toggle("dje-on", on);
		node.setAttribute("aria-pressed", String(on));
	}
	/* Not while the field is being typed in: the value is the person's until it is entered. */
	if (ed.doc.activeElement !== refs.size) refs.size.value = String(s.sizePt);
	/* The colour is the deck's own string; only a plain six-digit code may reach CSS (a value like "000000 url(...)" would make a request). */
	refs.color.style.background = /^[0-9a-fA-F]{6}$/.test(s.color) ? `#${s.color}` : "";
}

function setSize(ed: EditorInstance, field: HTMLInputElement): void {
	const v = Number(field.value);
	if (!Number.isFinite(v) || v <= 0 || field.value.trim() === "") {
		syncProps(ed);
		return;
	}
	const sizePt = Math.min(MAX_SIZE_PT, v);
	applyFormat(ed, (r) => {
		r.sizePt = sizePt;
	});
}

function setColor(ed: EditorInstance, color: string): void {
	ed.propsState.palette = false;
	applyFormat(ed, (r) => {
		r.color = color;
	});
	drawProps(ed);
}

/** Closes the colour palette if it is open; false when it was not. */
export function closePalette(ed: EditorInstance): boolean {
	if (!ed.propsState.palette) return false;
	ed.propsState.palette = false;
	drawProps(ed);
	return true;
}

export function attachProps(ed: EditorInstance): void {
	const props = ed.layout.props;
	const control = (e: Event): HTMLElement | null => (e.target instanceof ed.win.Element ? e.target.closest<HTMLElement>("[data-role]") : null);
	ed.listen(props, "mousedown", (e) => {
		if (e.target instanceof ed.win.Element && e.target.closest("button")) e.preventDefault();
	});
	ed.listen(props, "click", (e) => {
		const node = control(e);
		switch (node?.dataset.role) {
			case "text-bold":
				toggleFormat(ed, "bold");
				break;
			case "text-italic":
				toggleFormat(ed, "italic");
				break;
			case "text-underline":
				toggleFormat(ed, "underline");
				break;
			case "text-color":
				ed.propsState.palette = !ed.propsState.palette;
				drawProps(ed);
				break;
			case "palette-swatch":
				if (node.dataset.color) setColor(ed, node.dataset.color);
				break;
		}
	});
	ed.listen(props, "change", (e) => {
		const node = control(e);
		if (!(node instanceof ed.win.HTMLInputElement)) return;
		const role = node.dataset.role;
		if (role === "font-size") setSize(ed, node);
		const img = imageTarget(ed);
		const size = ed.propsState.size;
		if (img && size && (role === "size-w" || role === "size-h")) applySide(ed, size, img, role === "size-w");
	});
}

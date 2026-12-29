/* The two sliders of the layout tab, which act while they are dragged (K16). A drag is one undo step
 * and the panel's own events carry it: pointerdown, one input after another, change at the end.
 *
 * Scale: every input scales the element as it was when the drag began (so rounding does not pile
 * up), pulled onto the stops at 0.5, 0.8, 1.0, 1.2 and 1.5. When the drag ends the element is put
 * back, the undo step is recorded, and the scale is applied again, so one undo returns to the size
 * before the drag. The slider then goes back to 1.0 and the next drag scales from the new size.
 * Opacity: the step is recorded at the first input of the drag, and the box on the slide follows
 * at once. It is in the panel of a selection too, and then sets every selected element (K99). */
import { opacityValue, scaleText, snapScale } from "../core/model/layout-props";
import { scaleElements, type ResizableElement } from "../core/model/resize";
import { cloneJson } from "../core/model/util";
import type { EditorInstance } from "./instance";
import { multiTarget, panelTarget } from "./props-tabs";
import type { Editable } from "./text-edit";
import { isInput } from "./realm";

const rangeOf = (ed: EditorInstance, e: Event): HTMLInputElement | null => {
	const n = isInput(e.target) ? e.target : null;
	return n && n.type === "range" && n.closest(".dje-props") ? n : null;
};

const label = (ed: EditorInstance, role: string): HTMLElement | null => ed.layout.props.querySelector<HTMLElement>(`[data-role="${role}"]`);

function scaleTo(ed: EditorInstance, el: Editable, orig: Editable, v: number, live: boolean): void {
	const o = orig as unknown as ResizableElement;
	const patch = scaleElements([o], { x: Number(o.x), y: Number(o.y) }, v, v, ed.propsState.scaleFont)[0]?.patch;
	if (patch) Object.assign(el, patch);
	if (!live) return;
	ed.placeBoxes([el]);
	ed.setSelection(ed.selIds);
	ed.renderLive();
}

function scaleInput(ed: EditorInstance, node: HTMLInputElement): void {
	const el = panelTarget(ed);
	if (!el) return;
	const st = ed.propsState;
	st.scaleOrig ??= cloneJson(el);
	const v = snapScale(parseFloat(node.value));
	node.value = String(v);
	const shown = label(ed, "scale-value");
	if (shown) shown.textContent = scaleText(v);
	scaleTo(ed, el, st.scaleOrig, v, true);
}

function scaleEnd(ed: EditorInstance, node: HTMLInputElement): void {
	const el = panelTarget(ed);
	const st = ed.propsState;
	const orig = st.scaleOrig;
	const v = parseFloat(node.value);
	if (el && orig && el.id === orig.id && Math.abs(v - 1) > 1e-6) {
		for (const k of Object.keys(el)) Reflect.deleteProperty(el, k);
		Object.assign(el, cloneJson(orig));
		ed.commitUndo();
		scaleTo(ed, el, orig, v, false);
	}
	st.scaleOrig = null;
	node.value = "1";
	const shown = label(ed, "scale-value");
	if (shown) shown.textContent = scaleText(1);
	void ed.render();
}

function opacityInput(ed: EditorInstance, node: HTMLInputElement): void {
	const one = panelTarget(ed);
	const els = multiTarget(ed) ?? (one ? [one] : []);
	if (!els.length) return;
	const st = ed.propsState;
	if (!st.opacityDirty) {
		ed.commitUndo();
		st.opacityDirty = true;
	}
	const v = parseFloat(node.value);
	const keep = opacityValue(v);
	for (const el of els) {
		if (keep === undefined) Reflect.deleteProperty(el, "opacity");
		else Object.assign(el, { opacity: keep });
		const box = ed.boxOf(el.id);
		if (box) box.style.opacity = keep === undefined ? "" : String(keep / 100);
	}
	const shown = label(ed, "opacity-value");
	if (shown) shown.textContent = `${String(keep ?? 100)}%`;
}

/** Ends a drag. The release counts too: a drag that ends where it began sends no change event (K99). */
function opacityEnd(ed: EditorInstance): void {
	if (!ed.propsState.opacityDirty) return;
	ed.propsState.opacityDirty = false;
	void ed.render();
}

/** Ends the drag of a slider of the panel before something else changes the deck: what it did so far is a step, and if
 *  the pointer goes on, that is a new drag. */
export function endSliderDrag(ed: EditorInstance): void {
	const st = ed.propsState;
	const scale = label(ed, "scale-slider");
	if (st.scaleOrig && isInput(scale)) scaleEnd(ed, scale);
	st.scaleOrig = null;
	st.opacityDirty = false;
	st.adjDirty = false;
}

export function attachRanges(ed: EditorInstance): void {
	const props = ed.layout.props;
	ed.listen(props, "pointerdown", (e) => {
		const n = rangeOf(ed, e);
		const role = n?.dataset.role;
		if (role === "scale-slider") {
			const el = panelTarget(ed);
			ed.propsState.scaleOrig = el ? cloneJson(el) : null;
		} else if (role === "opacity") ed.propsState.opacityDirty = false;
	});
	ed.listen(props, "input", (e) => {
		const n = rangeOf(ed, e);
		if (n?.dataset.role === "scale-slider") scaleInput(ed, n);
		else if (n?.dataset.role === "opacity") opacityInput(ed, n);
	});
	ed.listen(props, "change", (e) => {
		const n = rangeOf(ed, e);
		if (n?.dataset.role === "scale-slider") scaleEnd(ed, n);
		else if (n?.dataset.role === "opacity") opacityEnd(ed);
	});
	ed.listen(props, "pointerup", (e) => {
		if (rangeOf(ed, e)?.dataset.role === "opacity") opacityEnd(ed);
	});
}

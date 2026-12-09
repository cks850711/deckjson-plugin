/* The sliders behind the yellow dots, in the geometry rows of a shape's content tab (K18). Each
 * slider sets one adjust value while it is dragged; a drag is one undo step, recorded by the first
 * input after the press, and the slide follows at once. What each slider covers is in the core
 * (shape-props.ts); this file builds the rows and listens. */
import { adjSliders } from "../core/model/shape-props";
import { adjVals, setAdj } from "../core/model/shapes";
import { own } from "../core/model/util";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { panelTarget, sub } from "./props-tabs";
import { row, unit, type Builder, type Label } from "./props-widgets";
import type { Editable } from "./text-edit";
import { isInput } from "./realm";

/* Names the reference gives the adjust values of the shapes it knows; any other is "Adjust N". */
const ADJ_NAMES: Readonly<Record<string, readonly string[]>> = {
	roundRect: ["圓角"], round1Rect: ["圓角"], round2SameRect: ["圓角 1", "圓角 2"], round2DiagRect: ["圓角 1", "圓角 2"],
	snip1Rect: ["切角"], snip2SameRect: ["切角 1", "切角 2"], snip2DiagRect: ["切角 1", "切角 2"], snipRoundRect: ["切角", "圓角"],
	trapezoid: ["斜度"], parallelogram: ["斜度"], chevron: ["箭深"], homePlate: ["箭深"], hexagon: ["切角"], octagon: ["切角"],
	donut: ["環寬"], can: ["蓋高"], cube: ["厚度"], bevel: ["斜邊"],
	rightArrow: ["桿寬", "箭頭"], leftArrow: ["桿寬", "箭頭"], upArrow: ["桿寬", "箭頭"], downArrow: ["桿寬", "箭頭"], leftRightArrow: ["桿寬", "箭頭"], upDownArrow: ["桿寬", "箭頭"],
	wedgeRectCallout: ["尾標 X", "尾標 Y"], wedgeRoundRectCallout: ["尾標 X", "尾標 Y", "圓角"], wedgeEllipseCallout: ["尾標 X", "尾標 Y"], cloudCallout: ["尾標 X", "尾標 Y"],
	pie: ["起始角", "結束角"], arc: ["起始角", "結束角"], chord: ["起始角", "結束角"], blockArc: ["起始角", "結束角", "厚度"],
	frame: ["框寬"], halfFrame: ["框寬 1", "框寬 2"], plus: ["臂寬"], teardrop: ["尖角"], plaque: ["切角"], noSmoking: ["斜槓寬"],
};

const nameOf = (shape: unknown, mi: number): Label => own(ADJ_NAMES, shape)?.[mi] ?? ["調整 {0}", mi + 1];

/** An adjust value is in thousandths; the panel shows percent. */
const percent = (v: number): string => `${(v / 1000).toFixed(1)}%`;

type Adjustable = { shape?: unknown; adjs?: (number | null)[]; w?: unknown; h?: unknown };

/** The geometry rows: a title and one slider for each yellow dot value; none for a shape without. */
export function adjRows(b: Builder, el: Editable): HTMLElement[] {
	const sliders = adjSliders(el as Adjustable);
	if (!sliders.length) return [];
	return [sub(b, "幾何"), ...sliders.map((s) => {
		const node = h(b.ed.doc, "input", { cls: "dje-prop-range", role: "adj-slider", attrs: { type: "range", "data-index": String(s.index), min: String(s.lo), max: String(s.hi), step: String(s.step), title: b.ed.t("拖曳調整形狀（同 PPT 黃點）") } });
		const shown = unit(b, "");
		shown.dataset.role = "adj-value";
		shown.dataset.index = String(s.index);
		/* The range follows the shape's size, so it is set again every time the panel is brought up to date. */
		b.syncs.push((_s, e) => {
			const now = adjSliders(e as Adjustable)[s.index];
			if (!now) return;
			node.min = String(now.lo);
			node.max = String(now.hi);
			node.step = String(now.step);
			const v = adjVals(e as Adjustable)[now.mi] ?? 0;
			node.value = String(v);
			shown.textContent = percent(v);
		});
		return row(b, nameOf((el as Adjustable).shape, s.mi), node, shown);
	})];
}

const sliderOf = (ed: EditorInstance, e: Event): HTMLInputElement | null => {
	const n = isInput(e.target) ? e.target : null;
	return n?.dataset.role === "adj-slider" ? n : null;
};

function adjInput(ed: EditorInstance, node: HTMLInputElement): void {
	const el = panelTarget(ed);
	const slot = el ? adjSliders(el as Adjustable)[Number(node.dataset.index)] : undefined;
	if (!el || !slot) return;
	const st = ed.propsState;
	if (!st.adjDirty) {
		ed.commitUndo();
		st.adjDirty = true;
	}
	setAdj(el as Adjustable, slot.mi, parseFloat(node.value));
	const shown = ed.layout.props.querySelector(`[data-role="adj-value"][data-index="${node.dataset.index ?? ""}"]`);
	if (shown) shown.textContent = percent(adjVals(el as Adjustable)[slot.mi] ?? 0);
	ed.setSelection(ed.selIds);
	ed.renderLive();
}

export function attachAdj(ed: EditorInstance): void {
	const props = ed.layout.props;
	ed.listen(props, "pointerdown", (e) => {
		if (sliderOf(ed, e)) ed.propsState.adjDirty = false;
	});
	ed.listen(props, "input", (e) => {
		const n = sliderOf(ed, e);
		if (n) adjInput(ed, n);
	});
	ed.listen(props, "change", (e) => {
		if (!sliderOf(ed, e)) return;
		ed.propsState.adjDirty = false;
		void ed.render();
	});
}

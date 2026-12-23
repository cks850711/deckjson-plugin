/* The zoom slider in the bar under the canvas (K49): 100% in the middle, smaller to the left, larger to
 * the right (the scale is in core/model/view.ts). A zoom taken from it is the person's own, as a typed
 * one is; view.ts does the zooming.
 *
 * The pointer is followed here rather than by the range input: a press on a slider takes the focus, and
 * a text being typed on the slide has to keep it, so the press is refused its default, which is also
 * what would have moved the thumb. */
import { SLIDER_MAX, sliderToZoom, snapSlider, stepZoom, zoomToSlider } from "../core/model/view";
import { h } from "./dom";
import type { EditorInstance } from "./instance";

/** The width of the thumb when the theme does not give one (Obsidian's --slider-thumb-width). */
const THUMB = 16;
const ARROWS: ReadonlyMap<string, 1 | -1> = new Map([
	["ArrowRight", 1],
	["ArrowUp", 1],
	["ArrowLeft", -1],
	["ArrowDown", -1],
]);

export interface ZoomSlider {
	box: HTMLElement;
	input: HTMLInputElement;
}

export function showSlider(input: HTMLInputElement, pct: number): void {
	input.value = String(Math.round(zoomToSlider(pct)));
	input.setAttribute("aria-valuetext", `${String(Math.round(pct))}%`);
}

/** The place on the slider under the pointer; null while the slider has no size. */
function placeAt(ed: EditorInstance, input: HTMLInputElement, clientX: number): number | null {
	const thumb = Number.parseFloat(ed.win.getComputedStyle(input).getPropertyValue("--slider-thumb-width")) || THUMB;
	const rect = input.getBoundingClientRect();
	const run = rect.width - thumb;
	return run > 0 ? ((clientX - rect.left - thumb / 2) / run) * SLIDER_MAX : null;
}

function follow(ed: EditorInstance, input: HTMLInputElement, zoomTo: (pct: number) => void): void {
	let held: number | null = null;
	const drag = (e: PointerEvent): void => {
		const place = placeAt(ed, input, e.clientX);
		if (place !== null) zoomTo(sliderToZoom(snapSlider(place)));
	};
	const release = (): void => {
		held = null;
	};
	ed.listen(input, "pointerdown", (e) => {
		e.preventDefault();
		if (e.button !== 0) return;
		held = e.pointerId;
		input.setPointerCapture(e.pointerId);
		drag(e);
	});
	ed.listen(input, "pointermove", (e) => {
		if (held === e.pointerId) drag(e);
	});
	ed.listen(input, "pointerup", release);
	ed.listen(input, "pointercancel", release);
	ed.listen(input, "lostpointercapture", release);
}

export function buildZoomSlider(ed: EditorInstance, zoomTo: (pct: number) => void): ZoomSlider {
	const name = ed.t("縮放拉桿（中間是 100%）");
	const attrs = { type: "range", min: "0", max: String(SLIDER_MAX), step: "1", title: name, "aria-label": name };
	const input = h(ed.doc, "input", { cls: "dje-vb-range", role: "zoom-slider", attrs });
	follow(ed, input, zoomTo);
	ed.listen(input, "keydown", (e) => {
		const dir = ARROWS.get(e.key);
		if (!dir || e.metaKey || e.ctrlKey || e.altKey) return;
		e.preventDefault();
		zoomTo(stepZoom(ed.viewState.pct, dir));
	});
	/* Home, End and the Page keys move the thumb natively. */
	ed.listen(input, "input", () => zoomTo(sliderToZoom(Number(input.value))));
	return { box: h(ed.doc, "span", { cls: "dje-vb-slider" }, [input]), input };
}

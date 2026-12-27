/* The view of the slide (K30): zoom, fit width, fit height, zoom with Ctrl and the wheel, and keeping
 * a fit when the window changes.
 *
 * The zoom is a view setting, not part of the deck: it takes no undo step and writes nothing. Typing a
 * percentage, the fit buttons and Ctrl plus the wheel (a trackpad pinch arrives as the same event) all
 * go through setZoom(), which also says what the view then follows:
 *   "initial"  the zoom the editor was mounted with, the slide flush with the corner (nothing follows)
 *   "manual"   a zoom chosen by hand: the slide stays centred when the window changes, the zoom stays
 *   "fitW"     fit width: when the window changes the zoom is worked out again and the slide centred
 *   "fitH"     the same for the height
 *   "page"     how a tab opens a deck (openView), and what the Fit page button goes back to (K57): the
 *              whole slide, the smaller of the two fits and never over 100%, followed like a fit until the
 *              person chooses something else
 * The reference only works a fit out once; following the window is added here. The editor watches its
 * own scroll area with a ResizeObserver (made from its root's window, never a global).
 *
 * Centring: a slide smaller than the area gets the same margin on both sides, at least 16 pixels; the
 * scroll content is as large as the slide plus those margins, so a larger slide is centred by
 * scrolling half of what does not fit. */
import { centerScroll, clampZoom, fitPercent, roundZoom, stageMargin, wheelZoom } from "../core/model/view";
import { h } from "./dom";
import type { EditorInstance } from "./instance";
import { applyStage } from "./layout";
import { closeMenu } from "./menu-box";
import { isElement } from "./realm";
import { buildZoomSlider, showSlider } from "./zoom-slider";

export type ViewMode = "initial" | "manual" | "fitW" | "fitH" | "page";

/** A view the person chose, for a tab to hand to the next editor it mounts on the same file. */
export interface ChosenView {
	mode: "manual" | "fitW" | "fitH";
	/** In percent. */
	pct: number;
}

export interface ViewState {
	mode: ViewMode;
	/** The zoom in percent, not rounded (a pinch adds up small steps). */
	pct: number;
	/** The size of the scroll area when the view was last placed: a resize that leaves it as it was is a
	 *  consequence of the placing itself (scroll bars) and is not acted on. */
	area: { w: number; h: number };
	/** Where the slide's corner is in the scroll content (24 while the view is the initial one). */
	margin: { x: number; y: number };
	input: HTMLInputElement | null;
	slider: HTMLInputElement | null;
	watch: ResizeObserver | null;
}

export const newViewState = (zoom: number): ViewState => ({ mode: "initial", pct: zoom * 100, area: { w: 0, h: 0 }, margin: { x: 24, y: 24 }, input: null, slider: null, watch: null });

/** Fitting an area smaller than this is left alone (as in the reference: it would only give a nonsense zoom). */
const MIN_FIT_W = 200;
const MIN_FIT_H = 160;
/** Placing again is worked out up to this many times: a scroll bar that the placing brings or takes away
 *  changes the area, and with it the zoom of a fit. */
const SETTLE = 4;

const areaOf = (ed: EditorInstance): { w: number; h: number } => ({ w: ed.layout.scroll.clientWidth, h: ed.layout.scroll.clientHeight });

/** Draws the slide at the zoom and mode of the view: the margins that centre it, or none while the view is
 *  still the one the editor started with. Called for every draw of the page, and after a change of zoom. */
export function applyView(ed: EditorInstance): void {
	const { stage } = ed.deck;
	const v = ed.viewState;
	if (v.mode === "initial") {
		applyStage(ed.layout, stage.w, stage.h, ed.zoom);
		return;
	}
	const area = areaOf(ed);
	v.margin = { x: stageMargin(area.w, stage.w * ed.zoom), y: stageMargin(area.h, stage.h * ed.zoom) };
	applyStage(ed.layout, stage.w, stage.h, ed.zoom, v.margin);
}

/** The zoom in the two controls that show it: the box and the slider. */
function showZoom(ed: EditorInstance): void {
	const { input, slider, pct } = ed.viewState;
	if (input) input.value = String(Math.round(pct));
	if (slider) showSlider(slider, pct);
}

/** Scrolls so that the slide is in the middle of the area, on the axes where it does not fit. */
function centerView(ed: EditorInstance): void {
	const sc = ed.layout.scroll;
	const { w, h: height } = areaOf(ed);
	const { stage } = ed.deck;
	const m = ed.viewState.margin;
	sc.scrollLeft = centerScroll(stage.w * ed.zoom + 2 * m.x, w);
	sc.scrollTop = centerScroll(stage.h * ed.zoom + 2 * m.y, height);
}

/** Sets the zoom (percent, not rounded) and the mode and draws the slide. With `anchor` the point of the
 *  slide that is in the middle of the area stays there. */
function setZoom(ed: EditorInstance, pct: number, mode: ViewMode, anchor = false): void {
	const v = ed.viewState;
	const sc = ed.layout.scroll;
	const { stage } = ed.deck;
	const from = { fx: (sc.scrollLeft + sc.clientWidth / 2 - v.margin.x) / (stage.w * ed.zoom), fy: (sc.scrollTop + sc.clientHeight / 2 - v.margin.y) / (stage.h * ed.zoom) };
	v.mode = mode;
	v.pct = clampZoom(pct);
	ed.zoom = v.pct / 100;
	applyView(ed);
	showZoom(ed);
	if (anchor) {
		sc.scrollLeft = Math.max(0, v.margin.x + from.fx * stage.w * ed.zoom - sc.clientWidth / 2);
		sc.scrollTop = Math.max(0, v.margin.y + from.fy * stage.h * ed.zoom - sc.clientHeight / 2);
	}
	v.area = areaOf(ed);
}

/** The zoom of a fit in an area; "page" is the whole slide, not enlarged. */
function fitOf(mode: "fitW" | "fitH" | "page", area: { w: number; h: number }, stage: { w: number; h: number }): number {
	const w = fitPercent(area.w, stage.w);
	const height = fitPercent(area.h, stage.h);
	if (mode === "page") return Math.min(w, height, 100);
	return mode === "fitW" ? w : height;
}

/** Works the zoom out for the fit the view is following, places the slide and centres it. */
function refit(ed: EditorInstance): void {
	const v = ed.viewState;
	if (v.mode === "initial" || v.mode === "manual") return;
	const { stage } = ed.deck;
	for (let i = 0; i < SETTLE; i++) {
		const before = areaOf(ed);
		setZoom(ed, roundZoom(fitOf(v.mode, before, stage)) ?? v.pct, v.mode);
		const after = areaOf(ed);
		if (after.w === before.w && after.h === before.h) break;
	}
	centerView(ed);
}

/** The fit buttons; "page" needs room in both directions. */
function fit(ed: EditorInstance, mode: "fitW" | "fitH" | "page"): void {
	const a = areaOf(ed);
	if ((mode !== "fitH" && a.w < MIN_FIT_W) || (mode !== "fitW" && a.h < MIN_FIT_H)) return;
	ed.viewState.mode = mode;
	refit(ed);
}

/** What the zoom box commits: a whole percent in range; anything else puts the old zoom back. */
function typedZoom(ed: EditorInstance, input: HTMLInputElement): void {
	const pct = roundZoom(input.value.trim() === "" ? Number.NaN : Number(input.value));
	if (pct === null) {
		showZoom(ed);
		return;
	}
	setZoom(ed, pct, "manual", true);
}

/** The window or the tab changed size. */
function areaChanged(ed: EditorInstance): void {
	if (ed.isDestroyed()) return;
	const v = ed.viewState;
	if (v.mode === "initial") return;
	const a = areaOf(ed);
	if (a.w === v.area.w && a.h === v.area.h) return;
	/* A tab in the background has no size: there is nothing to fit to, and the view is left as it was. */
	if (a.w === 0 || a.h === 0) return;
	if (v.mode === "manual") setZoom(ed, v.pct, "manual");
	else refit(ed);
	v.area = areaOf(ed);
}

/** The view the person chose in this editor; null while it is still the one it started with. */
export function chosenView(ed: EditorInstance): ChosenView | null {
	const { mode, pct } = ed.viewState;
	return mode === "initial" || mode === "page" ? null : { mode, pct };
}

/** Puts a newly mounted editor on the view a tab wants: the one the person had chosen on this file,
 *  else the whole slide. A tab without a size yet (in the background) is placed when it gets one. */
export function openView(ed: EditorInstance, chosen: ChosenView | null): void {
	const v = ed.viewState;
	v.mode = chosen?.mode ?? "page";
	v.pct = chosen?.pct ?? v.pct;
	v.area = { w: 0, h: 0 };
	ed.zoom = v.pct / 100;
	applyView(ed);
	showZoom(ed);
	areaChanged(ed);
}

function wheel(ed: EditorInstance, e: WheelEvent): void {
	if (!e.ctrlKey) return;
	e.preventDefault();
	setZoom(ed, wheelZoom(ed.viewState.pct, e.deltaY), "manual", true);
}

function barButton(ed: EditorInstance, role: string, text: string, title: string): HTMLElement {
	const label = ed.t(title);
	return h(ed.doc, "button", { cls: "dje-vb", role, text: ed.t(text), attrs: { type: "button", title: label, "aria-label": label } });
}

/** Builds the zoom controls into the floating bar and starts watching the scroll area. */
export function attachView(ed: EditorInstance): void {
	const v = ed.viewState;
	const page = barButton(ed, "fit-page", "整頁", "整頁：整張投影片都看得到，最大 100%");
	const fitW = barButton(ed, "fit-width", "適寬", "適寬：投影片寬度填滿畫布，上下可能要捲動");
	const fitH = barButton(ed, "fit-height", "適高", "適高：投影片高度填滿畫布，左右可能要捲動");
	const input = h(ed.doc, "input", { cls: "dje-vb-zoom", role: "zoom-input", attrs: { type: "number", min: "10", max: "300", step: "1", title: ed.t("縮放 %"), "aria-label": ed.t("縮放 %") } });
	v.input = input;
	const slider = buildZoomSlider(ed, (pct) => setZoom(ed, Math.round(pct), "manual", true));
	v.slider = slider.input;
	showZoom(ed);
	ed.layout.viewbar.append(page, fitW, fitH, slider.box, input, h(ed.doc, "span", { cls: "dje-vb-unit", text: "%" }));
	ed.listen(page, "click", () => fit(ed, "page"));
	ed.listen(fitW, "click", () => fit(ed, "fitW"));
	ed.listen(fitH, "click", () => fit(ed, "fitH"));
	ed.listen(input, "change", () => typedZoom(ed, input));
	/* A button or the slider must not take the focus: the text or the selection being worked on keeps it. */
	ed.listen(ed.layout.viewbar, "mousedown", (e) => {
		if (isElement(e.target) && e.target.closest("button, input[type=range]")) e.preventDefault();
	});
	ed.listen(ed.layout.scroll, "wheel", (e) => wheel(ed, e), { passive: false });
	watchArea(ed);
}

/** Watches the scroll area with an observer of the window the editor is in; called again when the
 *  tab moved to another window, whose layout the old window's observer does not report. */
export function watchArea(ed: EditorInstance): void {
	const v = ed.viewState;
	v.watch?.disconnect();
	const Observer = ed.win.ResizeObserver as typeof ResizeObserver | undefined;
	if (typeof Observer !== "function") return;
	v.watch = new Observer(() => {
		closeMenu(ed); // also when another tab is shown: this one then has no size
		areaChanged(ed);
	});
	v.watch.observe(ed.layout.scroll);
}

/** Stops watching the scroll area. */
export function destroyView(ed: EditorInstance): void {
	ed.viewState.watch?.disconnect();
	ed.viewState.watch = null;
	ed.viewState.input = null;
	ed.viewState.slider = null;
}

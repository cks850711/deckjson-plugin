/* Rules of the view zoom and of where the slide sits in its scroll area (K30), free of the DOM. The
 * zoom is a percentage from 10 to 300. "Fit" leaves 16 pixels on each side of the slide; a slide
 * smaller than the area is centred by margins, a larger one by scrolling. */

export const ZOOM_MIN = 10;
export const ZOOM_MAX = 300;
/** Space left on each side of the slide by a fit, and the least margin the slide has around it. */
export const FIT_MARGIN = 16;
/** How fast the wheel zooms: the zoom is multiplied by exp(-deltaY * WHEEL_RATE). A mouse wheel step
 *  (deltaY 100) changes it by about a quarter, a trackpad pinch (a few units a event) by a little. */
const WHEEL_RATE = 0.0025;

/** A zoom limited to the allowed range, not rounded. */
export const clampZoom = (pct: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, pct));

/** The zoom a person typed as a whole percent in range; null when it is not a number. */
export function roundZoom(pct: number): number | null {
	return Number.isFinite(pct) ? clampZoom(Math.round(pct)) : null;
}

/* The zoom slider (K49): places 0 to 200, 100% at place 100. The range is not even around 100%
 * (10 to 300), so each half has a scale of its own, logarithmic: equal moves, equal ratios. */
export const SLIDER_MAX = 200;
const SLIDER_MID = SLIDER_MAX / 2;
/** Places on either side of the middle from which a drag catches on 100%. */
const SLIDER_CATCH = 5;
/** What an arrow key changes: to the next multiple of this many percent. */
const ZOOM_STEP = 5;

/** The zoom at a place of the slider, not rounded. */
export function sliderToZoom(place: number): number {
	const at = Math.min(SLIDER_MAX, Math.max(0, place)) - SLIDER_MID;
	const end = at < 0 ? ZOOM_MIN : ZOOM_MAX;
	return 100 * (end / 100) ** (Math.abs(at) / SLIDER_MID);
}

/** The place of a zoom on the slider, not rounded. */
export function zoomToSlider(pct: number): number {
	const zoom = clampZoom(pct);
	const end = zoom < 100 ? ZOOM_MIN : ZOOM_MAX;
	const share = Math.log(zoom / 100) / Math.log(end / 100);
	return SLIDER_MID + (zoom < 100 ? -share : share) * SLIDER_MID;
}

/** A dragged place, caught by the middle when it is close to it. */
export const snapSlider = (place: number): number => (Math.abs(place - SLIDER_MID) <= SLIDER_CATCH ? SLIDER_MID : place);

/** The zoom one arrow key up (`dir` 1) or down (-1) from `pct`. */
export function stepZoom(pct: number, dir: 1 | -1): number {
	const steps = Math.round(pct) / ZOOM_STEP;
	return clampZoom((dir > 0 ? Math.floor(steps) + 1 : Math.ceil(steps) - 1) * ZOOM_STEP);
}

/** The percentage at which a slide of `stage` pixels leaves 16 pixels on each side of an area of
 *  `client` pixels, rounded down. May be below 10 or above 300 for the zoom limits to deal with. */
export const fitPercent = (client: number, stage: number): number => Math.floor(((client - 2 * FIT_MARGIN) / stage) * 100);

/** The margin on each side of a slide `content` pixels long in an area `client` pixels long: half of
 *  the room that is left, but never under 16. */
export const stageMargin = (client: number, content: number): number => Math.max(FIT_MARGIN, (client - content) / 2);

/** How far to scroll to centre a scrollable length of `outer` pixels in an area of `client`. */
export const centerScroll = (outer: number, client: number): number => Math.max(0, (outer - client) / 2);

/** The zoom after the wheel turned by `deltaY` (negative is up, which zooms in), not rounded: small
 *  steps of a pinch have to add up. */
export const wheelZoom = (pct: number, deltaY: number): number => clampZoom(pct * Math.exp(-deltaY * WHEEL_RATE));

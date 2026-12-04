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

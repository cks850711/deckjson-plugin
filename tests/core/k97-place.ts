/* Where a point of a custom geometry lies on the slide, worked out as the browser draws it: the path is scaled to the
 * element's size (as it is when the height is 0), mirrored about the element's center, then turned about it. */
export interface Placed {
	x: number;
	y: number;
	w: number;
	h: number;
	pathW?: number;
	pathH?: number;
	rot?: number;
	flipH?: boolean;
	flipV?: boolean;
}

export function slidePoint(el: Placed, px: number, py: number): [number, number] {
	let x = px * (el.w / (el.pathW ?? el.w)) - el.w / 2;
	let y = py * (el.h ? el.h / (el.pathH ?? el.h) : 1) - el.h / 2;
	if (el.flipH) x = -x;
	if (el.flipV) y = -y;
	const a = ((el.rot ?? 0) * Math.PI) / 180;
	return [el.x + el.w / 2 + x * Math.cos(a) - y * Math.sin(a), el.y + el.h / 2 + x * Math.sin(a) + y * Math.cos(a)];
}

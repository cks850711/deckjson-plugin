/* Stands in for the step that turns the slide's SVG into pixels (core/render/raster.ts rasterizeSvg):
 * happy-dom cannot decode an SVG picture or draw on a canvas, and the pixels are checked in a real
 * browser by the comparison, not here. The fake records what it was asked and hands back a small
 * file that says which call made it. This file must not import the editor: the mock factories of the
 * tests load it while the module that would import the real step is still being replaced. */
export interface RasterCall {
	svg: string;
	w: number;
	h: number;
	format: string;
	bg: string;
}

export const calls: RasterCall[] = [];
export const behavior: { gate: Promise<void> | null; fail: Error | null } = { gate: null, fail: null };

export function resetFake(): void {
	calls.length = 0;
	behavior.gate = null;
	behavior.fail = null;
}

export async function fakeRasterize(win: Window & typeof globalThis, svg: string, px: { w: number; h: number }, format: string, bg: string): Promise<Blob> {
	calls.push({ svg, w: px.w, h: px.h, format, bg });
	if (behavior.gate) await behavior.gate;
	if (behavior.fail) throw behavior.fail;
	return new win.Blob([`picture ${String(calls.length)} ${format}`], { type: format === "jpeg" ? "image/jpeg" : "image/png" });
}

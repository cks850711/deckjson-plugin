/* The grid of the canvas (K30), free of the DOM: its settings and what they may be, the units the size
 * is shown in, and the lines it is drawn with. The grid is a way of looking at the slide, not part of
 * the deck: it is never written to the file. */

export interface GridSettings {
	/** The grid is drawn. */
	on: boolean;
	/** Dragged elements snap to the grid lines (only while the grid is drawn). */
	snap: boolean;
	/** Size of one cell in slide pixels. */
	size: number;
	/** A fine solid line every `sub` cells. */
	sub: number;
	/** A thick solid line every `major` cells. */
	major: number;
	/** Six hex digits, upper case. */
	color: string;
}

/** Pixels in a millimetre: lengths are 1/96 inch. */
export const MM_PX = 96 / 25.4;
export const GRID_DEFAULTS: Readonly<GridSettings> = { on: false, snap: true, size: 5 * MM_PX, sub: 5, major: 10, color: "ADB5BD" };

/** What the reset button brings back: size, intervals and colour; the switches and the unit stay. */
export const GRID_RESET: Readonly<Pick<GridSettings, "size" | "sub" | "major" | "color">> = { size: GRID_DEFAULTS.size, sub: GRID_DEFAULTS.sub, major: GRID_DEFAULTS.major, color: GRID_DEFAULTS.color };

export const GRID_UNITS = { mm: MM_PX, px: 1, pt: 96 / 72, cm: 96 / 2.54 } as const;
export type GridUnit = keyof typeof GRID_UNITS;
export const isGridUnit = (v: unknown): v is GridUnit => typeof v === "string" && Object.prototype.hasOwnProperty.call(GRID_UNITS, v);

const SIZE_MIN = 1;
const SIZE_MAX = 800;
const INTERVAL_MAX = 200;

/** A whole number from 1 to 200; `previous` when `raw` is not a number or rounds to 0. */
export function clampInterval(raw: number, previous: number): number {
	const n = Math.round(raw);
	return Math.min(INTERVAL_MAX, Math.max(1, n || previous));
}

/** Settings from whatever was stored (a bad or missing value is replaced by its default). */
export function normGrid(raw: unknown): GridSettings {
	const d = GRID_DEFAULTS;
	if (!raw || typeof raw !== "object") return { ...d };
	const g = raw as Record<string, unknown>;
	const size = Number(g.size);
	return {
		on: !!g.on,
		snap: g.snap !== false,
		size: Number.isFinite(size) && size >= SIZE_MIN && size <= SIZE_MAX ? size : d.size,
		sub: clampInterval(Number(g.sub), d.sub),
		major: clampInterval(Number(g.major), d.major),
		color: typeof g.color === "string" && /^[0-9A-Fa-f]{6}$/.test(g.color) ? g.color.toUpperCase() : d.color,
	};
}

/** The distance snapping uses: the size while the grid is drawn and snapping is on, else 0. */
export const gridStep = (g: GridSettings): number => (g.on && g.snap && g.size > 0 ? g.size : 0);

/** A size typed in `unit` as slide pixels, kept from 1 to 800; null when it is zero or not a number. */
export function sizeFromUnit(value: number, unit: GridUnit): number | null {
	if (!(value > 0)) return null;
	return Math.min(SIZE_MAX, Math.max(SIZE_MIN, value * GRID_UNITS[unit]));
}

/** A size in pixels as shown in `unit`: at most three decimals. */
export const sizeInUnit = (px: number, unit: GridUnit): number => Number((px / GRID_UNITS[unit]).toFixed(3));

const round2 = (v: number): number => Math.round(v * 100) / 100;

/** The lines as three SVG path strings: dashed lines (every cell), fine solid lines (every `sub`th)
 *  and thick solid lines (every `major`th, which wins where it is also a fine one). */
export function gridPaths(w: number, h: number, g: GridSettings): [string, string, string] {
	const out: [string, string, string] = ["", "", ""];
	const step = Math.max(1, g.size);
	const kind = (i: number): 0 | 1 | 2 => (i % g.major === 0 ? 2 : i % g.sub === 0 ? 1 : 0);
	for (let i = 0; i * step <= w + 0.01; i++) out[kind(i)] += `M${String(round2(i * step))} 0V${String(h)}`;
	for (let i = 0; i * step <= h + 0.01; i++) out[kind(i)] += `M0 ${String(round2(i * step))}H${String(w)}`;
	return out;
}

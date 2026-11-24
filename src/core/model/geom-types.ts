/* Layout of the preset geometry table (./preset-geom) and the OOXML units it uses. Each preset is
 * [avLst, gdLst, ahLst, pathLst, rect], with trailing empty parts omitted:
 *
 *   avLst   [[name, default], ...]          adjust values and their defaults
 *   gdLst   [[name, op, arg...], ...]       guides, evaluated in order; later ones may use earlier ones
 *   ahLst   [[kind, ...], ...]              handles: "xy" or "p" (polar), see AhEntry
 *   pathLst [[cmds, w, h, fill, noStroke]]  sub-paths; w/h is the sub-path's own coordinate space
 *   rect    [l, t, r, b]                    text rectangle
 *
 * Commands: m move, l line, c cubic, q quadratic, a arc, z close. Arguments are numbers or guide
 * names. */

export type GeomArg = string | number;
export type AvEntry = [name: string, def: number];
export type GdEntry = [name: string, op: string, ...args: GeomArg[]];
/** [kind, gdA, minA, maxA, gdB, minB, maxB, posX, posY]. For "xy" axis A is x and axis B is y;
 *  for "p" axis A is the angle and axis B the radius. A gd of 0 means that axis is not bound. The
 *  min/max values bound the adjust value (and may be guide names), not the handle's position. */
export type AhEntry = [kind: string, ...rest: GeomArg[]];
export type PathCmd = [op: string, ...args: GeomArg[]];
/** `fill` is "" / 0 for normal, "none", or a shading mode (darken, lighten, ...). */
export type PathEntry = [cmds: PathCmd[], w?: number, h?: number, fill?: string | number, noStroke?: number];
export type PresetDef = [av?: AvEntry[], gd?: GdEntry[], ah?: AhEntry[], paths?: PathEntry[], rect?: GeomArg[]];
export type PresetTable = Readonly<Record<string, PresetDef>>;
/** Guide values by name. Created without a prototype so a guide name can never hit an inherited key. */
export type GeomVars = Record<string, number>;

/** OOXML angle unit: 1/60000 degree. */
export const OOX_DEG = 60000;
export const D2R = Math.PI / (180 * OOX_DEG);
/** Adjust values are per-100000 (100000 = 100%). */
export const OOX_PCT = 100000;
/** Absolute limit of an adjust value. Angle adjusts go up to 21599999 (a full turn), so it cannot be smaller. */
export const ADJ_LIMIT = 21600000;
/** Slider range (+-500%) used when a preset says +-2147483647 (unbounded). */
export const ADJ_OPEN = 500000;
export const ANG_FULL = 21600000;
export const normAng = (a: number): number => ((a % ANG_FULL) + ANG_FULL) % ANG_FULL;

/** One SVG sub-path of a shape. */
export interface ShapePath {
	d: string;
	/** "" for the shape's fill, "none", or a shading mode. */
	fill: string;
	noStroke: boolean;
	rule?: "evenodd";
}

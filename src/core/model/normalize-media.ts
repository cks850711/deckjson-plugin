/* Normalizers for custom geometry points, image crops and videos. */
import { CROP_MAX } from "./constants";
import { DeckError } from "./errors";
import { ANG_FULL, normAng } from "./geom-types";
import { isMediaName } from "./media-name";
import { isObj, num, str, text, type Rec } from "./util";

/* Point limit of a custom shape: longer lists are cut so the XML stays sane (PowerPoint struggles
   with shapes of thousands of points). AI writes coordinates easily and also writes thousands of
   points, out-of-range values and invented curve types; all of it is clamped or dropped on load
   rather than failing at export. */
export const CUST_MAX_PTS = 400;

/* pw/ph is the path coordinate space (el.pathW/pathH), not the element size. Coordinates may lie
   in [-pw, 2pw], not only inside the box: OOXML allows custGeom coordinates outside the path box
   (callout tails and bracePair rely on it, and the canvas SVG is overflow: visible). Clamping into
   [0, pw] broke 23 shapes when converting presets to custGeom (heart's control points reach half a
   box width outside). One box of slack still stops wild hand-edited values. */
function normCurve(c: Rec, cx: (v: unknown) => number, cy: (v: unknown) => number): Rec | null {
	const fin = (keys: string[]): boolean => keys.every((k) => isFinite(num(c[k])));
	if (c.type === "cubic" && fin(["x1", "y1", "x2", "y2"])) return { type: "cubic", x1: cx(c.x1), y1: cy(c.y1), x2: cx(c.x2), y2: cy(c.y2) };
	if (c.type === "quadratic" && fin(["x1", "y1"])) return { type: "quadratic", x1: cx(c.x1), y1: cy(c.y1) };
	if (c.type === "arc" && fin(["wR", "hR", "stAng", "swAng"]))
		// Angles in OOXML units (1/60000 degree, 21600000 = full turn). The sweep is clamped to one
		// turn because the export library cannot express more.
		return {
			type: "arc",
			wR: Math.abs(num(c.wR)),
			hR: Math.abs(num(c.hR)),
			stAng: normAng(Math.round(num(c.stAng))),
			swAng: Math.max(-ANG_FULL, Math.min(ANG_FULL, Math.round(num(c.swAng)))),
		};
	return null; // any other curve type is a straight line (whitelist)
}

export function normPoints(pts: unknown, pw: number, ph: number): Rec[] {
	if (!Array.isArray(pts)) return [];
	const W = pw || 1;
	const H = ph || 1;
	const cx = (v: unknown): number => Math.max(-W, Math.min(2 * W, num(v) || 0));
	const cy = (v: unknown): number => Math.max(-H, Math.min(2 * H, num(v) || 0));
	const out: Rec[] = [];
	for (const raw of (pts as unknown[]).slice(0, CUST_MAX_PTS)) {
		if (!isObj(raw)) continue;
		if (raw.close) {
			out.push({ close: true });
			continue;
		}
		if (!isFinite(num(raw.x)) || !isFinite(num(raw.y))) continue;
		const p: Rec = { x: cx(raw.x), y: cy(raw.y) };
		if (isObj(raw.curve)) {
			const c = normCurve(raw.curve, cx, cy);
			if (c) p.curve = c;
		}
		if (raw.moveTo) p.moveTo = true;
		out.push(p);
	}
	// The first point must be a moveTo, or the OOXML path has no start.
	const first = out.find((p) => !p.close);
	if (first) first.moveTo = true;
	return out;
}

/* Hand-edited or AI crops bring negative values, sides summing past 1 and non-numbers. Those make
   the image geometry compute an infinite width and make PowerPoint ask to repair (srcRect l+r must
   stay under 100%). Values are clamped rather than the crop dropped, to keep the composition. */
export function normCrop(el: Rec): void {
	const c = el.crop;
	if (!isObj(c)) {
		delete el.crop;
		return;
	}
	// Negative is legal (padding) within [-CROP_MAX, .95]; non-numbers become 0.
	const g = (k: string): number => {
		const n = num(c[k]);
		return isFinite(n) ? Math.max(-CROP_MAX, Math.min(0.95, n)) : 0;
	};
	/* The visible span 1 - a - z on each axis must stay within [.05, CROP_MAX]: narrower blows up
	   the drawn width, wider is endless padding. Both sides scale together to keep the bias. */
	const fix = (a: number, z: number): [number, number] => {
		const sum = a + z;
		if (Math.abs(sum) < 1e-9) return [a, z];
		const span = 1 - sum;
		if (span < 0.05) {
			const s = 0.95 / sum;
			return [a * s, z * s];
		}
		if (span > CROP_MAX) {
			const s = (1 - CROP_MAX) / sum;
			return [a * s, z * s];
		}
		return [a, z];
	};
	const [l, r] = fix(g("l"), g("r"));
	const [t, b] = fix(g("t"), g("b"));
	const r5 = (n: number): number => +n.toFixed(5);
	if (Math.abs(l) + Math.abs(t) + Math.abs(r) + Math.abs(b) < 1e-6) delete el.crop;
	else el.crop = { l: r5(l), t: r5(t), r: r5(r), b: r5(b) };
}

/** YouTube URL -> embed form, which PowerPoint's online video needs. Accepts watch?v=, youtu.be/,
 *  /embed/, /shorts/ and a bare 11-character id. */
export function ytEmbed(u: unknown): string | null {
	const s = text(u).trim();
	if (!s) return null;
	const pats = [/[?&]v=([A-Za-z0-9_-]{6,})/, /youtu\.be\/([A-Za-z0-9_-]{6,})/, /\/embed\/([A-Za-z0-9_-]{6,})/, /\/shorts\/([A-Za-z0-9_-]{6,})/];
	let id: string | null = null;
	for (const re of pats) {
		const m = re.exec(s);
		if (m && m[1]) {
			id = m[1];
			break;
		}
	}
	if (!id && /^[A-Za-z0-9_-]{11}$/.test(s)) id = s;
	return id ? `https://www.youtube.com/embed/${id}` : null;
}

/* An asset reference inside a container (hash.ext). Opening such a value outside its container
   would silently lose an image, so it is an error. Normally unreachable: assets are inlined as
   data URLs before normalization. */
export const looksLikeAssetRef = (v: string): boolean => /^[0-9a-f]{16}(-\d+)?\.[a-z0-9]{2,5}$/i.test(v);

/* Video. Hard rule: media bytes never go into the JSON, so src.data / src.path are dropped (AI and
   hand edits like to add them). `media` is the name of the video's file in the container and stays
   beside src, whose four fields are all the reference app keeps of it. */
export function normVideo(el: Rec, defaultName: string): void {
	el.mode = el.mode === "online" ? "online" : "local";
	const id = str(el.id);
	if (el.mode === "online") {
		const em = ytEmbed(el.embed);
		if (!em) throw new DeckError("videoEmbed", id);
		el.embed = em;
		delete el.src;
		delete el.media;
	} else {
		const s = isObj(el.src) ? el.src : {};
		el.src = {
			name: str(s.name || defaultName).slice(0, 120),
			durationSec: Math.max(0, Math.round(num(s.durationSec)) || 0),
			natW: Math.max(0, Math.round(num(s.natW)) || 0),
			natH: Math.max(0, Math.round(num(s.natH)) || 0),
		};
		delete el.embed;
		if (!isMediaName(el.media)) delete el.media;
	}
	if (typeof el.cover === "string" && looksLikeAssetRef(el.cover)) throw new DeckError("videoAssetRef", id, el.cover);
	// Kept as written, like a page bgImage; the renderer only loads data:image/ URLs
	if (typeof el.cover !== "string") delete el.cover;
}

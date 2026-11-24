/* Small helpers shared by the deck model. Deck JSON comes from files and from AI output, so every
 * reader here takes `unknown` and coerces the way the original JavaScript did (`+v`, `String(v)`,
 * truthiness); the coercions are kept on purpose so that normalized output stays identical. */

/** A JSON object as read from a deck file, before or during normalization. */
export type Rec = Record<string, unknown>;

/** `typeof v === "object"` and not null. Arrays pass too, matching the checks this model was ported from. */
export function isObj(v: unknown): v is Rec {
	return typeof v === "object" && v !== null;
}

/** A plain object (not an array). */
export function isRec(v: unknown): v is Rec {
	return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Same result as unary `+v` for anything JSON can hold. */
export function num(v: unknown): number {
	return Number(v);
}

/** Same result as `String(v)` for anything JSON can hold. */
export function str(v: unknown): string {
	return String(v);
}

/** `String(v == null ? "" : v)`: the common "text or empty" read. */
export function text(v: unknown): string {
	return v === null || v === undefined ? "" : str(v);
}

/** Own-property lookup. Deck strings such as "constructor" or "__proto__" must never resolve to
 *  something inherited from `Object.prototype`, so every table lookup keyed by deck data goes
 *  through here (or through a Map). */
export function own<T>(table: Readonly<Record<string, T>>, key: unknown): T | undefined {
	if (typeof key !== "string" && typeof key !== "number") return undefined;
	const k = String(key);
	return Object.prototype.hasOwnProperty.call(table, k) ? table[k] : undefined;
}

/** True when `key` is an own key of `table`. */
export function hasOwn(table: object, key: unknown): boolean {
	if (typeof key !== "string" && typeof key !== "number") return false;
	return Object.prototype.hasOwnProperty.call(table, String(key));
}

/** Sets an own data property even when the key is "__proto__" (plain assignment would change the
 *  object's prototype instead). */
export function setOwn(obj: Rec, key: string, value: unknown): void {
	Object.defineProperty(obj, key, { value, writable: true, enumerable: true, configurable: true });
}

/** Deep copy of JSON-shaped data. Normalization works on this copy so the caller's deck is never
 *  mutated. Keys are copied as own properties, including "__proto__". Non-JSON leaves (functions,
 *  class instances) are copied by reference. */
export function cloneJson<T>(v: T): T {
	return cloneValue(v) as T;
}

function cloneValue(v: unknown): unknown {
	if (Array.isArray(v)) return v.map(cloneValue);
	if (!isObj(v)) return v;
	const proto: unknown = Object.getPrototypeOf(v);
	if (proto !== Object.prototype && proto !== null) return v;
	const out: Rec = {};
	for (const k of Object.keys(v)) setOwn(out, k, cloneValue(v[k]));
	return out;
}

/** Bare 6-digit upper-case hex color, or null. Accepts an optional leading "#". */
export function hex6(v: unknown): string | null {
	const s = text(v).replace("#", "").toUpperCase();
	return /^[0-9A-F]{6}$/.test(s) ? s : null;
}

/** Clamps `+v` into `[lo, hi]`; non-finite input gives `def`. */
export function clampN(v: unknown, lo: number, hi: number, def: number): number {
	const n = num(v);
	return isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def;
}

/** Default id generator: prefix, a dash, six random base-36 digits and the last four of the time. */
export function randomId(prefix: string): string {
	return `${prefix || "e"}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}

/** Deletes `key` when `keep` is false; otherwise sets it to `value`. */
export function setOrDelete(obj: Rec, key: string, keep: boolean, value: unknown): void {
	if (keep) obj[key] = value;
	else delete obj[key];
}

/** Flag fields are stored as `true` or not at all. */
export function flag(obj: Rec, key: string): void {
	setOrDelete(obj, key, !!obj[key], true);
}

/** Elements of an array, or an empty list for anything else. */
export function arr(v: unknown): unknown[] {
	return Array.isArray(v) ? v : [];
}

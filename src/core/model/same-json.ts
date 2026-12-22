/* Whether two values would give the same text in JSON.stringify(), without building either text.
 *
 * A deck turned into one string can be longer than the longest string V8 builds (536,870,888
 * characters): every use of a picture writes it out again, so a 10 MiB file whose one 10 MiB picture
 * is on 39 pages is already over. Walking both values side by side has no such ceiling, and costs
 * little for pictures: copies of a deck share their strings, which compare by identity.
 *
 * Rejected: replacing long strings with ids or hashes before stringifying. A table of ids keeps every
 * version of every long text alive for as long as the tab, and a hash can call a change "the same".
 *
 * The rules are those of JSON, key order included: a member holding undefined or a function is not
 * there, in a list it counts as null, and so does a number that is not finite. */

function asJson(v: unknown): unknown {
	const own: unknown = typeof v === "object" && v !== null && "toJSON" in v && typeof v.toJSON === "function" ? (v as { toJSON(): unknown }).toJSON() : v;
	if (typeof own === "number") return Number.isFinite(own) ? own : null;
	return typeof own === "function" || typeof own === "symbol" ? undefined : own;
}

function sameList(a: readonly unknown[], b: readonly unknown[]): boolean {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (!sameJson(a[i] ?? null, b[i] ?? null)) return false;
	return true;
}

/** The members JSON.stringify() would write, in its order. */
const members = (o: object): [string, unknown][] => Object.entries(o).filter(([, v]) => asJson(v) !== undefined);

function sameMembers(a: object, b: object): boolean {
	const x = members(a);
	const y = members(b);
	if (x.length !== y.length) return false;
	return x.every(([key, value], i) => y[i]?.[0] === key && sameJson(value, y[i][1]));
}

export function sameJson(a: unknown, b: unknown): boolean {
	const x = asJson(a);
	const y = asJson(b);
	if (x === y) return true;
	if (typeof x !== "object" || typeof y !== "object" || x === null || y === null) return false;
	if (Array.isArray(x) || Array.isArray(y)) return Array.isArray(x) && Array.isArray(y) && sameList(x, y);
	return sameMembers(x, y);
}

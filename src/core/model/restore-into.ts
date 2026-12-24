/* Putting a value back to an earlier state without replacing it, for a deck that other code holds parts of. */
import { cloneJson } from "./util";

type Tree = Record<string, unknown>;

const isTree = (v: unknown): v is Tree => typeof v === "object" && v !== null;

/** Makes `target` equal to `from`, keeping its objects and lists where `from` has one at the same place. Nothing of
 *  `from` ends up in `target`: what is missing there is copied. */
export function restoreInto(target: object, from: object): void {
	const to = target as Tree;
	const source = from as Tree;
	if (Array.isArray(target) && Array.isArray(from)) target.length = from.length;
	const keys = new Set(Object.keys(source));
	for (const k of Object.keys(to)) if (!keys.has(k)) Reflect.deleteProperty(to, k);
	for (const k of keys) {
		const now = to[k];
		const was = source[k];
		if (now === was) continue;
		if (isTree(now) && isTree(was) && Array.isArray(now) === Array.isArray(was)) restoreInto(now, was);
		else to[k] = isTree(was) ? cloneJson(was) : was;
	}
}

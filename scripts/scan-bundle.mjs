/* Reads the shipped main.js the way Obsidian's community scanner does and stops the build on what
 * it reports as an error. The scanner looks at the bundle, library code included, so a pattern in
 * a dependency counts as much as one in src/. Each rule below is something the scanner has been
 * seen to flag or that the review guidelines forbid outright:
 *
 *   - a <script> element created from code (the scanner counts the call, not what is done with it)
 *   - the Function constructor and eval, which run strings
 *   - setTimeout / setInterval given a string, which is eval by another name
 *   - TypeScript's ES5 helpers (__awaiter, __generator, ...): a scorecard line seen on other plugins,
 *     it means the code was compiled down to ES5 (this one targets ES2018)
 *   - require() of anything but the host (Node built-ins would fail on mobile)
 *
 * `residual` counts patterns that are in the bundle on purpose or cannot be removed (a library's
 * Internet Explorer branch that is never reached); they are listed so a change in the number is
 * seen, not because they fail. Exported for esbuild.config.mjs and tests/review/bundle-scan.test.ts.
 */
const HOST_MODULES = new Set(["obsidian", "electron"]);

const RULES = [
	{ name: "dynamic <script> element", pattern: /createElement\(\s*["'`]script["'`]\s*\)/g },
	{ name: "Function constructor", pattern: /(?:^|[^\w$.])new\s+Function\s*\(|(?:^|[^\w$.])Function\s*\(/g },
	{ name: "eval", pattern: /(?:^|[^\w$.])eval\s*\(/g },
	{ name: "timer given a string", pattern: /\bset(?:Timeout|Interval)\(\s*["'`]/g },
	{ name: "TypeScript ES5 helper", pattern: /\b__(?:awaiter|generator|extends|assign|spreadArray|values|read|decorate|rest)\b/g },
];

const RESIDUAL = [
	{ name: "document.write", pattern: /document\.write\(/g },
	{ name: "XMLHttpRequest", pattern: /XMLHttpRequest/g },
	{ name: "innerHTML", pattern: /\binnerHTML\b/g },
];

const count = (text, pattern) => (text.match(pattern) ?? []).length;

/** @param {string} text the contents of main.js */
export function scanBundle(text) {
	const errors = [];
	for (const rule of RULES) {
		const n = count(text, rule.pattern);
		if (n) errors.push(`${n} x ${rule.name}`);
	}
	for (const m of text.matchAll(/(?:^|[^\w$.])require\(\s*["'`]([^"'`]+)["'`]\s*\)/g)) {
		const id = m[1] ?? "";
		if (!HOST_MODULES.has(id)) errors.push(`require("${id}") (only the host modules ${[...HOST_MODULES].join(", ")} may be required)`);
	}
	const residual = Object.fromEntries(RESIDUAL.map((r) => [r.name, count(text, r.pattern)]));
	return { errors, residual };
}

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { EN } from "../../src/editor/i18n/en";

/* I18N coverage. The editor's strings are keyed by their Chinese source text, so a Chinese string
 * with no key in EN shows up untranslated in the English interface.
 *
 * What is scanned: every plain string literal and no-substitution template literal that contains
 * a Chinese character, in the code (not comments) of src/editor/*.ts. That is a superset of the
 * literals passed straight to the translator (`t("...")`), because most labels reach it through
 * tables and option lists (`["x", "label"]`) and are translated later.
 *
 * Limits: a key assembled at run time (a template literal with `${}` or string concatenation) is
 * not seen, and neither are strings that are not in a literal. src/editor/i18n/ is skipped: the
 * shape names there are keyed by preset name (shapes-zh.ts and shapes-en.ts), not by Chinese text.
 * Literals that are never shown in the interface go in NOT_UI. */

const DIR = join(import.meta.dirname, "../../src/editor");
const CHINESE_CHAR = /[㐀-鿿]/; // ideographs only: a lone fullwidth plus or punctuation needs no translation
const NOT_UI = new Set(["0mW中永19"]); // env.ts: sample text for measuring font metrics

function chineseLiterals(): Map<string, string[]> {
	const found = new Map<string, string[]>();
	for (const file of readdirSync(DIR).filter((f) => f.endsWith(".ts")).sort()) {
		const src = ts.createSourceFile(file, readFileSync(join(DIR, file), "utf8"), ts.ScriptTarget.Latest, true);
		const visit = (n: ts.Node): void => {
			if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && CHINESE_CHAR.test(n.text) && !ts.isImportDeclaration(n.parent) && !NOT_UI.has(n.text)) {
				found.set(file, [...(found.get(file) ?? []), n.text]);
			}
			ts.forEachChild(n, visit);
		};
		visit(src);
	}
	return found;
}

describe("I18N editor strings have English entries", () => {
	it("I18N every Chinese string literal in src/editor has a key in EN", () => {
		const missing: string[] = [];
		for (const [file, strings] of chineseLiterals()) {
			for (const s of new Set(strings)) {
				if (!Object.prototype.hasOwnProperty.call(EN, s)) missing.push(`${file}: ${JSON.stringify(s)}`);
			}
		}
		expect(missing).toEqual([]);
	});

	it("I18N the scan finds the editor's strings (guards against scanning nothing)", () => {
		const all = [...chineseLiterals().values()].flat();
		expect(all.length).toBeGreaterThan(100);
		expect(all).toContain("＋欄");
	});

	it("I18N no English value contains a Chinese character", () => {
		const bad = Object.entries(EN).filter(([, v]) => CHINESE_CHAR.test(v)).map(([k, v]) => `${JSON.stringify(k)} -> ${JSON.stringify(v)}`);
		expect(bad).toEqual([]);
	});
});

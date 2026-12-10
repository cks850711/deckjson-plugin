import { describe, expect, it } from "vitest";
import { dialogStringsFor } from "../../src/shell/dialog-i18n";

// T03: the words of the four dialogs in the two interface languages. English cannot be checked by switching
// Obsidian's language in a test, so the two string tables are compared: every key in both, no English left
// over in the Chinese table and no Chinese in the English one.

const zh = dialogStringsFor("zh-TW") as unknown as Record<string, unknown>;
const en = dialogStringsFor("en") as unknown as Record<string, unknown>;
const cjk = /[㐀-鿿]/;

const DIALOG_KEYS = [
	"restoreBody", "restoreYes", "restoreNo",
	"externalBody", "externalKeep", "externalLoad",
	"leaveBody", "leaveSave", "leaveDiscard",
	"leftoverMissingBody", "leftoverStaleBody", "leftoverRecover", "leftoverOpen", "leftoverDiscard", "leftoverLater", "leftoverRecovered", "leftoverUnreadable",
];

/** Every text an entry can produce: a string as it is, a function called with sample arguments. */
function texts(v: unknown): string[] {
	if (typeof v === "string") return [v];
	if (typeof v !== "function") return [];
	const call = v as (...a: unknown[]) => unknown;
	return [call("deck", "Notes/deck.deck", true), call("deck", "Notes/deck.deck", false)].flatMap((out) => (Array.isArray(out) ? (out as string[]) : [String(out)]));
}

describe("T03 the string tables of the dialogs", () => {
	it("T03 both languages have the four dialogs' keys", () => {
		for (const key of DIALOG_KEYS) {
			expect(zh[key], `zh ${key}`).toBeDefined();
			expect(en[key], `en ${key}`).toBeDefined();
		}
	});

	it("T03 the two tables have exactly the same keys, of the same kind", () => {
		expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort());
		for (const key of Object.keys(zh)) expect(typeof en[key], key).toBe(typeof zh[key]);
	});

	it("T03 English is not the Chinese text: every text differs, English has no Chinese characters, Chinese has some", () => {
		for (const key of Object.keys(zh)) {
			if (key === "title") continue;
			const zhTexts = texts(zh[key]);
			const enTexts = texts(en[key]);
			expect(enTexts.length, key).toBe(zhTexts.length);
			zhTexts.forEach((z, i) => {
				const e = enTexts[i] as string;
				expect(e, `${key}[${String(i)}]`).not.toBe(z);
				expect(cjk.test(e), `en ${key}[${String(i)}]: ${e}`).toBe(false);
				expect(cjk.test(z), `zh ${key}[${String(i)}]: ${z}`).toBe(true);
			});
		}
	});

	it("T03 the choices of each dialog are told apart: no two buttons of one dialog share a label", () => {
		for (const t of [zh, en]) {
			for (const group of [["restoreYes", "restoreNo"], ["externalKeep", "externalLoad"], ["leaveSave", "leaveDiscard", "cancel"], ["leftoverRecover", "leftoverDiscard", "leftoverLater"], ["leftoverOpen", "leftoverDiscard", "leftoverLater"]]) {
				const labels = group.map((k) => t[k] as string);
				expect(new Set(labels).size).toBe(labels.length);
			}
		}
	});
});

import { describe, expect, it } from "vitest";
import { dialogStringsFor } from "../../src/shell/dialog-i18n";

// "Mod" is how Obsidian's code names Cmd on macOS and Ctrl elsewhere; no keyboard has such a key.

/** An older F09 test reads "Mod+S" in this one, so its wording is as it was. */
const PINNED = ["zh-TW copyStuckBody"];

/** Every text a dialog or notice can show in a language: the function entries are called with stand-ins. */
function texts(lang: string): [string, string][] {
	return Object.entries(dialogStringsFor(lang)).map(([key, v]: [string, unknown]) => {
		const said = typeof v === "function" ? (v as (...a: unknown[]) => unknown)("name", "other", true) : v;
		return [`${lang} ${key}`, Array.isArray(said) ? said.join("\n") : String(said)];
	});
}

describe("keys named in the dialogs and notices", () => {
	it("I02 are written as Cmd/Ctrl, never as Mod, in both languages", () => {
		const all = [...texts("zh-TW"), ...texts("en")];
		expect(all.filter(([, t]) => t.includes("Cmd/Ctrl+S")).length).toBeGreaterThanOrEqual(3);
		expect(all.filter(([at, t]) => t.includes("Mod+") && !PINNED.includes(at)).map(([at]) => at)).toEqual([]);
	});
});

import { describe, expect, it } from "vitest";
import { EDITOR_KEYS } from "../../src/shell/editor-keys";

describe("the keys the deck tab takes from Obsidian", () => {
	it("K22 Mod+C, Mod+X and Mod+V are not among them, so the browser sends copy, cut and paste events to the editor", () => {
		const taken = EDITOR_KEYS.map((b) => `${b.mods.slice().sort().join("+")}|${b.key.toLowerCase()}`);
		for (const k of ["c", "x", "v"]) {
			for (const mods of ["Mod", "Mod+Shift", "Ctrl", "Meta"]) expect(taken, `${mods}+${k}`).not.toContain(`${mods}|${k}`);
		}
	});
});

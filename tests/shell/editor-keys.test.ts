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

describe("the keys of the slide sorter", () => {
	/* Obsidian hands over only what is registered: in the program Cmd/Ctrl+A did nothing, while every editor test passed. */
	it("G01 Mod+A is handed to the editor, without Shift or Alt", () => {
		const taken = EDITOR_KEYS.filter((b) => b.key.toLowerCase() === "a").map((b) => b.mods);
		expect(taken).toEqual([["Mod"]]);
	});
});

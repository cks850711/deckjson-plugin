import { describe, expect, it } from "vitest";
import { exportFolderProblem, folderSegments, resolveExportFolder, type VaultPort } from "../../src/shell/export-folder";

// W16: Obsidian's guidelines ask for normalizePath() on every path the person types. This module cannot
// import Obsidian, so it does what that function does to a name: a no-break space is a space, and the
// name is in composed form. macOS stores "Ü" as two characters, so a typed one has to be put in the same
// form before it is looked for in the folder that is there.

const COMPOSED = "\u00dcbung"; // "Übung", one character for the umlaut letter
const DECOMPOSED = "U\u0308bung"; // the same word as macOS stores it
const port = (names: string[]): VaultPort => ({
	children: (folder) => (folder === "" ? names.map((name) => ({ name, folder: true })) : []),
	isEmptyFolder: () => true,
	createFolder: () => Promise.resolve(),
	removeFolder: () => Promise.resolve(),
	createFile: () => Promise.resolve(),
});

describe("W16 typed folder names are put in one form", () => {
	it("W16 a no-break space is an ordinary space, in the middle and at the ends", () => {
		expect(folderSegments("My\u00a0exports")).toEqual(["My exports"]);
		expect(folderSegments("\u00a0Exports\u00a0")).toEqual(["Exports"]);
	});
	it("W16 a name ending in a no-break space is the same problem as one ending in a space", () => {
		expect(exportFolderProblem("Exports/old\u00a0", ".obsidian")).toBeNull(); // trimmed like a space at the end of the whole text
		expect(exportFolderProblem("Exports\u00a0/old", ".obsidian")).toEqual({ code: "trailing" });
	});
	it("W16 the typed name is in composed form whichever form was typed", () => {
		expect(folderSegments(DECOMPOSED)).toEqual([COMPOSED]);
		expect(folderSegments(COMPOSED)).toEqual([COMPOSED]);
	});
	it("W16 a folder the vault lists in decomposed form is found by a name typed in composed form", async () => {
		const r = await resolveExportFolder(port([DECOMPOSED]), COMPOSED, ".obsidian");
		expect(r).toEqual({ ok: true, existing: DECOMPOSED, missing: [] });
	});
	it("W16 and the other way round", async () => {
		const r = await resolveExportFolder(port([COMPOSED]), DECOMPOSED, ".obsidian");
		expect(r).toEqual({ ok: true, existing: COMPOSED, missing: [] });
	});
	it("W16 a folder that differs only in case and in form is still that folder", async () => {
		const r = await resolveExportFolder(port(["\u00dcBUNG".normalize("NFD")]), "\u00fcbung", ".obsidian");
		expect(r).toEqual({ ok: true, existing: "\u00dcBUNG".normalize("NFD"), missing: [] });
	});
	it("W16 a name that is not there yet is made in composed form", async () => {
		const r = await resolveExportFolder(port([]), DECOMPOSED, ".obsidian");
		expect(r).toEqual({ ok: true, existing: "", missing: [COMPOSED] });
	});
});

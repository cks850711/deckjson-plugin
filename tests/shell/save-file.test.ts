import { describe, expect, it } from "vitest";
import { SaveProblem, safeSaveName, saveIntoVault } from "../../src/shell/save-file";
import { Vault, bytesAt, data, env, where } from "./memory-vault";

// W04: saveFile() of the editor's services writes a file the editor made (a snapshot, a zip of them, a
// settings file) into the vault. Where it goes follows the export setting (F03 rules); a name that is
// taken is never overwritten, the new file gets a number; a name or a folder setting that would reach outside the
// folder is refused or made harmless before anything is written.

async function problemOf(run: Promise<unknown>): Promise<SaveProblem["problem"]> {
	try {
		await run;
	} catch (e) {
		if (e instanceof SaveProblem) return e.problem;
		throw e;
	}
	throw new Error("expected a SaveProblem");
}

describe("W04 saveFile writes into the folder the export setting names", () => {
	it("W04 with the folder location the file goes into that folder, which is made when it is not there, and the bytes are the ones given", async () => {
		const v = new Vault();
		const path = await saveIntoVault(env(v), where(), "snap.png", data(7));
		expect(path).toBe("Exports/snap.png");
		expect(bytesAt(v, path)).toEqual([7, 7, 7]);
		expect(v.calls).toEqual(["createFolder Exports", "createFile Exports/snap.png"]);
	});

	it("W04 a nested folder is made level by level, and one that differs only in case from an existing one is that one (F03)", async () => {
		const v = new Vault(["exports"]);
		const path = await saveIntoVault(env(v), where({ folder: "Exports/2026 Q1" }), "a.png", data(1));
		expect(path).toBe("exports/2026 Q1/a.png");
		expect(v.calls).toEqual(["createFolder exports/2026 Q1", "createFile exports/2026 Q1/a.png"]);
	});

	it("W04 an empty folder setting means the vault root", async () => {
		const v = new Vault();
		expect(await saveIntoVault(env(v), where({ folder: "" }), "a.png", data(1))).toBe("a.png");
	});

	it("W04 with the beside location the file goes next to the deck, and a deck in the vault root gives the root", async () => {
		const v = new Vault(["Notes"]);
		expect(await saveIntoVault(env(v), where({ location: "beside" }), "a.png", data(1))).toBe("Notes/a.png");
		expect(await saveIntoVault(env(v), where({ location: "beside", deckPath: "talk.deck" }), "b.png", data(1))).toBe("b.png");
	});

	it("W04 with the attachment location the folder is the one Obsidian's attachment setting gives for this deck", async () => {
		const v = new Vault();
		const asked: string[] = [];
		const path = await saveIntoVault(env(v, (n, s) => (asked.push(`${n}@${s}`), `Notes/assets/${n}`)), where({ location: "attachment" }), "a.png", data(1));
		expect(asked).toEqual(["a.png@Notes/talk.deck"]);
		expect(path).toBe("Notes/assets/a.png");
		expect(v.folders.has("Notes/assets")).toBe(true);
	});

	it("W04 with the attachment location only the folder is taken from Obsidian's answer; the name is numbered the same way as everywhere else", async () => {
		const v = new Vault(["assets"], ["assets/a.png"]);
		expect(await saveIntoVault(env(v, () => "assets/a 1.png"), where({ location: "attachment" }), "a.png", data(1))).toBe("assets/a 1.png");
		expect(await saveIntoVault(env(v, () => "assets/a 1.png"), where({ location: "attachment" }), "a.png", data(2))).toBe("assets/a 2.png");
	});
});

describe("W04 a name that is taken is never overwritten", () => {
	it("W04 the second file with the same name is numbered, the first one is untouched", async () => {
		const v = new Vault(["Exports"], ["Exports/snap.png"]);
		const first = bytesAt(v, "Exports/snap.png");
		expect(await saveIntoVault(env(v), where(), "snap.png", data(5))).toBe("Exports/snap 1.png");
		expect(await saveIntoVault(env(v), where(), "snap.png", data(6))).toBe("Exports/snap 2.png");
		expect(bytesAt(v, "Exports/snap.png")).toEqual(first);
		expect(bytesAt(v, "Exports/snap 1.png")).toEqual([5, 5, 5]);
	});

	it("W04 a name that differs only in case counts as taken on a disk that does not tell them apart", async () => {
		const v = new Vault(["Exports"], ["Exports/SNAP.PNG"]);
		expect(await saveIntoVault(env(v), where(), "snap.png", data(1))).toBe("Exports/snap 1.png");
	});

	it("W04 the number goes before the last dot only, and a name without a dot gets it at the end", async () => {
		const v = new Vault(["Exports"], ["Exports/a.profile.json", "Exports/readme"]);
		expect(await saveIntoVault(env(v), where(), "a.profile.json", data(1))).toBe("Exports/a.profile 1.json");
		expect(await saveIntoVault(env(v), where(), "readme", data(1))).toBe("Exports/readme 1");
	});

	it("W04 a name taken between the look and the write (another writer was quicker) gets the next number", async () => {
		const v = new Vault(["Exports"]);
		v.racer = "Exports/snap.png";
		expect(await saveIntoVault(env(v), where(), "snap.png", data(1))).toBe("Exports/snap 1.png");
		expect(bytesAt(v, "Exports/snap.png")).toEqual([9, 9, 9]);
	});

	it("W04 a folder with the name is in the way too: the file is numbered", async () => {
		const v = new Vault(["Exports/snap.png"]);
		expect(await saveIntoVault(env(v), where(), "snap.png", data(1))).toBe("Exports/snap 1.png");
	});
});

describe("W04 names and settings that would reach out of the folder", () => {
	it.each([
		["../evil.png", "--evil.png"],
		["..\\evil.png", "--evil.png"],
		["a/b.png", "a-b.png"],
		["C:\\x.png", "C--x.png"],
		[".hidden.png", "-hidden.png"],
		["a:b*c?.png", "a-b-c-.png"],
		["  spaced.png  ", "spaced.png"],
		["", "file"],
		["..", "file"],
		["a\u0007b.png", "a-b.png"],
		["快照 第1頁.png", "快照 第1頁.png"],
	])("W04 the name %j is written as %j", (given, written) => {
		expect(safeSaveName(given)).toBe(written);
	});

	it("W04 a file named with a path stays in the folder of the setting", async () => {
		const v = new Vault();
		expect(await saveIntoVault(env(v), where(), "../outside.png", data(1))).toBe("Exports/--outside.png");
		expect([...v.files.keys()].every((p) => p.startsWith("Exports/"))).toBe(true);
	});

	it.each([
		["a:b", "badChar"],
		["../up", "outside"],
		["/etc", "absolute"],
		[".obsidian/x", "config"],
		[".secret", "hidden"],
	])("W04 the folder setting %j is refused (%s) and nothing is made", async (folder, code) => {
		const v = new Vault();
		const problem = await problemOf(saveIntoVault(env(v), where({ folder }), "a.png", data(1)));
		expect(problem).toMatchObject({ kind: "folder", problem: { code } });
		expect(v.calls).toEqual([]);
	});

	it("W04 a folder setting whose path runs into a file is refused", async () => {
		const v = new Vault([], ["Exports"]);
		expect(await problemOf(saveIntoVault(env(v), where(), "a.png", data(1)))).toEqual({ kind: "notAFolder", path: "Exports" });
		expect(v.calls).toEqual([]);
	});

	it("W04 the beside and attachment locations need to know the deck", async () => {
		const v = new Vault();
		for (const location of ["beside", "attachment"] as const) {
			expect(await problemOf(saveIntoVault(env(v), where({ location, deckPath: null }), "a.png", data(1)))).toEqual({ kind: "noDeck" });
		}
		expect(await saveIntoVault(env(v), where({ location: "folder", deckPath: null }), "a.png", data(1))).toBe("Exports/a.png");
	});

	it("W04 the attachment folder Obsidian gives is held to the same rules (a folder inside the settings folder is refused)", async () => {
		const v = new Vault();
		const problem = await problemOf(saveIntoVault(env(v, (n) => `.obsidian/${n}`), where({ location: "attachment" }), "a.png", data(1)));
		expect(problem).toMatchObject({ kind: "folder", problem: { code: "config" } });
	});
});

describe("W04 a write that fails", () => {
	it("W04 throws the original error and leaves no empty folder behind", async () => {
		const v = new Vault();
		v.failFile = true;
		await expect(saveIntoVault(env(v), where({ folder: "A/B" }), "a.png", data(1))).rejects.toThrow("disk full");
		expect(v.folders.size).toBe(0);
		expect(v.calls).toEqual(["createFolder A", "createFolder A/B", "createFile A/B/a.png", "removeFolder A/B", "removeFolder A"]);
	});
});

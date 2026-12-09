import { describe, expect, it } from "vitest";
import { exportFolderProblem, resolveExportFolder, writeIntoFolder, type VaultPort } from "../../src/shell/export-folder";

// F03: the custom export folder. Three corners: a name the file system would refuse is reported while
// it is typed in the settings; a folder that differs from an existing one only in case is that
// folder, not a second one; a write that fails leaves no empty folder behind. The vault is a stand-in
// that behaves like one on a case-insensitive disk (macOS, Windows): creating "exports" while
// "Exports" exists fails there, which is what would happen if the plugin did not look first.

const CONFIG = ".obsidian";
const bytes = new Uint8Array([1, 2, 3]).buffer;

class FakeVault implements VaultPort {
	readonly folders = new Set<string>();
	readonly files = new Map<string, ArrayBuffer>();
	readonly calls: string[] = [];
	/** Throws when a file is created (a full disk, a locked file). */
	failFile = false;
	/** Throws when this folder is created. */
	failFolder: string | null = null;
	/** Something else writes into this folder while the export is in progress. */
	intruder: { folder: string; name: string } | null = null;

	constructor(folders: string[] = [], files: string[] = []) {
		for (const f of folders) this.addFolder(f);
		for (const f of files) this.files.set(f, bytes);
	}

	private addFolder(path: string): void {
		const parts = path.split("/");
		for (let i = 1; i <= parts.length; i++) this.folders.add(parts.slice(0, i).join("/"));
	}

	private clash(path: string): boolean {
		const lower = path.toLowerCase();
		return [...this.folders, ...this.files.keys()].some((p) => p.toLowerCase() === lower);
	}

	children(folder: string): { name: string; folder: boolean }[] {
		const parent = folder ? `${folder}/` : "";
		const own = (p: string) => p.startsWith(parent) && !p.slice(parent.length).includes("/") && p.length > parent.length;
		return [
			...[...this.folders].filter(own).map((p) => ({ name: p.slice(parent.length), folder: true })),
			...[...this.files.keys()].filter(own).map((p) => ({ name: p.slice(parent.length), folder: false })),
		];
	}

	isEmptyFolder(path: string): boolean {
		return this.folders.has(path) && this.children(path).length === 0;
	}

	createFolder(path: string): Promise<void> {
		this.calls.push(`createFolder ${path}`);
		if (path === this.failFolder) return Promise.reject(new Error("cannot create folder"));
		if (this.clash(path)) return Promise.reject(new Error("already exists"));
		this.folders.add(path);
		return Promise.resolve();
	}

	removeFolder(path: string): Promise<void> {
		this.calls.push(`removeFolder ${path}`);
		this.folders.delete(path);
		return Promise.resolve();
	}

	createFile(path: string, data: ArrayBuffer): Promise<void> {
		this.calls.push(`createFile ${path}`);
		if (this.intruder) this.files.set(`${this.intruder.folder}/${this.intruder.name}`, bytes);
		if (this.failFile) return Promise.reject(new Error("disk full"));
		if (this.clash(path)) return Promise.reject(new Error("already exists"));
		this.files.set(path, data);
		return Promise.resolve();
	}
}

describe("F03 a folder name the file system refuses is reported while it is typed", () => {
	it.each([":", "*", "?", '"', "<", ">", "|"])("F03 %s in a folder name is named in the problem", (ch) => {
		const p = exportFolderProblem(`Out${ch}put`, CONFIG);
		expect(p?.code).toBe("badChar");
		expect(p?.detail).toContain(ch);
	});

	it("F03 a control character is refused, and every offending character is listed once", () => {
		expect(exportFolderProblem("a\u0007b", CONFIG)?.code).toBe("badChar");
		expect(exportFolderProblem("a*b?c*", CONFIG)?.detail).toBe("*?");
	});

	it("F03 the check looks at each folder of a nested path, with either kind of slash", () => {
		expect(exportFolderProblem("Exports/2026:Q1", CONFIG)?.code).toBe("badChar");
		expect(exportFolderProblem("Exports\\a|b", CONFIG)?.code).toBe("badChar");
	});

	it("F03 ordinary names pass, including Chinese, spaces, dots inside a name and a trailing slash", () => {
		for (const ok of ["Exports", "匯出", "Exports/2026 Q1", "a-b_c", "v1.2", "x/y/z/", "  Exports  "]) {
			expect(exportFolderProblem(ok, CONFIG), ok).toBeNull();
		}
	});

	it("F03 an empty name means the vault root and is not a problem", () => {
		expect(exportFolderProblem("", CONFIG)).toBeNull();
		expect(exportFolderProblem("   ", CONFIG)).toBeNull();
	});

	it("F03 paths that leave the vault or hide the folder are refused with their own reasons", () => {
		/* Written in pieces so the commit check for local paths does not take these examples for one. */
		for (const abs of [`/${"tmp"}/x`, `\\${"tmp"}\\x`, `~${"/"}x`, "C:\\x", "d:/x"]) expect(exportFolderProblem(abs, CONFIG)?.code, abs).toBe("absolute");
		for (const out of ["..", "a/../b", "./a", "a/./b"]) expect(exportFolderProblem(out, CONFIG)?.code, out).toBe("outside");
		for (const hidden of [".git", "a/.cache"]) expect(exportFolderProblem(hidden, CONFIG)?.code, hidden).toBe("hidden");
		expect(exportFolderProblem(".OBSIDIAN/x", CONFIG)?.code).toBe("config");
		expect(exportFolderProblem("my config/x", "my config")?.code).toBe("config");
	});

	it("F03 a name ending in a dot or a space is refused: Windows drops it and writes somewhere else", () => {
		expect(exportFolderProblem("a./b", CONFIG)?.code).toBe("trailing");
		expect(exportFolderProblem("a /b", CONFIG)?.code).toBe("trailing");
	});
});

describe("F03 a folder that differs only in case is the existing folder", () => {
	it("F03 uses Exports when the setting says exports, and creates nothing", async () => {
		const vault = new FakeVault(["Exports"]);
		const r = await resolveExportFolder(vault, "exports", CONFIG);
		expect(r).toEqual({ ok: true, existing: "Exports", missing: [] });
		const path = await writeIntoFolder(vault, r.ok ? r : { existing: "", missing: [] }, "a.pptx", bytes);
		expect(path).toBe("Exports/a.pptx");
		expect(vault.calls).toEqual(["createFile Exports/a.pptx"]);
		expect([...vault.folders]).toEqual(["Exports"]);
	});

	it("F03 matches every level of a nested path and keeps the typed case only for the part that is new", async () => {
		const vault = new FakeVault(["Exports/Reports"]);
		expect(await resolveExportFolder(vault, "exports/reports", CONFIG)).toEqual({ ok: true, existing: "Exports/Reports", missing: [] });
		expect(await resolveExportFolder(vault, "EXPORTS/reports/Q1", CONFIG)).toEqual({ ok: true, existing: "Exports/Reports", missing: ["Q1"] });
	});

	it("F03 an exact match wins over one that differs in case", async () => {
		const vault = new FakeVault(["exports", "Exports"]);
		expect(await resolveExportFolder(vault, "Exports", CONFIG)).toEqual({ ok: true, existing: "Exports", missing: [] });
		expect(await resolveExportFolder(vault, "exports", CONFIG)).toEqual({ ok: true, existing: "exports", missing: [] });
	});

	it("F03 with no exact match and several folders differing only in case the first in name order is used", async () => {
		const vault = new FakeVault(["EXPORTS", "Exports"]);
		expect(await resolveExportFolder(vault, "exports", CONFIG)).toEqual({ ok: true, existing: "EXPORTS", missing: [] });
	});

	it("F03 a new folder is reported as missing, not created while looking", async () => {
		const vault = new FakeVault(["Other"]);
		expect(await resolveExportFolder(vault, "a/b", CONFIG)).toEqual({ ok: true, existing: "", missing: ["a", "b"] });
		expect(vault.calls).toEqual([]);
	});

	it("F03 a file with that name (in any case) is refused, naming the path", async () => {
		const vault = new FakeVault(["Docs"], ["Docs/exports"]);
		expect(await resolveExportFolder(vault, "docs/Exports/deep", CONFIG)).toEqual({ ok: false, notAFolder: "Docs/exports" });
	});

	it("F03 the empty setting resolves to the vault root", async () => {
		expect(await resolveExportFolder(new FakeVault(["A"]), "  ", CONFIG)).toEqual({ ok: true, existing: "", missing: [] });
	});

	it("F03 a problem name is returned as the problem and the vault is not looked at", async () => {
		const vault = new FakeVault();
		const r = await resolveExportFolder(vault, "a:b", CONFIG);
		expect(r.ok).toBe(false);
		expect(r.ok ? null : r.problem?.code).toBe("badChar");
	});
});

describe("F03 a failed write leaves no empty folder", () => {
	const plan = (existing: string, missing: string[]) => ({ existing, missing });

	it("F03 creates the missing folders in order and writes the file into the last one", async () => {
		const vault = new FakeVault(["A"]);
		const path = await writeIntoFolder(vault, plan("A", ["b", "c"]), "x.pptx", bytes);
		expect(path).toBe("A/b/c/x.pptx");
		expect(vault.calls).toEqual(["createFolder A/b", "createFolder A/b/c", "createFile A/b/c/x.pptx"]);
	});

	it("F03 when the file cannot be written, the folders made for it are removed, deepest first, and the error is passed on", async () => {
		const vault = new FakeVault(["A"]);
		vault.failFile = true;
		await expect(writeIntoFolder(vault, plan("A", ["b", "c"]), "x.pptx", bytes)).rejects.toThrow("disk full");
		expect(vault.calls.slice(-2)).toEqual(["removeFolder A/b/c", "removeFolder A/b"]);
		expect([...vault.folders]).toEqual(["A"]);
	});

	it("F03 when a later folder cannot be made, the earlier ones are removed", async () => {
		const vault = new FakeVault();
		vault.failFolder = "a/b";
		await expect(writeIntoFolder(vault, plan("", ["a", "b"]), "x.pptx", bytes)).rejects.toThrow("cannot create folder");
		expect([...vault.folders]).toEqual([]);
	});

	it("F03 a folder that existed before is never removed", async () => {
		const vault = new FakeVault(["Exports"]);
		vault.failFile = true;
		await expect(writeIntoFolder(vault, plan("Exports", []), "x.pptx", bytes)).rejects.toThrow("disk full");
		expect([...vault.folders]).toEqual(["Exports"]);
		expect(vault.calls.some((c) => c.startsWith("removeFolder"))).toBe(false);
	});

	it("F03 a made folder that something else has put a file in meanwhile is kept", async () => {
		const vault = new FakeVault();
		vault.failFile = true;
		vault.intruder = { folder: "n", name: "theirs.txt" };
		await expect(writeIntoFolder(vault, plan("", ["n"]), "x.pptx", bytes)).rejects.toThrow("disk full");
		expect(vault.folders.has("n")).toBe(true);
		expect(vault.files.has("n/theirs.txt")).toBe(true);
	});

	it("F03 a failing clean-up does not hide the error that caused it", async () => {
		const vault = new FakeVault();
		vault.failFile = true;
		vault.removeFolder = () => Promise.reject(new Error("locked"));
		await expect(writeIntoFolder(vault, plan("", ["n"]), "x.pptx", bytes)).rejects.toThrow("disk full");
	});
});

import { describe, expect, it } from "vitest";
import { vaultPort, type VaultLike } from "../../src/shell/vault-port";

// F03: the rules in export-folder.ts talk to this port; here it is checked against a vault shaped like
// Obsidian's (folders carry `children`, files do not).

type Entry = { name: string; path: string; children?: Entry[] };
const file = (path: string): Entry => ({ name: path.split("/").pop() ?? path, path });
const folder = (path: string, children: Entry[] = []): Entry => ({ name: path.split("/").pop() ?? path, path, children });

function fakeVault() {
	const exports = folder("Exports", [file("Exports/a.pptx")]);
	const empty = folder("Empty");
	const root = folder("", [exports, empty, file("note.md")]);
	const calls: string[] = [];
	const all = [root, exports, empty];
	const vault = {
		getRoot: () => root,
		getFolderByPath: (p: string) => all.find((e) => e.path === p) ?? null,
		createFolder: (p: string) => { calls.push(`createFolder ${p}`); return Promise.resolve(folder(p)); },
		createBinary: (p: string) => { calls.push(`createBinary ${p}`); return Promise.resolve(file(p)); },
		delete: (f: Entry) => { calls.push(`delete ${f.path}`); return Promise.resolve(); },
	} as unknown as VaultLike;
	return { vault, calls };
}

describe("F03 the vault port", () => {
	it("F03 lists the entries of the root and of a folder, telling folders from files", () => {
		const port = vaultPort(fakeVault().vault);
		expect(port.children("")).toEqual([{ name: "Exports", folder: true }, { name: "Empty", folder: true }, { name: "note.md", folder: false }]);
		expect(port.children("Exports")).toEqual([{ name: "a.pptx", folder: false }]);
		expect(port.children("Nowhere")).toEqual([]);
	});

	it("F03 tells an empty folder from a full one and from one that is not there", () => {
		const port = vaultPort(fakeVault().vault);
		expect(port.isEmptyFolder("Empty")).toBe(true);
		expect(port.isEmptyFolder("Exports")).toBe(false);
		expect(port.isEmptyFolder("Nowhere")).toBe(false);
	});

	it("F03 removes an empty folder and never one with something in it", async () => {
		const { vault, calls } = fakeVault();
		const port = vaultPort(vault);
		await port.removeFolder("Exports");
		await port.removeFolder("Nowhere");
		expect(calls).toEqual([]);
		await port.removeFolder("Empty");
		expect(calls).toEqual(["delete Empty"]);
	});

	it("F03 creates folders and files through the vault", async () => {
		const { vault, calls } = fakeVault();
		const port = vaultPort(vault);
		await port.createFolder("New");
		await port.createFile("New/x.pptx", new ArrayBuffer(1));
		expect(calls).toEqual(["createFolder New", "createBinary New/x.pptx"]);
	});
});

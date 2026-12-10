import { describe, expect, it } from "vitest";
import { FolderCopyStore, type FilePort, type WorkingCopy } from "../../src/shell/working-copy";

// W05: the working copies in the plugin's own folder: one per deck path, kept as two files, never anything else.

class Port implements FilePort {
	readonly files = new Map<string, ArrayBuffer | string>();
	readonly folders = new Set<string>();
	log: string[] = [];
	failWriteOf: string | null = null;
	exists(path: string): Promise<boolean> {
		return Promise.resolve(this.files.has(path) || this.folders.has(path));
	}
	mkdir(path: string): Promise<void> {
		this.log.push(`mkdir ${path}`);
		this.folders.add(path);
		return Promise.resolve();
	}
	readBinary(path: string): Promise<ArrayBuffer> {
		return Promise.resolve(this.files.get(path) as ArrayBuffer);
	}
	writeBinary(path: string, data: ArrayBuffer): Promise<void> {
		this.log.push(`writeBinary ${path}`);
		if (this.failWriteOf && path.endsWith(this.failWriteOf)) return Promise.reject(new Error("no space"));
		this.files.set(path, data);
		return Promise.resolve();
	}
	read(path: string): Promise<string> {
		return Promise.resolve(this.files.get(path) as string);
	}
	write(path: string, data: string): Promise<void> {
		this.log.push(`write ${path}`);
		this.files.set(path, data);
		return Promise.resolve();
	}
	remove(path: string): Promise<void> {
		this.log.push(`remove ${path}`);
		this.files.delete(path);
		return Promise.resolve();
	}
}

const DIR = ".obsidian/plugins/deckjson/recovery";
const copy = (path = "Notes/a.deck", n = 1): WorkingCopy => ({ path, savedAt: 1000 + n, baseHash: `h${String(n)}`, bytes: new Uint8Array([n, n]).buffer });

describe("F06 working copies in the plugin's folder", () => {
	it("F06 a copy is written into the recovery folder (made when missing) and nowhere else", async () => {
		const port = new Port();
		await new FolderCopyStore(port, DIR).write(copy());
		expect(port.log[0]).toBe(`mkdir ${DIR}`);
		expect([...port.files.keys()].every((k) => k.startsWith(`${DIR}/`))).toBe(true);
		expect([...port.files.keys()].map((k) => k.split(".").pop()).sort()).toEqual(["deck", "json"]);
	});

	it("F06 what was written is read back: path, time, base fingerprint and bytes", async () => {
		const store = new FolderCopyStore(new Port(), DIR);
		await store.write(copy("Notes/a.deck", 3));
		const got = await store.read("Notes/a.deck");
		expect(got).toMatchObject({ path: "Notes/a.deck", savedAt: 1003, baseHash: "h3" });
		expect(Array.from(new Uint8Array(got?.bytes as ArrayBuffer))).toEqual([3, 3]);
	});

	it("F06 each deck path has its own copy, and writing again replaces the earlier one", async () => {
		const port = new Port();
		const store = new FolderCopyStore(port, DIR);
		await store.write(copy("Notes/a.deck", 1));
		await store.write(copy("Notes/b.deck", 2));
		await store.write(copy("Notes/a.deck", 3));
		expect(port.files.size).toBe(4);
		expect((await store.read("Notes/a.deck"))?.baseHash).toBe("h3");
		expect((await store.read("Notes/b.deck"))?.baseHash).toBe("h2");
		expect(await store.read("Notes/c.deck")).toBeNull();
	});

	it("F06 clearing removes the marker file first and both files, and only that deck's", async () => {
		const port = new Port();
		const store = new FolderCopyStore(port, DIR);
		await store.write(copy("Notes/a.deck", 1));
		await store.write(copy("Notes/b.deck", 2));
		port.log = [];
		await store.clear("Notes/a.deck");
		expect(port.log[0]).toMatch(/remove .*\.json$/);
		expect(await store.read("Notes/a.deck")).toBeNull();
		expect(await store.read("Notes/b.deck")).not.toBeNull();
		await store.clear("Notes/a.deck"); // nothing there: no error
	});

	it("F06 a copy whose second file is missing is no copy, and the deck file written before the marker leaves no marker behind a failed write", async () => {
		const port = new Port();
		const store = new FolderCopyStore(port, DIR);
		port.failWriteOf = ".deck";
		await expect(store.write(copy())).rejects.toThrow("no space");
		expect([...port.files.keys()].some((k) => k.endsWith(".json"))).toBe(false);
		expect(await store.read("Notes/a.deck")).toBeNull();
	});

	it("F06 a marker file that is not ours, or names another path, is no copy", async () => {
		const port = new Port();
		const store = new FolderCopyStore(port, DIR);
		await store.write(copy());
		const meta = [...port.files.keys()].find((k) => k.endsWith(".json")) as string;
		port.files.set(meta, JSON.stringify({ format: 1, path: "Other/x.deck", savedAt: 1, baseHash: "x" }));
		expect(await store.read("Notes/a.deck")).toBeNull();
		port.files.set(meta, JSON.stringify({ format: 2, path: "Notes/a.deck", savedAt: 1, baseHash: "x" }));
		expect(await store.read("Notes/a.deck")).toBeNull();
	});
});

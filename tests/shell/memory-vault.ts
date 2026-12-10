/* A vault in memory for the W04 tests: behaves like one on a case-insensitive disk (macOS, Windows),
 * where creating "exports" while "Exports" exists fails and a name that differs only in case is taken. */
import type { VaultPort } from "../../src/shell/export-folder";
import type { SaveVault, SaveWhere } from "../../src/shell/save-file";

export const CONFIG = ".obsidian";
export const data = (n: number): ArrayBuffer => new Uint8Array([n, n, n]).buffer;

export class Vault implements VaultPort {
	readonly folders = new Set<string>();
	readonly files = new Map<string, ArrayBuffer>();
	readonly calls: string[] = [];
	failFile = false;
	/** The first createFile finds the name taken, as if another writer was quicker. */
	racer: string | null = null;

	constructor(folders: string[] = [], files: string[] = []) {
		for (const f of folders) for (let i = 1, p = f.split("/"); i <= p.length; i++) this.folders.add(p.slice(0, i).join("/"));
		for (const f of files) this.files.set(f, data(0));
	}

	private clash(path: string): boolean {
		const lower = path.toLowerCase();
		return [...this.folders, ...this.files.keys()].some((p) => p.toLowerCase() === lower);
	}

	children(folder: string): { name: string; folder: boolean }[] {
		const parent = folder ? `${folder}/` : "";
		const own = (p: string) => p.startsWith(parent) && p.length > parent.length && !p.slice(parent.length).includes("/");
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
		if (this.clash(path)) return Promise.reject(new Error("already exists"));
		this.folders.add(path);
		return Promise.resolve();
	}

	removeFolder(path: string): Promise<void> {
		this.calls.push(`removeFolder ${path}`);
		this.folders.delete(path);
		return Promise.resolve();
	}

	createFile(path: string, bytes: ArrayBuffer): Promise<void> {
		this.calls.push(`createFile ${path}`);
		if (this.racer === path) {
			this.files.set(path, data(9));
			this.racer = null;
		}
		if (this.failFile) return Promise.reject(new Error("disk full"));
		if (this.clash(path)) return Promise.reject(new Error("already exists"));
		this.files.set(path, bytes);
		return Promise.resolve();
	}
}

export function env(vault: Vault, attachment: (name: string, source: string) => string = (n) => n): SaveVault {
	return { port: vault, configDir: CONFIG, attachmentPath: (name, source) => Promise.resolve(attachment(name, source)) };
}
export const where = (over: Partial<SaveWhere> = {}): SaveWhere => ({ location: "folder", folder: "Exports", deckPath: "Notes/talk.deck", ...over });
export const bytesAt = (v: Vault, path: string) => Array.from(new Uint8Array(v.files.get(path) ?? new ArrayBuffer(0)));


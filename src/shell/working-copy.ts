/* Working copies (W05): what a deck tab holds that is not in the file yet, kept in a folder of the plugin's
 * own (`<config>/plugins/<id>/recovery/`) so it survives closing the tab, reloading the plugin and a crash.
 * Nothing goes into the person's notes folders, and nothing into the vault's index (the config folder is
 * hidden from it).
 *
 * One copy per deck path, two files: `<key>.deck` holds the deck as a .deck file (images stored once,
 * compressed), `<key>.json` says whose it is: the vault path, when it was written, and the fingerprint of the
 * file on disk that the edits were made on (`baseHash`). The meta file is written last, so a copy that has one
 * is complete unless the second write itself was cut short, which reading notices (the deck does not open).
 *
 * The port is what the folder needs from Obsidian's adapter; the real `app.vault.adapter` fits it. */
import { hashText } from "./hash";

export interface FilePort {
	exists(path: string): Promise<boolean>;
	mkdir(path: string): Promise<void>;
	readBinary(path: string): Promise<ArrayBuffer>;
	writeBinary(path: string, data: ArrayBuffer): Promise<void>;
	read(path: string): Promise<string>;
	write(path: string, data: string): Promise<void>;
	remove(path: string): Promise<void>;
}

export interface WorkingCopy {
	/** Vault path of the deck the edits belong to. */
	readonly path: string;
	/** Milliseconds since 1970 when the copy was written. */
	readonly savedAt: number;
	/** Fingerprint of the deck file as it was when the edits started (hash.ts); what "the file changed since" is judged against. */
	readonly baseHash: string;
	/** The edited deck as a .deck file. */
	readonly bytes: ArrayBuffer;
}

/** What the tab needs: look for, keep and drop the copy of one deck. */
export interface CopyStore {
	read(path: string): Promise<WorkingCopy | null>;
	write(copy: WorkingCopy): Promise<void>;
	clear(path: string): Promise<void>;
}

const FORMAT = 1;

export class FolderCopyStore implements CopyStore {
	constructor(private readonly port: FilePort, private readonly dir: string) {}

	private names(path: string): { deck: string; meta: string } {
		const key = `copy-${hashText(path)}`;
		return { deck: `${this.dir}/${key}.deck`, meta: `${this.dir}/${key}.json` };
	}

	async read(path: string): Promise<WorkingCopy | null> {
		const { deck, meta } = this.names(path);
		if (!(await this.port.exists(meta)) || !(await this.port.exists(deck))) return null;
		const info: unknown = JSON.parse(await this.port.read(meta));
		if (!isMeta(info) || info.path !== path) return null;
		return { path, savedAt: info.savedAt, baseHash: info.baseHash, bytes: await this.port.readBinary(deck) };
	}

	async write(copy: WorkingCopy): Promise<void> {
		const { deck, meta } = this.names(copy.path);
		if (!(await this.port.exists(this.dir))) await this.port.mkdir(this.dir);
		await this.port.writeBinary(deck, copy.bytes);
		await this.port.write(meta, JSON.stringify({ format: FORMAT, path: copy.path, savedAt: copy.savedAt, baseHash: copy.baseHash }));
	}

	async clear(path: string): Promise<void> {
		const { deck, meta } = this.names(path);
		/* The meta file goes first: without it the deck file is no copy, whatever happens next. */
		for (const file of [meta, deck]) if (await this.port.exists(file)) await this.port.remove(file);
	}
}

/** What the adapter needs to list a folder; the real `app.vault.adapter` fits it. */
export interface ListPort {
	list(path: string): Promise<{ files: string[] }>;
}

/** Which decks have a working copy in `dir`, and when each was kept. Copies whose marker file cannot be read are left out. */
export async function listCopies(port: FilePort & ListPort, dir: string): Promise<{ path: string; savedAt: number }[]> {
	if (!(await port.exists(dir))) return [];
	const found: { path: string; savedAt: number }[] = [];
	for (const file of (await port.list(dir)).files) {
		const name = file.split("/").pop() ?? "";
		if (!/^copy-.+\.json$/.test(name)) continue;
		try {
			const info: unknown = JSON.parse(await port.read(file));
			if (isMeta(info) && (await port.exists(file.replace(/\.json$/, ".deck")))) found.push({ path: info.path, savedAt: info.savedAt });
		} catch {
			/* a marker that is not readable is not a copy */
		}
	}
	return found;
}

function isMeta(v: unknown): v is { path: string; savedAt: number; baseHash: string } {
	if (typeof v !== "object" || v === null) return false;
	const m = v as Record<string, unknown>;
	return m.format === FORMAT && typeof m.path === "string" && typeof m.savedAt === "number" && typeof m.baseHash === "string";
}

/* Writes a file the editor made (a snapshot picture, a zip of them, a settings file) into the vault (W04),
 * free of Obsidian so it runs in Node. Where it goes follows the export setting and the folder rules of
 * export-folder.ts (F03); the three things this adds:
 *
 *  1. The name is one file name. The editor builds it from a deck's title, which can hold anything, so
 *     separators, characters a file system refuses and leading dots are replaced; nothing in it can
 *     reach another folder.
 *  2. A name that is taken (a file, a folder, or one that differs only in case, which is the same on a
 *     case-insensitive disk) is never overwritten: the new file is "name 1.ext", "name 2.ext", the
 *     numbering Obsidian itself uses. A file exported earlier may have been edited since; the old
 *     version of this plugin asked before replacing, which a snapshot taken every few minutes makes
 *     tiresome, and a number loses nothing. The few moments between looking and writing are covered
 *     too: when the write fails because the name was taken meanwhile, the next number is tried.
 *  3. A refusal comes back as a SaveProblem the caller can word, before anything is created. */
import { resolveExportFolder, writeIntoFolder, type FolderPlan, type FolderProblem, type VaultPort } from "./export-folder";
import type { ExportLocation } from "./settings";

/** What the writer needs from the vault. */
export interface SaveVault {
	port: VaultPort;
	/** The vault's settings folder, which is not the user's to fill. */
	configDir: string;
	/** Obsidian's own answer for a new attachment of `name` made from the note at `sourcePath`: a path in the vault. */
	attachmentPath(name: string, sourcePath: string): Promise<string>;
}

/** The export setting as it is now, and the deck the file belongs to (null when the tab has none). */
export interface SaveWhere {
	location: ExportLocation;
	folder: string;
	deckPath: string | null;
}

export type SaveProblemInfo = { kind: "folder"; problem: FolderProblem } | { kind: "notAFolder"; path: string } | { kind: "noDeck" };

/** The write was refused before anything was created. */
export class SaveProblem extends Error {
	constructor(readonly problem: SaveProblemInfo) {
		super(`cannot save: ${problem.kind}`);
		this.name = "SaveProblem";
	}
}

/* What a file system refuses in a name, plus the separators (the name is one segment). */
const NOT_IN_NAMES = "/\\:*?\"<>|";
const isControl = (c: string): boolean => c < " " || c === "\u007f";

/** One file name from text a deck or the editor supplied. Leading dots become "-": Obsidian does not list files
 *  whose name starts with a dot. Nothing left becomes "file". */
export function safeSaveName(raw: string): string {
	const s = [...raw].map((c) => (isControl(c) || NOT_IN_NAMES.includes(c) ? "-" : c)).join("").trim();
	if (/^\.*$/.test(s)) return "file";
	return s.replace(/^\.+/, "-");
}

const parentOf = (path: string): string => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
const join = (folder: string, name: string): string => (folder ? `${folder}/${name}` : name);

/* The folder the file goes into, as the setting words it ("" is the vault root). */
async function folderFor(vault: SaveVault, where: SaveWhere, name: string): Promise<string> {
	if (where.location === "folder") return where.folder;
	if (where.deckPath === null) throw new SaveProblem({ kind: "noDeck" });
	if (where.location === "beside") return parentOf(where.deckPath);
	return parentOf(await vault.attachmentPath(name, where.deckPath));
}

/* "name.ext", then "name 1.ext", "name 2.ext", ... the first not taken in `folder`. */
function freeName(port: VaultPort, folder: string, name: string): string {
	const taken = new Set(port.children(folder).map((k) => k.name.toLowerCase()));
	const dot = name.lastIndexOf(".");
	const stem = dot > 0 ? name.slice(0, dot) : name;
	const ext = dot > 0 ? name.slice(dot) : "";
	for (let n = 0; ; n++) {
		const candidate = n === 0 ? name : `${stem} ${n}${ext}`;
		if (!taken.has(candidate.toLowerCase())) return candidate;
	}
}

const MOST_TRIES = 10;

/** Writes `data` as a new file `name` into the folder `find` gives (asked again for each try); returns the path it got,
 *  numbered when the name was taken. Throws what `find` throws and the vault's own error when the write fails. */
export async function createNumbered(port: VaultPort, find: () => Promise<FolderPlan>, name: string, data: ArrayBuffer): Promise<string> {
	for (let attempt = 1; ; attempt++) {
		const plan = await find();
		const dir = plan.missing.reduce(join, plan.existing);
		const unique = freeName(port, dir, name);
		try {
			return await writeIntoFolder(port, plan, unique, data);
		} catch (e) {
			/* Taken between the look and the write: the next number. Anything else is the caller's to hear. */
			const lost = port.children(dir).some((k) => k.name.toLowerCase() === unique.toLowerCase());
			if (!lost || attempt >= MOST_TRIES) throw e;
		}
	}
}

/** Writes `data` as `name` into the folder `where` says; returns the path it got (numbered when the name was taken).
 *  Throws a SaveProblem when the setting or the name cannot be used, and the vault's own error when the write fails
 *  (no empty folder is left behind then). */
export async function saveIntoVault(vault: SaveVault, where: SaveWhere, name: string, data: ArrayBuffer): Promise<string> {
	const safe = safeSaveName(name);
	const folder = await folderFor(vault, where, safe);
	const find = async (): Promise<FolderPlan> => {
		const found = await resolveExportFolder(vault.port, folder, vault.configDir);
		if (found.ok) return found;
		throw new SaveProblem(found.notAFolder !== undefined ? { kind: "notAFolder", path: found.notAFolder } : { kind: "folder", problem: found.problem ?? { code: "outside" } });
	};
	return createNumbered(vault.port, find, safe, data);
}

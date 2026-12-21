/* The rules for a custom export folder (F03), free of Obsidian so they run in Node. The settings page
 * uses exportFolderProblem() to say what is wrong while a name is typed; whatever writes a file the
 * editor produced into the vault (snapshots, exports) uses resolveExportFolder() and
 * writeIntoFolder() so every writer follows the same three rules:
 *
 *  1. A name the file system would refuse is a problem, found before anything is created.
 *  2. A folder that differs from an existing one only in case is that folder. Obsidian's index is
 *     case-sensitive but the disk usually is not: asking it to create "exports" next to "Exports"
 *     fails or, worse, writes into "Exports" while the index lists a folder that is not there.
 *  3. A write that fails leaves no empty folder behind: the folders made for it are removed again. */

/** Why a folder name cannot be used. `detail` lists the offending characters for `badChar`. */
export interface FolderProblem {
	code: "absolute" | "outside" | "config" | "hidden" | "badChar" | "trailing";
	detail?: string;
}

/** What the rules need from a vault. "" is the vault root. The shell's adapter is in vault-port.ts. */
export interface VaultPort {
	/** The entries directly in `folder`; empty when it does not exist. */
	children(folder: string): { name: string; folder: boolean }[];
	isEmptyFolder(path: string): boolean;
	createFolder(path: string): Promise<void>;
	/** Removes a folder; only called for an empty one. */
	removeFolder(path: string): Promise<void>;
	/** Creates a new file; fails when the path is taken. */
	createFile(path: string, data: ArrayBuffer): Promise<void>;
}

/** Where a file goes: `existing` is a folder that is there (spelled as the vault has it), `missing` the
 *  folders below it that still have to be made, in order. */
export interface FolderPlan {
	existing: string;
	missing: string[];
}

export type FolderResolution = ({ ok: true } & FolderPlan) | { ok: false; problem?: FolderProblem; notAFolder?: string };

/* Characters at least one desktop file system refuses in a name, plus C0 controls and DEL. The path
   separators are not here: they split the setting into folders. */
const REFUSED = ':*?"<>|';
const isRefused = (c: string): boolean => REFUSED.includes(c) || c < " " || c === "\u007f";
/* A drive letter followed by a separator or nothing ("C:\x", "C:"); "a:b" is a bad name instead. */
const ABSOLUTE = /^([/\\~]|[A-Za-z]:([/\\]|$))/;

/* What Obsidian's normalizePath() does to a name, minus the slash handling that folderSegments() does by
   splitting: a no-break space is an ordinary space, and the name is in composed (NFC) form. macOS lists
   a typed "Ü" as the two characters it stores, so a name that is not put in one form is not found in the
   folder that is there. This module stays free of Obsidian, so it does the same itself. */
const plain = (name: string): string => name.replace(/\u00A0/g, " ").normalize("NFC");

/** The folders a typed name stands for; empty for the vault root. */
export function folderSegments(raw: string): string[] {
	return plain(raw).trim().split(/[/\\]+/).filter((s) => s !== "");
}

/** Why `raw`, as typed in the settings, cannot be an export folder; null when it can. `configDir` is the
 *  vault's settings folder, which is not the user's to fill. Looks at the text only. */
export function exportFolderProblem(raw: string, configDir: string): FolderProblem | null {
	const typed = plain(raw).trim();
	if (ABSOLUTE.test(typed)) return { code: "absolute" };
	const parts = folderSegments(typed);
	if (parts.some((s) => s === "." || s === "..")) return { code: "outside" };
	const joined = parts.join("/").toLowerCase();
	const config = configDir.toLowerCase();
	if (joined === config || joined.startsWith(`${config}/`)) return { code: "config" };
	if (parts.some((s) => s.startsWith("."))) return { code: "hidden" };
	const refused = [...new Set([...typed].filter(isRefused))];
	if (refused.length) return { code: "badChar", detail: refused.join("") };
	if (parts.some((s) => s.endsWith(".") || s.endsWith(" "))) return { code: "trailing" };
	return null;
}

const join = (folder: string, name: string): string => (folder ? `${folder}/${name}` : name);

/* The entry of `folder` a typed segment stands for: the exact name, else the folders and then the files
   that differ only in case (the first in name order when there are several). */
function entryFor(port: VaultPort, folder: string, segment: string): { name: string; folder: boolean } | undefined {
	const kids = port.children(folder);
	const exact = kids.find((k) => k.name === segment) ?? kids.find((k) => plain(k.name) === segment);
	if (exact) return exact;
	const lower = segment.toLowerCase();
	const same = kids.filter((k) => plain(k.name).toLowerCase() === lower).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
	return same.find((k) => k.folder) ?? same[0];
}

/** Finds the typed folder in the vault: how much of it exists (spelled as the vault has it) and what is
 *  missing. Creates nothing. A name that is a problem, or whose path runs into a file, is not ok. */
export function resolveExportFolder(port: VaultPort, raw: string, configDir: string): Promise<FolderResolution> {
	const problem = exportFolderProblem(raw, configDir);
	if (problem) return Promise.resolve({ ok: false, problem });
	let existing = "";
	const missing: string[] = [];
	for (const segment of folderSegments(raw)) {
		const found = missing.length ? undefined : entryFor(port, existing, segment);
		if (!found) {
			missing.push(segment);
			continue;
		}
		const path = join(existing, found.name);
		if (!found.folder) return Promise.resolve({ ok: false, notAFolder: path });
		existing = path;
	}
	return Promise.resolve({ ok: true, existing, missing });
}

/** Makes the missing folders and writes the file into the last one; returns the file's path. When any
 *  step fails, the folders made here are removed again (deepest first, and only while empty, so
 *  nothing somebody else put there is lost) and the original error is thrown. */
export async function writeIntoFolder(port: VaultPort, plan: FolderPlan, name: string, data: ArrayBuffer): Promise<string> {
	const made: string[] = [];
	try {
		let folder = plan.existing;
		for (const segment of plan.missing) {
			folder = join(folder, segment);
			await port.createFolder(folder);
			made.push(folder);
		}
		const path = join(folder, name);
		await port.createFile(path, data);
		return path;
	} catch (e) {
		for (const folder of made.reverse()) {
			try {
				if (port.isEmptyFolder(folder)) await port.removeFolder(folder);
			} catch (cleanup) {
				console.error(`[deckjson] could not remove the empty folder ${folder}`, cleanup);
			}
		}
		throw e;
	}
}

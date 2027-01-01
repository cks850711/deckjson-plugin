/* The marker file of a working copy: its form, which of two copies is the later one, and the listing of the folder by
 * markers. What a copy is and how it is written is in working-copy.ts.
 *
 * The port is what the folder needs from Obsidian's adapter; the real `app.vault.adapter` fits it. */

export interface FilePort {
	exists(path: string): Promise<boolean>;
	mkdir(path: string): Promise<void>;
	readBinary(path: string): Promise<ArrayBuffer>;
	writeBinary(path: string, data: ArrayBuffer): Promise<void>;
	read(path: string): Promise<string>;
	write(path: string, data: string): Promise<void>;
	remove(path: string): Promise<void>;
	rename?(from: string, to: string): Promise<void>;
	/** Without the next two, videos no copy needs any more are left where they are (copy-videos.ts). */
	list?(path: string): Promise<{ files: string[] }>;
	stat?(path: string): Promise<{ ctime: number; mtime: number } | null>;
}

/** What the adapter needs to list a folder; the real `app.vault.adapter` fits it. */
export interface ListPort {
	list(path: string): Promise<{ files: string[] }>;
}

export const FORMAT = 1;

export interface Marker {
	readonly path: string;
	readonly savedAt: number;
	readonly baseHash: string;
	readonly seq?: number;
	readonly deck?: string;
	/** The files of its videos, those that are there, the others, and those the deck file lacks; read with videoFiles() (copy-videos.ts). */
	readonly videos?: unknown;
	readonly awaited?: unknown;
	readonly lacks?: unknown;
	/** True when the edits are in the deck file (copy-types.ts). */
	readonly saved?: unknown;
}

/** A place that has a deck file. `marker` is null when there is none that is whole; `foreign`: there is one, of
 *  another format or another deck. */
export interface Place {
	readonly stem: string;
	readonly marker: Marker | null;
	readonly foreign: boolean;
}

/** Whether `a` was written after `b`. The clock only decides when one of them has no number. */
function later(a: Marker, b: Marker): boolean {
	return a.seq !== undefined && b.seq !== undefined ? a.seq > b.seq : a.savedAt > b.savedAt;
}

export function last(places: readonly Place[]): (Place & { marker: Marker }) | undefined {
	let best: (Place & { marker: Marker }) | undefined;
	for (const { stem, marker, foreign } of places) if (marker && (!best || later(marker, best.marker))) best = { stem, marker, foreign };
	return best;
}

/** Which decks have a working copy in `dir`, and when the last one of each was kept. Copies whose marker file cannot be read are left out. */
export async function listCopies(port: FilePort & ListPort, dir: string): Promise<{ path: string; savedAt: number; saved?: boolean }[]> {
	if (!(await port.exists(dir))) return [];
	const found = new Map<string, Marker>();
	for (const file of (await port.list(dir)).files) {
		const name = file.split("/").pop() ?? "";
		if (!/^copy-.+\.json$/.test(name)) continue;
		try {
			const info = parsed(await port.read(file));
			if (!isMarker(info) || !(await port.exists(file.replace(/\.json$/, ".deck")))) continue;
			const other = found.get(info.path);
			if (!other || later(info, other)) found.set(info.path, info);
		} catch {
			/* a marker that is not readable is not a copy */
		}
	}
	return Array.from(found.values(), ({ path, savedAt, saved }) => ({ path, savedAt, ...(saved === true ? { saved } : {}) }));
}

/** Undefined for a marker that was cut short. */
export function parsed(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

export function isMarker(v: unknown): v is Marker {
	if (typeof v !== "object" || v === null) return false;
	const m = v as Record<string, unknown>;
	const optional = (key: string, type: string) => m[key] === undefined || typeof m[key] === type;
	return m.format === FORMAT && typeof m.path === "string" && typeof m.savedAt === "number" && typeof m.baseHash === "string" && optional("seq", "number") && optional("deck", "string");
}

import { describe, expect, it } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { STALE_MS, recoverAsNew, remindLeftovers, type LeftoverDeps } from "../../src/shell/leftovers";
import type { WorkingCopy } from "../../src/shell/working-copy";
import { bytesOf, deckWith } from "./doc-rig";

// T03: copies of unsaved edits that nobody will be asked about by opening their deck: the file is gone, or the
// deck has not been opened for 30 days. They are offered once when the plugin starts.

const NOW = 1_800_000_000_000;
const DAY = 24 * 60 * 60 * 1000;

async function copy(path: string, ageMs: number): Promise<WorkingCopy> {
	return { path, savedAt: NOW - ageMs, baseHash: "h", bytes: await bytesOf(deckWith(path)) };
}

async function world(copies: WorkingCopy[], files: string[], open: string[] = []) {
	const store = new Map(copies.map((c) => [c.path, c]));
	const log: string[] = [];
	const asked: { path: string; missing: boolean }[] = [];
	const answers = new Map<string, "open" | "recover" | "discard" | "later">();
	const deps: LeftoverDeps = {
		list: () => Promise.resolve([...store.values()].map((c) => ({ path: c.path, savedAt: c.savedAt }))),
		read: (p) => Promise.resolve(store.get(p) ?? null),
		clear: (p) => (log.push(`clear ${p}`), store.delete(p), Promise.resolve()),
		exists: (p) => files.includes(p),
		openPaths: () => open,
		now: () => NOW,
		openDeck: (p) => (log.push(`open ${p}`), Promise.resolve()),
		recover: (p, bytes) => (log.push(`recover ${p} ${String(bytes.byteLength > 0)}`), Promise.resolve(`${p}-new`)),
		ui: {
			ask: (info) => (asked.push({ path: info.path, missing: info.missing }), Promise.resolve(answers.get(info.path) ?? "later")),
			unreadable: (p) => void log.push(`unreadable ${p}`),
			recovered: (p) => void log.push(`recovered ${p}`),
		},
	};
	return { deps, store, log, asked, answers };
}

describe("T03 leftover working copies", () => {
	it("T03 a copy whose deck is open, or whose file exists and is recent, is not asked about", async () => {
		const w = await world([await copy("a.deck", 40 * DAY), await copy("b.deck", 1 * DAY), await copy("c.deck", 400 * DAY)], ["a.deck", "b.deck", "c.deck"], ["a.deck"]);
		await remindLeftovers(w.deps);
		expect(w.asked).toEqual([{ path: "c.deck", missing: false }]);
	});

	it("T03 a copy whose file is gone is asked about at any age, and one older than 30 days with its file there", async () => {
		const w = await world([await copy("gone.deck", 1000), await copy("old.deck", STALE_MS + 1), await copy("edge.deck", STALE_MS)], ["old.deck", "edge.deck"]);
		await remindLeftovers(w.deps);
		expect(w.asked).toEqual([{ path: "old.deck", missing: false }, { path: "gone.deck", missing: true }]);
	});

	it("T03 later (or closing the question) leaves every copy exactly as it is", async () => {
		const w = await world([await copy("gone.deck", 1000)], []);
		await remindLeftovers(w.deps);
		expect(w.log).toEqual([]);
		expect(w.store.has("gone.deck")).toBe(true);
	});

	it("T03 open: opens the deck and keeps the copy, which is then offered the usual way", async () => {
		const w = await world([await copy("old.deck", STALE_MS + 1)], ["old.deck"]);
		w.answers.set("old.deck", "open");
		await remindLeftovers(w.deps);
		expect(w.log).toEqual(["open old.deck"]);
		expect(w.store.has("old.deck")).toBe(true);
	});

	it("T03 recover as a new file: the file is made from the copy first, and only then is the copy dropped", async () => {
		const w = await world([await copy("gone.deck", 1000)], []);
		w.answers.set("gone.deck", "recover");
		await remindLeftovers(w.deps);
		expect(w.log).toEqual(["recover gone.deck true", "clear gone.deck", "recovered gone.deck-new", "open gone.deck-new"]);
	});

	it("T03 a recovery that fails keeps the copy", async () => {
		const w = await world([await copy("gone.deck", 1000)], []);
		w.answers.set("gone.deck", "recover");
		w.deps.recover = () => Promise.reject(new Error("no room"));
		await remindLeftovers(w.deps);
		expect(w.store.has("gone.deck")).toBe(true);
		expect(w.log.some((l) => l.startsWith("clear"))).toBe(false);
	});

	it("T03 discard drops that copy only", async () => {
		const w = await world([await copy("gone.deck", 1000), await copy("gone2.deck", 2000)], []);
		w.answers.set("gone.deck", "discard");
		await remindLeftovers(w.deps);
		expect(w.log).toEqual(["clear gone.deck"]);
		expect(w.store.has("gone2.deck")).toBe(true);
	});

	it("T03 a copy that cannot be read is told about and left alone; the others are still asked", async () => {
		const bad: WorkingCopy = { path: "bad.deck", savedAt: NOW - 1000, baseHash: "h", bytes: new Uint8Array([1, 2, 3]).buffer };
		const w = await world([bad, await copy("gone.deck", 2000)], []);
		await remindLeftovers(w.deps);
		expect(w.log).toEqual(["unreadable bad.deck"]);
		expect(w.asked.map((a) => a.path)).toEqual(["gone.deck"]);
		expect(w.store.has("bad.deck")).toBe(true);
	});

	it("T03 a failure of the listing itself does not throw out of the start-up", async () => {
		const w = await world([], []);
		w.deps.list = () => Promise.reject(new Error("no folder"));
		await expect(remindLeftovers(w.deps)).resolves.toBeUndefined();
	});
});

describe("T03 recovering a deck as a new file", () => {
	function vault(existing: string[] = []) {
		const files = new Map(existing.map((p) => [p, new ArrayBuffer(1)]));
		const folders = new Set<string>();
		return {
			files,
			folders,
			exists: (p: string) => files.has(p) || folders.has(p),
			createFolder: (p: string) => (folders.add(p), Promise.resolve()),
			createBinary: (p: string, b: ArrayBuffer) => (files.set(p, b), Promise.resolve()),
		};
	}

	it("T03 writes the copy's bytes at the old path, making the folders that are missing", async () => {
		const v = vault();
		const bytes = await bytesOf(deckWith("x"));
		expect(await recoverAsNew(v, "Talks/2026/a.deck", bytes)).toBe("Talks/2026/a.deck");
		expect([...v.folders]).toEqual(["Talks", "Talks/2026"]);
		expect(await deckFromBytes(v.files.get("Talks/2026/a.deck") as ArrayBuffer)).toEqual(deckWith("x"));
	});

	it("T03 a name already taken gets a number, and nothing is overwritten", async () => {
		const v = vault(["a.deck", "a (1).deck"]);
		const before = v.files.get("a.deck");
		expect(await recoverAsNew(v, "a.deck", await bytesOf(deckWith("x")))).toBe("a (2).deck");
		expect(v.files.get("a.deck")).toBe(before);
	});
});

describe("T03 listing the copies in the recovery folder", () => {
	it("T03 lists the path and time of each complete copy, and skips markers that are broken, foreign or without their deck", async () => {
		const { listCopies, FolderCopyStore } = await import("../../src/shell/working-copy");
		const files = new Map<string, string | ArrayBuffer>();
		const port = {
			exists: (p: string) => Promise.resolve(files.has(p) || p === "rec"),
			mkdir: () => Promise.resolve(),
			readBinary: (p: string) => Promise.resolve(files.get(p) as ArrayBuffer),
			writeBinary: (p: string, d: ArrayBuffer) => (files.set(p, d), Promise.resolve()),
			read: (p: string) => Promise.resolve(files.get(p) as string),
			write: (p: string, d: string) => (files.set(p, d), Promise.resolve()),
			remove: (p: string) => (files.delete(p), Promise.resolve()),
			list: () => Promise.resolve({ files: [...files.keys()] }),
		};
		const store = new FolderCopyStore(port, "rec");
		await store.write({ path: "A/one.deck", savedAt: 11, baseHash: "h", bytes: new ArrayBuffer(2) });
		await store.write({ path: "two.deck", savedAt: 22, baseHash: "h", bytes: new ArrayBuffer(2) });
		files.set("rec/copy-broken.json", "{nope");
		files.set("rec/copy-nodeck.json", JSON.stringify({ format: 1, path: "x.deck", savedAt: 1, baseHash: "h" }));
		files.set("rec/notes.txt", "hi");
		const listed = await listCopies(port, "rec");
		expect(listed.sort((a, b) => a.savedAt - b.savedAt)).toEqual([{ path: "A/one.deck", savedAt: 11 }, { path: "two.deck", savedAt: 22 }]);
		expect(await listCopies({ ...port, exists: () => Promise.resolve(false) }, "nothing")).toEqual([]);
	});
});

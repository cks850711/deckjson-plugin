import { describe, expect, it } from "vitest";
import { DECK_JSON_MAX_BYTES, OPEN_MAX_BYTES, deckFromBytes } from "../../src/core/io/container";
import { MIB } from "../../src/core/io/zip-read";
import { COPY_LIMITS, opensAsFile, readCopyDeck } from "../../src/shell/copy-read";
import { DeckDoc } from "../../src/shell/deck-doc";
import { COPY_MS, LOOK_MS, bytesOf, deckWith, edit, rig } from "./doc-rig";

// F09: a deck that grew over the ceiling an open may unpack (F04) cannot be saved, so its working copy is the
// only place its edits are. The ceilings are injected here; the real ones would need hundreds of MiB of data.

const SMALL = { jsonMax: 4000, totalMax: 4000 };
const BIG = { jsonMax: 100_000, totalMax: 100_000 };
const GROWN = "grown ".repeat(2000);

/** A tab on a small deck that was edited until it is over the open ceiling, then closed. */
async function grownAndClosed() {
	const r = await rig(deckWith("a"));
	r.deps.limits = { open: SMALL, copy: BIG };
	edit(r, GROWN);
	r.doc.changed();
	r.timers.run(LOOK_MS);
	r.timers.run(COPY_MS);
	await r.doc.idle();
	await r.doc.shutdown();
	const again = new DeckDoc(r.deps);
	r.editor.deck = deckWith("a");
	again.begin(r.file.bytes);
	return { ...r, again };
}

describe("F09 a deck over the open ceiling", () => {
	it("F09 its working copy is offered at the next open and gives the grown deck back", async () => {
		const r = await grownAndClosed();
		const got = await r.again.offer();
		expect(r.ui.unreadable).toBe(0);
		expect(got?.deck).toEqual(deckWith(GROWN));
		await expect(deckFromBytes(r.copies.copy?.bytes as ArrayBuffer, SMALL)).rejects.toMatchObject({ code: "tooLarge" });
	});

	it("F09 changes made after that open do not end with the grown deck being written over", async () => {
		const r = await grownAndClosed();
		const got = await r.again.offer();
		if (got) {
			r.editor.deck = got.deck as never;
			r.again.restored(got);
		}
		/* One more text on top of whatever the tab shows now. */
		edit(r, got ? GROWN : "a", "more");
		r.again.changed();
		r.timers.run(LOOK_MS);
		r.timers.run(COPY_MS);
		await r.again.idle();
		expect(await deckFromBytes(r.copies.copy?.bytes as ArrayBuffer, BIG)).toEqual(deckWith(GROWN, "more"));
	});

	it("F09 saving it is refused with the ceiling it is over: no file is written and the edits and the copy stay", async () => {
		const r = await grownAndClosed();
		const told: unknown[][] = [];
		r.ui.saveFailed = (...args: unknown[]) => void told.push(args);
		const got = await r.again.offer();
		r.editor.deck = got?.deck as never;
		r.again.restored(got as never);
		expect(await r.again.save()).toBe("failed");
		expect(told).toHaveLength(1);
		expect(told[0]?.slice(1)).toEqual([false, "4000 bytes"]);
		expect(r.file.writes).toHaveLength(0);
		expect(r.again.hasChanges()).toBe(true);
		expect(r.copies.copy).not.toBeNull();
	});

	it("F09 once it is made small enough again it saves, and the copy goes", async () => {
		const r = await grownAndClosed();
		const got = await r.again.offer();
		r.editor.deck = got?.deck as never;
		r.again.restored(got as never);
		edit(r, "small again");
		expect(await r.again.save()).toBe("saved");
		await r.again.idle();
		expect(r.copies.copy).toBeNull();
		expect(await deckFromBytes(r.file.bytes, SMALL)).toEqual(deckWith("small again"));
	});

	it("F09 another failure to save is told without a ceiling", async () => {
		const r = await rig(deckWith("a"));
		const told: unknown[][] = [];
		r.ui.saveFailed = (...args: unknown[]) => void told.push(args);
		edit(r, "b");
		r.file.read = () => Promise.reject(new Error("gone"));
		await r.doc.save();
		expect(told).toEqual([["gone"]]);
	});
});

describe("F09 the ceiling for copies", () => {
	it("F09 is finite, above what a file may unpack, and leaves the file ceilings as they were", () => {
		expect(COPY_LIMITS).toEqual({ jsonMax: 512 * MIB, totalMax: 512 * MIB });
		expect([DECK_JSON_MAX_BYTES, OPEN_MAX_BYTES]).toEqual([64 * MIB, 256 * MIB]);
	});

	it("F09 without anything injected, a deck.json over the 64 MiB of an open is read as a copy and not as a file", async () => {
		const bytes = await bytesOf(deckWith("a".repeat(DECK_JSON_MAX_BYTES)));
		await expect(deckFromBytes(bytes)).rejects.toMatchObject({ code: "tooLarge" });
		expect(await opensAsFile(bytes)).toBe(false);
		expect((await readCopyDeck(bytes) as { pages: unknown[] }).pages).toHaveLength(1);
	}, 30_000);

	it("F09 a copy over the ceiling for copies is refused too", async () => {
		const bytes = await bytesOf(deckWith(GROWN));
		await expect(readCopyDeck(bytes, { copy: SMALL })).rejects.toMatchObject({ code: "tooLarge" });
	});

	it("F09 whether bytes would open is about size only: bytes that are no deck are an error, not a no", async () => {
		expect(await opensAsFile(await bytesOf(deckWith("a")), { open: SMALL })).toBe(true);
		await expect(opensAsFile(new Uint8Array([1, 2, 3]).buffer)).rejects.toThrow();
	});
});

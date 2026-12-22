/* Tests added after the stage 4 mutation run (W17): the link rule (link-safety.ts), the link
 * reminders (link-scan.ts) and the capped zip reading (zip-read.ts). Each pins behaviour the older
 * tests left open at a boundary. */
import type JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { MIB, readCapped, sizeText, type Budget } from "../../src/core/io/zip-read";
import { DeckError } from "../../src/core/model/errors";
import { classifyUrl, isSafeUrl, linkHolders, type LinkClass } from "../../src/core/model/link-safety";
import { countElementLinks, removeLink, scanLinks } from "../../src/core/model/link-scan";
import type { Deck } from "../../src/core/model/types";

/** The characters the rule reads through: controls and spaces up to 0x20, 0x7f to 0x9f, and the
 *  invisible marks it lists. Written out again here, on purpose, as the reference to test against. */
const INVISIBLE = new Set<number>([0xad, 0xfeff]);
for (let c = 0x200b; c <= 0x200f; c++) INVISIBLE.add(c);
for (let c = 0x2028; c <= 0x202e; c++) INVISIBLE.add(c);
for (let c = 0x2060; c <= 0x2064; c++) INVISIBLE.add(c);
const skipped = (c: number): boolean => c <= 0x20 || (c >= 0x7f && c <= 0x9f) || INVISIBLE.has(c);

describe("W17 which characters are read through before the protocol is looked at", () => {
	it("W17 every character the rule lists hides a script protocol, and the character next to each range does not", () => {
		const wrong: string[] = [];
		const check = (c: number): void => {
			const ch = String.fromCharCode(c);
			// A character that can belong to a protocol name changes the name instead of hiding it.
			if (!skipped(c) && /[a-z0-9+.:-]/i.test(ch)) return;
			const got = classifyUrl(`java${ch}script:x`);
			const want: LinkClass = skipped(c) ? "blocked" : "ok";
			if (got !== want) wrong.push(`U+${c.toString(16)} ${got} (wanted ${want})`);
		};
		for (let c = 0x21; c < 0x2100; c++) if (c < 0xd800 || c > 0xdfff) check(c);
		check(0xfeff);
		check(0xfefe);
		check(0xff00);
		expect(wrong).toEqual([]);
	});

	it("W17 the ends of each range: 0xad, 0x200b, 0x200f, 0x2028, 0x202e, 0x2060, 0x2064, 0xfeff, DEL and 0x9f hide; 0xa0, 0x200a, 0x2010, 0x2027, 0x202f, 0x205f, 0x2065, 0xa0 do not", () => {
		for (const c of [0xad, 0x200b, 0x200f, 0x2028, 0x202e, 0x2060, 0x2064, 0xfeff, 0x7f, 0x9f]) expect(classifyUrl(`java${String.fromCharCode(c)}script:x`)).toBe("blocked");
		for (const c of [0xa0, 0x200a, 0x2010, 0x2027, 0x202f, 0x205f, 0x2065]) expect(classifyUrl(`java${String.fromCharCode(c)}script:x`)).toBe("ok");
	});
});

describe("W17 character references", () => {
	it("W17 a reference to a code point beyond Unicode is dropped, not thrown on", () => {
		expect(classifyUrl("java&#1114112;script:x")).toBe("blocked");
		expect(classifyUrl("java&#x110000;script:x")).toBe("blocked");
		expect(classifyUrl("java&#99999999999999999999;script:x")).toBe("blocked");
		expect(isSafeUrl("&#1114112;javascript:x")).toBe(false);
	});

	it("W17 the last code point of Unicode is a character like any other and hides nothing", () => {
		expect(classifyUrl("java&#x10ffff;script:x")).toBe("ok");
		expect(classifyUrl("java&#1114111;script:x")).toBe("ok");
	});
});

describe("W17 file addresses that name a host", () => {
	it("W17 the host is read to its end when nothing follows it", () => {
		expect(classifyUrl("file://localhost")).toBe("unusual");
		expect(classifyUrl("file://LOCALHOST")).toBe("unusual");
		expect(classifyUrl("file://c:")).toBe("unusual");
		expect(classifyUrl("file://c|")).toBe("unusual");
		expect(classifyUrl("file://server")).toBe("network");
	});

	it("W17 a drive letter is the whole host: more before or after it is another computer", () => {
		expect(classifyUrl("file://c:/x")).toBe("unusual");
		expect(classifyUrl("file://c|/x")).toBe("unusual");
		expect(classifyUrl("file://server:/x")).toBe("network");
		expect(classifyUrl("file://c:80/x")).toBe("network");
		expect(classifyUrl("file://ab:/x")).toBe("network");
		expect(classifyUrl("file://host:")).toBe("network");
	});
});

describe("W17 the protocol is only read at the start", () => {
	it("W17 a colon later in a path or after other characters is not a protocol", () => {
		expect(classifyUrl("../x/y:z")).toBe("ok");
		expect(classifyUrl("報告a:x")).toBe("ok");
		expect(classifyUrl("dir/javascript:x")).toBe("ok");
		expect(isSafeUrl("dir/data:text/html,x")).toBe(true);
	});
});

describe("W17 where a link can be", () => {
	it("W17 paragraphs and cells that are not objects hold no place", () => {
		const keys = linkHolders({ paras: ["x", null, { runs: [{}, 3] }], cells: [["y", { runs: [{}] }], 5] }).map((h) => h.key);
		expect(keys).toEqual(["", "p2.0", "c0.1.0"]);
	});
});

const deckOf = (...elements: unknown[]): Deck => ({ format: "deckjson", version: 1, pages: [{ id: "p1", elements }] }) as unknown as Deck;
const net = { url: "\\\\server\\share\\a.pdf" };

describe("W17 the reminders list", () => {
	it("W17 an element or a page without an id is reported with an empty id", () => {
		const spots = scanLinks({ pages: [{ elements: [{ link: net }] }] });
		expect(spots).toEqual([{ page: "", id: "", key: "", url: net.url, kind: "network" }]);
		expect(countElementLinks([{ link: net }, { id: "x", link: { url: "https://a.example" } }])).toBe(1);
	});

	it("W17 taking a link off passes over elements that are not objects", () => {
		const deck = deckOf(null, 5, "x", { id: "a", link: net });
		expect(removeLink(deck, { page: "p1", id: "a", key: "" })).toBe(true);
		expect((deck.pages[0]?.elements[3] as unknown as Record<string, unknown>).link).toBeUndefined();
	});

	it("W17 a place that is not in the element is not found, and nothing is thrown", () => {
		const deck = deckOf({ id: "a", link: net });
		expect(removeLink(deck, { page: "p1", id: "a", key: "p9.9" })).toBe(false);
		expect(removeLink(deck, { page: "p1", id: "zz", key: "" })).toBe(false);
		expect(removeLink(deck, { page: "nope", id: "a", key: "" })).toBe(false);
		expect((deck.pages[0]?.elements[0] as unknown as Record<string, unknown>).link).toEqual(net);
	});
});

describe("W17 the size in a message", () => {
	it("W17 sizes in bytes stay bytes unless they are a whole number of KiB or MiB", () => {
		expect(sizeText(0)).toBe("0 bytes");
		expect(sizeText(500)).toBe("500 bytes");
		expect(sizeText(1023)).toBe("1023 bytes");
		expect(sizeText(1024)).toBe("1 KiB");
		expect(sizeText(1500)).toBe("1500 bytes");
		expect(sizeText(1536)).toBe("1536 bytes");
		expect(sizeText(MIB)).toBe("1 MiB");
		expect(sizeText(MIB + 1024)).toBe("1025 KiB");
		expect(sizeText(MIB + 1)).toBe("1048577 bytes");
		expect(sizeText(64 * MIB)).toBe("64 MiB");
	});
});

/** An entry whose stream the test drives by hand. */
function fakeEntry() {
	const on: Record<string, (arg?: unknown) => void> = {};
	let paused = 0;
	const stream = {
		on(event: string, fn: (arg?: unknown) => void) {
			on[event] = fn;
			return stream;
		},
		pause() {
			paused++;
			return stream;
		},
		resume: () => stream,
	};
	const entry = { internalStream: () => stream } as unknown as JSZip.JSZipObject;
	return { entry, emit: (event: string, arg?: unknown) => on[event]?.(arg), paused: () => paused };
}

describe("W17 reading an entry takes its bytes out of the budget once", () => {
	it("W17 an entry that ends twice is counted once", async () => {
		const f = fakeEntry();
		const budget: Budget = { total: 100, left: 100 };
		const read = readCapped(f.entry, 50, budget);
		f.emit("data", new Uint8Array(10));
		f.emit("end");
		f.emit("end");
		expect((await read).length).toBe(10);
		expect(budget.left).toBe(90);
	});

	it("W17 an entry that failed is not counted when its stream still ends", async () => {
		const f = fakeEntry();
		const budget: Budget = { total: 100, left: 100 };
		const read = readCapped(f.entry, 50, budget);
		f.emit("data", new Uint8Array(10));
		f.emit("error", new Error("broken"));
		f.emit("end");
		await expect(read).rejects.toThrow("broken");
		expect(budget.left).toBe(100);
	});

	it("W17 an entry that went over is not counted when its stream still ends, and the stream is stopped", async () => {
		const f = fakeEntry();
		const budget: Budget = { total: 100, left: 100 };
		const read = readCapped(f.entry, 20, budget);
		f.emit("data", new Uint8Array(10));
		f.emit("data", new Uint8Array(11));
		f.emit("end");
		const err = await read.then(
			() => null,
			(e: unknown) => e,
		);
		expect(err).toBeInstanceOf(DeckError);
		expect(f.paused()).toBe(1);
		expect(budget.left).toBe(100);
	});

	it("W17 the ceiling a message names is the entry's own when the budget left is exactly that much, the whole budget when less is left", async () => {
		const own = fakeEntry();
		const same = readCapped(own.entry, 50, { total: 100, left: 50 });
		own.emit("data", new Uint8Array(60));
		expect(((await same.then(null, (e: unknown) => e)) as DeckError).params).toEqual(["50 bytes"]);
		const less = fakeEntry();
		const short = readCapped(less.entry, 50, { total: 100, left: 40 });
		less.emit("data", new Uint8Array(45));
		expect(((await short.then(null, (e: unknown) => e)) as DeckError).params).toEqual(["100 bytes"]);
	});

	it("W17 a chunk that comes after the ceiling was passed is not held and does not stop the stream twice", async () => {
		const f = fakeEntry();
		const read = readCapped(f.entry, 20);
		f.emit("data", new Uint8Array(30));
		f.emit("data", new Uint8Array(1));
		await expect(read).rejects.toBeInstanceOf(DeckError);
		expect(f.paused()).toBe(1);
	});
});

import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { DeckError } from "../../src/core/model/errors";
import { readCapped, sizeText, type Budget } from "../../src/core/io/zip-read";
import { deflatedEntry, MIB, rawZip, storedEntry, zerosPacked, type RawEntry } from "./zip-bomb";

// F04: one entry of a zip read with a ceiling. The unpacking has to stop when it goes over, not
// after it has finished, so these tests count what came out of the entry.

const bytesOf = (n: number): Uint8Array => Uint8Array.from({ length: n }, (_, i) => (i * 31 + 7) & 255);

async function entryOf(entries: RawEntry[], name = "a"): Promise<JSZip.JSZipObject> {
	const f = (await JSZip.loadAsync(rawZip(entries))).file(name);
	if (!f) throw new Error("no such entry");
	return f;
}
const refused = async (p: Promise<unknown>): Promise<DeckError> => {
	const e = await p.then(
		() => null,
		(err: unknown) => err,
	);
	expect(e).toBeInstanceOf(DeckError);
	return e as DeckError;
};

describe("F04 sizeText", () => {
	it("F04 sizes are told in whole MiB or KiB when they are, in bytes otherwise", () => {
		expect(sizeText(64 * MIB)).toBe("64 MiB");
		expect(sizeText(MIB)).toBe("1 MiB");
		expect(sizeText(1024)).toBe("1 KiB");
		expect(sizeText(3 * 1024)).toBe("3 KiB");
		expect(sizeText(1500)).toBe("1500 bytes");
		expect(sizeText(MIB + 1)).toBe("1048577 bytes");
		expect(sizeText(10)).toBe("10 bytes");
	});
});

describe("F04 readCapped", () => {
	it("F04 an entry under the ceiling is read whole, stored or deflated", async () => {
		const data = bytesOf(100_000);
		expect(await readCapped(await entryOf([storedEntry("a", data)]), 200_000)).toEqual(data);
		expect(await readCapped(await entryOf([deflatedEntry("a", data)]), 200_000)).toEqual(data);
	});

	it("F04 an entry of exactly the ceiling is read, one byte more is refused", async () => {
		const data = bytesOf(50_000);
		const entry = await entryOf([deflatedEntry("a", data)]);
		expect(await readCapped(entry, 50_000)).toEqual(data);
		const err = await refused(readCapped(await entryOf([deflatedEntry("a", data)]), 49_999));
		expect(err.code).toBe("tooLarge");
		expect(err.params).toEqual(["49999 bytes"]);
	});

	it("F04 an empty entry is read as empty", async () => {
		expect(await readCapped(await entryOf([storedEntry("a", new Uint8Array(0))]), 10)).toEqual(new Uint8Array(0));
	});

	it("F04 the unpacking stops when it goes over: a 512 MiB bomb is not unpacked to be measured", async () => {
		const entry = await entryOf([{ name: "a", packed: zerosPacked(512), method: 8, declared: 512 * MIB }]);
		let produced = 0;
		// Counts what the entry's stream hands out, which is what unpacking produces
		const counted = new Proxy(entry, {
			get(target, key) {
				if (key !== "internalStream") return Reflect.get(target, key) as unknown;
				return (type: string) => {
					const stream = (target as unknown as { internalStream(t: string): { on(e: string, fn: (...a: unknown[]) => void): unknown } }).internalStream(type);
					const on = stream.on.bind(stream);
					stream.on = (e, fn) => on(e, e === "data" ? (c: unknown, ...rest: unknown[]) => ((produced += (c as Uint8Array).length), fn(c, ...rest)) : fn);
					return stream;
				};
			},
		});
		const err = await refused(readCapped(counted, 4 * MIB));
		expect(err.message).toContain("4 MiB");
		// The ceiling, plus what one 16 KiB piece of packed data can unpack to (1032 to 1 at the most)
		expect(produced).toBeGreaterThan(4 * MIB);
		expect(produced).toBeLessThanOrEqual(4 * MIB + 17 * MIB);
	});

	it("F04 the size the zip declares is not believed: 10 bytes declared, 80 MiB inside, is refused as too large", async () => {
		const entry = await entryOf([{ name: "a", packed: zerosPacked(80), method: 8, declared: 10 }]);
		const err = await refused(readCapped(entry, MIB));
		expect(err.code).toBe("tooLarge");
	});

	it("F04 a huge declared size over a small honest entry changes nothing: the bytes that come out are what count", async () => {
		const data = bytesOf(1000);
		const e = deflatedEntry("a", data);
		const entry = await entryOf([{ ...e, declared: 4_000_000_000 }]);
		// JSZip itself finds the lie once the entry is unpacked; that is its error, not a refusal for size
		await expect(readCapped(entry, 2000)).rejects.not.toBeInstanceOf(DeckError);
	});

	it("F04 entries read with one budget share it: the second is refused when the two together are over", async () => {
		const zip = await JSZip.loadAsync(rawZip([storedEntry("a", bytesOf(600)), storedEntry("b", bytesOf(600)), storedEntry("c", bytesOf(300))]));
		const budget: Budget = { total: 1000, left: 1000 };
		const entry = (n: string): JSZip.JSZipObject => zip.file(n) as JSZip.JSZipObject;
		expect((await readCapped(entry("a"), 5000, budget)).length).toBe(600);
		expect(budget.left).toBe(400);
		const err = await refused(readCapped(entry("b"), 5000, budget));
		expect(err.params).toEqual(["1000 bytes"]);
		// What was refused took nothing from the budget, so a smaller entry still fits
		expect(budget.left).toBe(400);
		expect((await readCapped(entry("c"), 5000, budget)).length).toBe(300);
		expect(budget.left).toBe(100);
	});

	it("F04 the entry's own ceiling is the one told when it is lower than what is left of the budget", async () => {
		const entry = await entryOf([storedEntry("a", bytesOf(500))]);
		const err = await refused(readCapped(entry, 100, { total: 10_000, left: 10_000 }));
		expect(err.params).toEqual(["100 bytes"]);
	});

	it("F04 damaged packed data is an error of its own, and does not hang", async () => {
		const entry = await entryOf([{ name: "a", packed: Uint8Array.from([0xff, 0xff, 0xff, 0xff, 0xff]), method: 8, declared: 100 }]);
		await expect(readCapped(entry, MIB)).rejects.toBeInstanceOf(Error);
	});
});

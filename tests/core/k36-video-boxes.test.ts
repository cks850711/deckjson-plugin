// K36: MP4 and QuickTime files that send the player to another place, wherever they say so, and ordinary ones that do not.
// What WebKit really follows was tried in WebKit itself; here everything of the kind is refused.
import { describe, expect, it } from "vitest";
import { checkVideo } from "../../src/core/io/play-video";

type Bytes = Uint8Array;
const lat = (s: string): Bytes => Uint8Array.from(s, (c) => c.charCodeAt(0));
const cat = (...all: Bytes[]): Bytes => {
	const out = new Uint8Array(all.reduce((n, b) => n + b.length, 0));
	let at = 0;
	for (const b of all) {
		out.set(b, at);
		at += b.length;
	}
	return out;
};
const u32 = (n: number): Bytes => Uint8Array.of(n >>> 24, n >>> 16, n >>> 8, n);
const zeros = (n: number): Bytes => new Uint8Array(n);
/** A box that says it has `size` bytes, whatever it has. */
const sized = (size: number, type: string, ...body: Bytes[]): Bytes => cat(u32(size), lat(type), ...body);
const box = (type: string, ...body: Bytes[]): Bytes => sized(8 + body.reduce((n, b) => n + b.length, 0), type, ...body);
/** The same with its size in 8 bytes: `high` and `low`. */
const long = (high: number, low: number, type: string, ...body: Bytes[]): Bytes => cat(u32(1), lat(type), u32(high), u32(low), ...body);
const many = (n: number, one: Bytes): Bytes => cat(...Array.from({ length: n }, () => one));

const URL_ = "http://other.example/a.mp4\0";
const rdrf = box("rdrf", zeros(4), lat("url "), u32(URL_.length), lat(URL_));
const rmra = box("rmra", box("rmda", rdrf));
const ref = box("moov", rmra);
const ftyp = box("ftyp", lat("isom\0\0\0\0isom"));
const entry = (type: string, flags: number, more = ""): Bytes => box(type, u32(flags), lat(more));
const dref = (count: number, ...entries: Bytes[]): Bytes => box("dref", zeros(4), u32(count), ...entries);
/** A movie box with two tracks; `list` says where the content of the second one is. */
const movie = (list: Bytes = dref(1, entry("url ", 1)), ...more: Bytes[]): Bytes => {
	const trak = (d: Bytes) => box("trak", box("tkhd", zeros(84)), box("mdia", box("mdhd", zeros(24)), box("minf", box("dinf", d), box("stbl", box("stsd", zeros(90)), box("stco", zeros(40))))));
	return box("moov", box("mvhd", zeros(100)), trak(dref(1, entry("url ", 1))), trak(list), ...more);
};
const data = box("mdat", lat("rmra and dref and moov".repeat(20)));
const plays = (b: Bytes) => checkVideo(new Blob([b as BlobPart], { type: "video/mp4" }));

describe("K36 a file that sends the player elsewhere is refused", () => {
	it.each<[string, Bytes]>([
		["after boxes of other kinds", cat(box("skip", zeros(9)), box("uuid", zeros(20)), box("zzzz", zeros(70000)), ref)],
		["after a box with its size in 8 bytes", cat(ftyp, long(0, 66, "mdat", zeros(50)), ref)],
		["after 9,000 small boxes", cat(ftyp, many(9000, box("free")), ref)],
		["after more boxes than are looked at", cat(ftyp, many(12000, box("free")), ref)],
		["after more boxes of no known kind than are looked at", cat(many(12000, box("zzzz")), ref)],
		["beside a real movie", movie(undefined, rmra)],
		["behind 12,000 boxes of a movie", movie(undefined, many(12000, box("free")), rmra)],
		["in a second movie box", cat(ftyp, movie(), data, ref)],
		["before a real movie", cat(ftyp, ref, data, movie())],
		["deeper in the movie", movie(undefined, box("udta", box("meta", zeros(4), rmra)))],
		["in a movie box as far as the end", cat(ftyp, sized(0, "moov", rmra))],
		["in a movie box as far as the end, after a box of no known kind", cat(box("zzzz"), sized(0, "moov", rmra))],
		["in a movie box with its size in 8 bytes", long(0, 16 + rmra.length, "moov", rmra)],
		["with its size in 8 bytes", box("moov", long(0, 16 + rmra.length - 8, "rmra", rmra.subarray(8)))],
		["behind a box of no size in the movie", box("moov", zeros(4), rmra)],
		["with a size that is too large", box("moov", sized(5000, "rmra", rmra.subarray(8)))],
		["with no size", box("moov", sized(0, "rmra", rmra.subarray(8)))],
		["in a movie box larger than the file", sized(5000, "moov", rmra)],
		["in a movie box that ends too early", sized(8, "moov", rmra)],
		["without a movie box", cat(ftyp, rmra)],
		["only the inner box", box("moov", rdrf)],
		["after content as far as the end", cat(ftyp, sized(0, "mdat", zeros(9)), ref)],
		["after a box larger than the file", cat(ftyp, sized(0x7fffffff, "mdat", zeros(9)), ref)],
		["after a box that large, in 8 bytes", cat(ftyp, long(0xffffffff, 0xfffffff0, "mdat"), ref)],
		["after a box of no size in 8 bytes", cat(ftyp, long(0, 0, "mdat"), ref)],
		["after a box smaller than its head", cat(ftyp, sized(4, "free"), ref)],
		["inside an empty stretch, without a movie", cat(ftyp, box("free", ref))],
		["a packed movie box", box("moov", box("cmov", box("dcom", lat("zlib")), box("cmvd", zeros(40))))],
	])("K36 a reference movie %s", async (_name, file) => {
		expect(await plays(file)).toBe(false);
	});

	it.each<[string, Bytes]>([
		["an address", dref(1, entry("url ", 0, URL_))],
		["a name", dref(1, entry("urn ", 0, URL_))],
		["an alias", dref(1, entry("alis", 0, "\0\0\0\0"))],
		["a resource", dref(1, entry("rsrc", 0, "\0\0\0\0"))],
		["an address with another flag", dref(1, entry("url ", 2, URL_))],
		["the second of two", dref(2, entry("url ", 1), entry("url ", 0, URL_))],
		["one more than it says", dref(1, entry("url ", 1), entry("url ", 0, URL_))],
		["fewer than it says", dref(2, entry("url ", 1))],
		["far fewer than it says", dref(0xffffffff, entry("url ", 1))],
		["an entry of no size", dref(1, sized(0, "url ", u32(1)))],
		["an entry larger than the list", dref(1, sized(500, "url ", u32(1)))],
		["a list with its size in 8 bytes", long(0, 24 + 12 + URL_.length, "dref", zeros(4), u32(1), entry("url ", 0, URL_))],
		["a list as far as the end", sized(0, "dref", zeros(4), u32(1), entry("url ", 0, URL_))],
	])("K36 a track whose content is in another file: %s", async (_name, list) => {
		expect(await plays(cat(ftyp, movie(list), data))).toBe(false);
	});

	it("K36 a movie box of more than 64 MB, or one file of 64 MB without any", async () => {
		const huge = zeros(64 * 1024 * 1024 + 1);
		expect([await plays(box("moov", huge)), await plays(cat(ftyp, sized(4, "free"), huge))]).toEqual([false, false]);
	});
});

describe("K36 ordinary videos are played", () => {
	const part = cat(box("moof", box("mfhd", zeros(8))), box("mdat", zeros(30)));
	it.each<[string, Bytes]>([
		["the movie box last", cat(ftyp, box("free"), data, movie())],
		["the movie box first", cat(ftyp, movie(), data)],
		["old QuickTime, without a first box", cat(box("wide"), data, movie())],
		["content with its size in 8 bytes", cat(ftyp, long(0, 16 + 500, "mdat", zeros(500)), movie())],
		["content as far as the end", cat(ftyp, movie(), sized(0, "mdat", zeros(500)))],
		["cut off in its content", cat(ftyp, movie(), sized(9000, "mdat", zeros(500)))],
		["in pieces", cat(ftyp, movie(), many(20, part))],
		["in more pieces than are looked at", cat(ftyp, movie(), many(6000, part))],
		["an alias that says this file", cat(ftyp, movie(dref(1, entry("alis", 1))), data)],
		["a list of two that are this file", cat(ftyp, movie(dref(2, entry("url ", 1), entry("alis", 1))), data)],
		["a list with its size in 8 bytes that is this file", cat(ftyp, movie(long(0, 24 + 12, "dref", zeros(4), u32(1), entry("url ", 1))), data)],
		["a list as far as the end that is this file", cat(ftyp, data, box("moov", sized(0, "dref", zeros(4), u32(1), entry("url ", 1))))],
		["a list of nothing", cat(ftyp, movie(dref(0)), data)],
		["numbers that look like a name", cat(ftyp, movie(undefined, box("stco", lat("rmrarmrarmradrefdrefcmovcmov"))), data)],
		["the names in the content", cat(ftyp, box("mdat", ref, movie(dref(1, entry("url ", 0, URL_)))), movie())],
	])("K36 %s", async (_name, file) => {
		expect(await plays(file)).toBe(true);
	});

	it("K36 only the heads of the boxes and the movie box are read", async () => {
		const blob = new Blob([cat(ftyp, box("mdat", zeros(3_000_000)), movie()) as BlobPart]);
		const slice = blob.slice.bind(blob);
		let read = 0;
		blob.slice = (from, to, type) => {
			const part = slice(from, to, type);
			read += part.size;
			return part;
		};
		expect([await checkVideo(blob), read < 20_000]).toEqual([true, true]);
	});
});

describe("K36 random boxes", () => {
	const NAMES = ["ftyp", "moov", "moov", "trak", "mdia", "minf", "dinf", "dref", "url ", "alis", "rmda", "rdrf", "free", "mdat", "uuid", "moof", "zzzz"];
	const world = (seed: number) => {
		let x = Math.imul(seed, 2654435761) >>> 0;
		const rnd = (n: number): number => {
			x = (Math.imul(x, 1103515245) + 12345) >>> 0;
			return (x >>> 8) % n;
		};
		const noise = (n: number): Bytes => Uint8Array.from({ length: n }, () => rnd(4) && rnd(256));
		const some = (depth: number): Bytes => {
			const body = depth < 4 && rnd(3) ? cat(...Array.from({ length: rnd(4) }, () => some(depth + 1))) : noise(rnd(60));
			const type = NAMES[rnd(NAMES.length)] ?? "free";
			const odd = rnd(14);
			if (odd === 0) return sized([0, 1, 2, 7, 9, 200, 0x7fffffff, 0xffffffff][rnd(8)] ?? 0, type, body);
			return odd === 1 ? long(rnd(3) ? 0 : 0xffffffff, rnd(3) ? 16 + body.length : rnd(20), type, body) : box(type, body);
		};
		return { rnd, noise, some };
	};

	it("K36 whatever the file, the answer comes, and it is no when a reference movie is in its movie box", async () => {
		const told = { yes: 0, no: 0 };
		for (let seed = 1; seed <= 1500; seed++) {
			const { rnd, noise, some } = world(seed);
			const row = (n: number): Bytes => cat(...Array.from({ length: rnd(n) }, () => some(0)));
			const free = cat(rnd(2) ? ftyp : zeros(0), row(4), rnd(3) ? zeros(0) : noise(rnd(40)));
			const answer = await plays(free);
			told[answer ? "yes" : "no"]++;
			/* Before it only boxes that say what they have, so that the movie box is reached. */
			const before = cat(ftyp, ...Array.from({ length: rnd(5) }, () => box(NAMES[11 + rnd(6)] ?? "free", noise(rnd(5000)))));
			const bad = cat(before, box("moov", noise(rnd(30)), row(3), rmra, row(3)), row(3));
			expect([seed, await plays(bad)]).toEqual([seed, false]);
			/* One byte changed anywhere, or cut off: still an answer. */
			const broken = bad.slice(0, rnd(3) ? bad.length : rnd(bad.length));
			if (broken.length) broken[rnd(broken.length)] = rnd(256);
			expect(typeof (await plays(broken))).toBe("boolean");
		}
		expect([told.yes > 200, told.no > 200]).toEqual([true, true]);
	});
});

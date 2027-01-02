/* K36: what a video file says about the size of its boxes, when it is made to keep the plugin busy, and when the size is
 * in 8 bytes. Both from the third review of 2027-01-02. */
import { expect, it } from "vitest";
import { checkVideo } from "../../src/core/io/play-video";

/** A movie box of `bytes` full of file lists, each of which says it goes on to the end of the file. */
const lists = (bytes: number): Blob => {
	const n = Math.floor(bytes / 28);
	const b = new Uint8Array(8 + n * 28);
	const v = new DataView(b.buffer);
	const put = (at: number, s: string) => {
		for (let i = 0; i < 4; i++) b[at + i] = s.charCodeAt(i);
	};
	v.setUint32(0, b.length);
	put(4, "moov");
	for (let k = 0, p = 8; k < n; k++, p += 28) {
		v.setUint32(p, 28);
		put(p + 4, "url ");
		v.setUint32(p + 8, 1);
		put(p + 16, "dref");
	}
	return new Blob([b], { type: "video/mp4" });
};
const box = (type: string, body = ""): string => `\0\0\0${String.fromCharCode(body.length + 8)}${type}${body}`;
const blob = (s: string, ...more: BlobPart[]) => new Blob([Uint8Array.from(s, (c) => c.charCodeAt(0)), ...more]);

it("K36 a movie box of 2 MB made of file lists that never end is refused in less than a second", async () => {
	const t = performance.now();
	expect(await checkVideo(lists(2_000_000))).toBe(false);
	expect(performance.now() - t).toBeLessThan(1000);
}, 120_000);

it("K36 a reference movie with its size in 8 bytes, after a box of no known kind, is refused", async () => {
	const rmra = box("rmra", box("rmda", box("rdrf", "\0\0\0\0url \0\0\0\x04abc\0")));
	expect(await checkVideo(blob(`${box("zzzz")}\0\0\0\x01moov\0\0\0\0\0\0\0${String.fromCharCode(16 + rmra.length)}${rmra}`))).toBe(false);
});

it("K36 an ordinary large video, its content (70 MB) with its size in 8 bytes, is played", async () => {
	const n = 70 * 1024 * 1024;
	const size = n + 16;
	const bytes = [size >>> 24, (size >>> 16) & 255, (size >>> 8) & 255, size & 255].map((c) => String.fromCharCode(c)).join("");
	const video = blob(`${box("ftyp", "isom\0\0\0\0isom")}\0\0\0\x01mdat\0\0\0\0${bytes}`, new Uint8Array(n), blob(box("moov", box("mvhd"))));
	expect(await checkVideo(video)).toBe(true);
});

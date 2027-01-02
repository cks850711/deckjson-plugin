/* K36, from the review: a QuickTime reference movie (moov/rmra/rmda/rdrf) is a list of addresses too. WebKit follows it. */
import { expect, it } from "vitest";
import { checkVideo } from "../../src/core/io/play-video";

const box = (type: string, body: string): string => `\0\0${String.fromCharCode((body.length + 8) >> 8, (body.length + 8) & 255)}${type}${body}`;
const url = "http://other.example/a.mp4\0";
const ref = box("moov", box("rmra", box("rmda", box("rdrf", `\0\0\0\0url \0\0\0${String.fromCharCode(url.length)}${url}`))));
it.each([["bare", ref], ["after ftyp", box("ftyp", "isom\0\0\0\0isom") + ref], ["after wide", box("wide", "") + ref], ["far in", box("free", "\0".repeat(9000)) + ref]])("K36 a reference movie is refused: %s", async (_n, s) => {
	expect(await checkVideo(new Blob([Uint8Array.from(s, (c) => c.charCodeAt(0))], { type: "video/mp4" }))).toBe(false);
});

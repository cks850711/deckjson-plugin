// K36: what a video element may be given. Chrome takes a text that begins with "#EXTM3U" for a list of addresses whatever
// its name and type say, and asks other servers for them.
import { describe, expect, it } from "vitest";
import { checkVideo, setVideo } from "../../src/core/io/play-video";

const LIST = "#EXTM3U\n#EXTINF:10,\nhttp://other.example/a.ts\n";
const utf16 = (s: string, mark: number[], big = false): Uint8Array => new Uint8Array([...mark, ...Array.from(s).flatMap((c) => (big ? [0, c.charCodeAt(0)] : [c.charCodeAt(0), 0]))]);

function giver() {
	const given: Blob[] = [];
	const node = { src: "" };
	const win = { URL: { createObjectURL: (b: Blob | MediaSource) => `blob:${String(given.push(b as Blob))}` } };
	return { given, node, give: (blob: Blob, name = "a.mp4") => setVideo(win, node, blob, name) };
}

describe("K36 a list of addresses is never given to a video element", () => {
	it.each<[string, string | Uint8Array]>([
		["HLS", LIST],
		["HLS in small letters", LIST.toLowerCase()],
		["HLS without its first line", "#EXTINF:10,\nhttp://other.example/a.ts"],
		["HLS after a byte order mark", new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(LIST)])],
		["HLS after white space", `\r\n \t${LIST}`],
		["HLS after zeros", `\0\0${LIST}`],
		["HLS in UTF-16, little end first", utf16(LIST, [0xff, 0xfe])],
		["HLS in UTF-16, big end first", utf16(LIST, [0xfe, 0xff], true)],
		["HLS in UTF-16 without a mark", utf16(LIST, [])],
		["white space as far as it is read", " ".repeat(5000) + LIST],
		["DASH", '<?xml version="1.0"?><MPD/>'],
		["DASH without the XML line", "<MPD/>"],
		["SMIL", "<smil/>"],
		["ASX", "<ASX version='3.0'/>"],
		["PLS", "[playlist]\nFile1=http://other.example/a"],
		["an RTSP text", "RTSPtext\nrtsp://other.example/a"],
		["a SMIL text", "SMILtext<smil/>"],
	])("K36 %s", async (_name, content) => {
		const g = giver();
		const blob = new Blob([content as BlobPart], { type: "video/mp4" });
		expect([await checkVideo(blob), g.give(blob), g.node.src, g.given.length]).toEqual([false, null, "", 0]);
		/* The answer stays the same. */
		expect([await checkVideo(blob), g.give(blob)]).toEqual([false, null]);
	});
});

describe("K36 anything else is played as before", () => {
	it.each<[string, string | number[]]>([
		["an MP4", "\0\0\0\x18ftypisom"],
		["an old QuickTime file", "\0\0\0\x08wide"],
		["a WebM", [0x1a, 0x45, 0xdf, 0xa3, 1]],
		["another kind", "RIFF\0\0\0\0AVI "],
		["a list further on", `\0\0\0\x18ftypisom\0\0\0\0isommp42${LIST}`],
		["nothing", ""],
	])("K36 %s", async (_name, content) => {
		const g = giver();
		const blob = new Blob([typeof content === "string" ? content : new Uint8Array(content)], { type: "video/mp4" });
		expect([await checkVideo(blob), g.give(blob), g.node.src]).toEqual([true, "blob:1", "blob:1"]);
		expect(g.given[0]).toBe(blob);
	});

	it("K36 one that was not looked at, or cannot be read, is not given", async () => {
		const g = giver();
		const blob = new Blob(["x"], { type: "video/mp4" });
		expect([g.give(blob), g.given.length]).toEqual([null, 0]);
		Object.defineProperty(blob, "slice", { value: () => ({ arrayBuffer: () => Promise.reject(new Error("gone")) }) });
		expect([await checkVideo(blob), g.give(blob)]).toEqual([false, null]);
	});

	it.each([
		["a.mp4", "video/mp4"], ["a.M4V", "video/mp4"], ["a.b.mov", "video/quicktime"], ["a.webm", "video/webm"],
		["a.m3u8", ""], ["a", ""], ["a.constructor", ""],
	])("K36 the type of %s comes from its name", async (name, type) => {
		const g = giver();
		const blob = new Blob(["xyz"], { type: "application/vnd.apple.mpegurl" });
		await checkVideo(blob);
		g.give(blob, name);
		expect([g.given[0]?.type, await g.given[0]?.text()]).toEqual([type, "xyz"]);
	});
});

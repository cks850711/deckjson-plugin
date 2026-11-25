// @vitest-environment happy-dom
// The whole export in a DOM implementation, without the browser the comparison harness uses: the
// package must open, and a foreign deck's web addresses must never be requested while exporting.
import JSZip from "jszip";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exportPptx } from "../../src/core/export/pptx";

const WEB = "https://tracker.example.invalid/p.png";
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const seen: string[] = [];
const SRC = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");

beforeEach(() => {
	seen.length = 0;
	Object.defineProperty(HTMLImageElement.prototype, "src", {
		configurable: true,
		get(this: HTMLImageElement): unknown {
			return SRC?.get?.call(this);
		},
		set(this: HTMLImageElement, v: unknown) {
			seen.push(String(v));
		},
	});
	vi.spyOn(globalThis, "fetch").mockImplementation((u) => {
		seen.push(u instanceof Request ? u.url : u.toString());
		return Promise.reject(new Error("no requests"));
	});
	vi.spyOn(XMLHttpRequest.prototype, "open").mockImplementation((_m: string, u: string | URL) => {
		seen.push(String(u));
	});
});
afterEach(() => {
	if (SRC) Object.defineProperty(HTMLImageElement.prototype, "src", SRC);
	vi.restoreAllMocks();
});

const deck = {
	format: "deckjson",
	version: 1,
	title: "Sample",
	pages: [
		{
			id: "p1",
			bgImage: WEB,
			notes: "Note A",
			elements: [
				{ id: "t1", type: "text", x: 10, y: 10, w: 200, h: 40, text: "Item 1", link: { url: WEB } },
				{ id: "i2", type: "image", x: 60, y: 60, w: 40, h: 40, dataUrl: PNG },
				{ id: "v1", type: "video", mode: "online", x: 10, y: 110, w: 160, h: 90, embed: "https://www.youtube.com/watch?v=abcdefghijk", cover: WEB },
			],
		},
	],
};

describe("X01 export without requests", () => {
	it("X01 exports a deck with web addresses without requesting any of them", async () => {
		const { bytes } = await exportPptx(deck, { doc: document, lang: "en", now: new Date(2026, 0, 2) });
		expect(seen).toEqual([]);
		const zip = await JSZip.loadAsync(bytes);
		const slide = (await zip.file("ppt/slides/slide1.xml")?.async("string")) ?? "";
		expect(slide).toContain('name="t1"');
		expect(slide).toContain("<a:hlinkClick");
		// The image and the drawn cover of the video: the web cover and background are not used
		expect(Object.keys(zip.files).filter((n) => n.startsWith("ppt/media/") && !zip.files[n]?.dir)).toHaveLength(2);
		expect(await zip.file("ppt/notesSlides/notesSlide1.xml")?.async("string")).toContain("Note A");
	});

	it("X01 leaves out an image element with a web address, without a request", async () => {
		const bad = { ...deck, pages: [{ id: "p1", elements: [{ id: "i1", type: "image", x: 0, y: 0, w: 40, h: 40, dataUrl: WEB }] }] };
		const zip = await JSZip.loadAsync((await exportPptx(bad, { doc: document })).bytes);
		expect(seen).toEqual([]);
		expect(await zip.file("ppt/slides/slide1.xml")?.async("string")).not.toContain('name="i1"');
	});
});

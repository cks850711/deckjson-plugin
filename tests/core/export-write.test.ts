// @vitest-environment happy-dom
// Mutation tests for what pptx.ts writes around the pages: document properties, unknown elements,
// sections, backgrounds, hidden pages, notes, the master as layout or merged into pages, the
// language and clock, cleanup of the scratch node, and environments without a colour check.
import JSZip from "jszip";
import { describe, expect, it, vi } from "vitest";
import { exportPptx } from "../../src/core/export/pptx";
import { badName, bytesOf, chart, deckOf, exportZip, good, GIF_1PX, image, JPEG_1PX, page, PNG_1PX, read, text, type Rec } from "./export-zip-helpers";
import { installFakeCanvas } from "./render-dom";
import { zipEntries } from "./zip-entries";

installFakeCanvas();

describe("X01 mutation language, clock and defaults", () => {
	it("X01 without a language option the export speaks Chinese; a given language and a deck's own language win in turn", async () => {
		const deck = (extra: Rec = {}): Rec => deckOf([page("p1", [text("t")])], { title: "", ...extra });
		const dflt = await JSZip.loadAsync((await exportPptx(deck(), { doc: document })).bytes);
		expect(await read(dflt, "docProps/core.xml")).toContain("<dc:title>未命名簡報</dc:title>");
		expect(await read(dflt, "ppt/slides/slide1.xml")).toContain('lang="zh-TW"');
		const en = await exportZip(deck(), { lang: "en-GB" });
		expect(await read(en.zip, "ppt/slides/slide1.xml")).toContain('lang="en-GB"');
		expect(await read(en.zip, "ppt/slides/slide1.xml")).not.toContain("zh-TW");
		const own = await exportZip(deck({ lang: "fr-FR" }), { lang: "en-GB" });
		expect(await read(own.zip, "ppt/slides/slide1.xml")).toContain('lang="fr-FR"');
		expect(await read(own.zip, "ppt/slides/slide1.xml")).not.toContain("en-GB");
	});

	it("X01 the date footer shows the time passed in, not the current one", async () => {
		const now = new Date("2031-03-04T12:00:00Z");
		const { zip } = await exportZip(deckOf([page("p1", [text("t")])], { date: { fmt: "auto" } }), { now });
		const expected = now.toLocaleDateString("en");
		expect(expected).toContain("2031");
		expect(await read(zip, "ppt/slides/slide1.xml")).toContain(`<a:t>${expected}</a:t>`);
		const today = await exportZip(deckOf([page("p1", [text("t")])], { date: { fmt: "auto" } }));
		expect(await read(today.zip, "ppt/slides/slide1.xml")).toContain(`<a:t>${new Date().toLocaleDateString("en")}</a:t>`);
	});

	it("X01 the caller's default texts replace the built-in ones", async () => {
		const { zip } = await exportZip(deckOf([page("p1", [text("t")])], { title: "" }), { defaults: { untitled: "My default title" } });
		expect(await read(zip, "docProps/core.xml")).toContain("<dc:title>My default title</dc:title>");
	});
});

describe("X01 mutation what is written and what is cleaned up", () => {
	it("X01 hidden elements are not written", async () => {
		const { zip } = await exportZip(deckOf([page("p1", [text("shown"), { ...text("secret"), hidden: true }, { id: "hs", type: "shape", shape: "rect", x: 0, y: 50, w: 20, h: 20, fill: "FF0000", hidden: true }])]));
		const xml = await read(zip, "ppt/slides/slide1.xml");
		expect(xml).toContain('name="shown"');
		expect(xml).not.toContain('name="secret"');
		expect(xml).not.toContain('name="hs"');
	});

	it("X01 a local video without a cover gets a drawn one, an image without alt text has no path or hash as its description", async () => {
		const video = { id: "v", type: "video", mode: "local", x: 0, y: 0, w: 320, h: 180, src: { name: "clip.mp4" } };
		// The test canvas draws nothing and has no picture to give back; this one gives a recognizable picture
		const drawn = vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(GIF_1PX);
		let zip: JSZip;
		try {
			zip = (await exportZip(deckOf([page("p1", [video, image("im", PNG_1PX, 200)])]))).zip;
		} finally {
			drawn.mockRestore();
		}
		const xml = await read(zip, "ppt/slides/slide1.xml");
		const pics = [...xml.matchAll(/<p:pic>[\s\S]*?<\/p:pic>/g)].map((m) => m[0]);
		expect(pics).toHaveLength(2);
		const cover = pics.find((x) => x.includes('name="v"')) ?? "";
		const rid = /r:embed="([^"]+)"/.exec(cover)?.[1] ?? "";
		const rels = await read(zip, "ppt/slides/_rels/slide1.xml.rels");
		const target = new RegExp(`Id="${rid}"[^>]*Target="\\.\\./(media/[^"]+)"|Target="\\.\\./(media/[^"]+)"[^>]*Id="${rid}"`).exec(rels);
		const media = target?.[1] ?? target?.[2] ?? "";
		expect(media).not.toBe("");
		const bytes = await (zip.file(`ppt/${media}`) as JSZip.JSZipObject).async("uint8array");
		expect([...bytes]).toEqual([...bytesOf(GIF_1PX)]);
		expect(cover).toContain("Video to insert: clip.mp4");
		const plain = pics.find((x) => x.includes('name="im"')) ?? "";
		expect(plain).toContain('descr=""');
		expect(plain).not.toMatch(/descr="[^"]+"/);
	});

	it("X01 the scratch node used for drawing is removed afterwards, also when the export fails and when it is retried", async () => {
		const before = document.body.querySelectorAll("*").length;
		await exportPptx(deckOf([page("p1", [chart("c", good), text("t")])]), { doc: document, lang: "en" });
		expect(document.body.querySelectorAll("*").length).toBe(before);
		await exportPptx(deckOf([page("p1", [chart("c", badName, { native: true })])]), { doc: document, lang: "en" });
		expect(document.body.querySelectorAll("*").length).toBe(before);
		const host = document.createElement("div");
		document.body.appendChild(host);
		const withHost = document.body.querySelectorAll("*").length;
		await exportPptx(deckOf([page("p1", [chart("c", good)])]), { doc: document, host, lang: "en" });
		expect(host.children).toHaveLength(0);
		expect(document.body.querySelectorAll("*").length).toBe(withHost);
		// A failure inside the export still removes it
		const doc = new Proxy(document, {
			get(target, key) {
				if (key === "defaultView") return new Proxy(window, { get: (w, k) => (k === "DOMParser" ? function () { throw new Error("no parser"); } : Reflect.get(w, k, w) as unknown) });
				const v = Reflect.get(target, key, target) as unknown;
				return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
			},
		});
		await expect(exportPptx(deckOf([page("p1", [text("t")])]), { doc, lang: "en" })).rejects.toThrow();
		expect(document.body.querySelectorAll("*").length).toBe(withHost);
	});

	it("X01 transitions are written on the slides that have one, not on the others", async () => {
		const { zip } = await exportZip(deckOf([page("p1", [text("a")], { transition: { type: "fade" } }), page("p2", [text("b")])]));
		expect(await read(zip, "ppt/slides/slide1.xml")).toContain('<p:transition spd="med"><p:fade/></p:transition>');
		expect(await read(zip, "ppt/slides/slide2.xml")).not.toContain("<p:transition");
	});

	it("X01 slides from the tenth on get the same repairs: footer placeholders and fixed fonts", async () => {
		const pages = Array.from({ length: 12 }, (_, i) => page(`p${i + 1}`, [text(`t${i + 1}`)]));
		const { zip } = await exportZip(deckOf(pages, { pageNum: {} }));
		for (const n of [1, 9, 10, 11, 12]) {
			const xml = await read(zip, `ppt/slides/slide${n}.xml`);
			expect(xml, `slide ${n}`).toContain('type="sldNum"');
			expect(xml, `slide ${n}`).toContain(`<a:t>${n}</a:t>`);
			expect(xml, `slide ${n}`).toContain('<a:latin typeface="Arial"/>');
		}
	});

	it("X01 a flattened master's shapes get their repairs on every page that shows them, however the pages before it opted out", async () => {
		const grad = { id: "g", type: "shape", shape: "rect", x: 0, y: 0, w: 50, h: 50, fill: "00FF00", grad: { type: "linear", angle: 0, stops: [{ pos: 0, color: "FF0000" }, { pos: 100, color: "0000FF" }] } };
		const { zip } = await exportZip(deckOf([page("p1", [text("a")], { noMaster: true }), page("p2", [text("b")])], { master: { on: true, flatten: true, elements: [grad] } }));
		expect(await read(zip, "ppt/slides/slide1.xml")).not.toContain("<a:gradFill");
		expect(await read(zip, "ppt/slides/slide2.xml")).toContain("<a:gradFill");
	});

	it("X01 a title that is only blanks does not take a section name that another section already has", async () => {
		const deck = deckOf([page("p1", [text("a")]), page("p2", [text("b")], { section: "Same" })], { title: "Same" });
		const { zip } = await exportZip(deck);
		expect([...(await read(zip, "ppt/presentation.xml")).matchAll(/<p14:section name="([^"]*)"/g)].map((m) => m[1])).toEqual(["Same (2)", "Same"]);
	});

	it("X01 a .jpg image is stored like the other compressed images", async () => {
		const { bytes } = await exportZip(deckOf([page("p1", [image("j", JPEG_1PX.replace("image/jpeg", "image/jpg"))])]));
		const media = zipEntries(bytes).filter((e) => /^ppt\/media\/.+\.jpe?g$/.test(e.name));
		expect(media.length).toBeGreaterThan(0);
		expect(media.map((e) => e.method)).toEqual(media.map(() => 0));
	});
});

describe("X01 mutation environments without a colour check", () => {
	function withWindow(win: object): Document {
		return new Proxy(document, {
			get(target, key) {
				if (key === "defaultView") return win;
				const v = Reflect.get(target, key, target) as unknown;
				return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
			},
		});
	}
	const deck = deckOf([page("p1", [text("t"), chart("c", { ...good, color: ["#ff0000", "ff00ff"] })])]);

	it("X01 a window with no CSS object, or one whose supports is not a function, falls back to the built-in colour check", async () => {
		for (const css of [undefined, null, {}, { supports: 5 }]) {
			const win = Object.create(window, { CSS: { value: css } }) as Window;
			const { zip, problems } = await exportZip(deck, { doc: withWindow(win) });
			expect(problems, JSON.stringify(css)).toEqual([]);
			expect(await read(zip, "ppt/slides/slide1.xml"), JSON.stringify(css)).toContain('name="c"');
		}
	});
});

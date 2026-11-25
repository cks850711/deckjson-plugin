// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import type { Crop, ImageElement, VideoElement } from "../../src/core/model/types";
import type { RenderContext } from "../../src/core/render/context";
import { cropIsEmpty, cropOf, durText, imageInner, imgGeom, isDataImage, renderVideoInto, safeSrc, track, urlForCheck } from "../../src/core/render/media";
import { makeDoc } from "./markup-dom";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

// S01: an image source or cover from a foreign deck is checked before it reaches an <img>.
describe("S01 URL checks for image sources", () => {
	it("S01 urlForCheck sees the URL the way the parser does: leading controls and spaces skipped, tabs and line breaks removed", () => {
		expect(urlForCheck("javascript:x")).toBe("javascript:x");
		expect(urlForCheck("  javascript:x")).toBe("javascript:x");
		expect(urlForCheck("\u0001\u0000\u001f \tjavascript:x")).toBe("javascript:x");
		expect(urlForCheck("java\tscr\nipt:\rx")).toBe("javascript:x");
		expect(urlForCheck("\t\n\r ")).toBe("");
		expect(urlForCheck("")).toBe("");
	});

	it("S01 urlForCheck stops skipping at the first character above a space and removes nothing else", () => {
		expect(urlForCheck("!x")).toBe("!x");
		expect(urlForCheck(" ! x ")).toBe("! x ");
		expect(urlForCheck("a\u0001b")).toBe("a\u0001b");
		expect(urlForCheck("a b  ")).toBe("a b  ");
		expect(urlForCheck(" x")).toBe(" x");
		expect(urlForCheck(42)).toBe("42");
	});

	it("S01 urlForCheck returns a string without dropping the stripped text from the middle with something else", () => {
		expect(urlForCheck("a\tb")).toBe("ab");
		expect(urlForCheck("a\nb\nc")).toBe("abc");
	});

	it.each(["javascript:alert(1)", "JavaScript:alert(1)", "JAVASCRIPT:alert(1)", "vbscript:msgbox(1)", "VbScript:x", " javascript:x", "\tjava\nscript:x", "\u0001\u0002javascript:x", "jav\tascript:x", "javascript:", "vbscript:"])("S01 safeSrc removes the script URL %j", (value) => {
		expect(safeSrc(value)).toBe("");
	});

	it("S01 safeSrc keeps an embedded image, also when the text javascript: appears later in it", () => {
		expect(safeSrc(PNG)).toBe(PNG);
		const odd = `${PNG}#javascript:x`;
		expect(safeSrc(odd)).toBe(odd);
		expect(safeSrc("data:image/png;base64,AAAA?vbscript:x")).toBe("data:image/png;base64,AAAA?vbscript:x");
	});

	it("S01 safeSrc gives nothing for web addresses, paths and other URLs, so opening a deck requests nothing", () => {
		for (const v of ["https://tracker.example.invalid/p.png", "http://tracker.example.invalid/p.png", "HTTPS://tracker.example.invalid/p.png", "//tracker.example.invalid/p.png", "img/a.png", "/a.png", "blob:https://tracker.example.invalid/x", "file:///a.png", "data:text/html,x", "DATA:image/png;base64,AAAA", " data:image/png;base64,AAAA", "image://x", 5, null, undefined, { a: 1 }]) {
			expect(safeSrc(v), JSON.stringify(v)).toBe("");
		}
		expect(safeSrc("data:image/svg+xml;utf8,<svg/>")).toBe("data:image/svg+xml;utf8,<svg/>");
	});

	it("S01 only an embedded image is drawn as a cover", () => {
		expect(isDataImage(PNG)).toBe(true);
		expect(isDataImage("data:image/svg+xml;utf8,<svg/>")).toBe(true);
		for (const v of ["data:text/html,<b>x</b>", "data:application/octet-stream;base64,AAAA", "data:image", "javascript:x", "img/a.png", "", " data:image/png;base64,AAAA", 5, null, undefined, { a: 1 }, ["data:image/png"]]) {
			expect(isDataImage(v), JSON.stringify(v)).toBe(false);
		}
	});
});

interface Fixture {
	readonly ctx: RenderContext;
	readonly timers: { fn: () => void; ms: number }[];
}

function fixture(noCoverHtml = "<b>No cover</b>"): Fixture {
	const timers: { fn: () => void; ms: number }[] = [];
	const doc = makeDoc();
	const ctx = {
		doc,
		win: { setTimeout: (fn: () => void, ms: number) => timers.push({ fn, ms }) },
		labels: { noCoverHtml },
		elementId: "e1",
		pending: [] as Promise<void>[],
		problems: [] as { kind: string; elementId: string; message: string }[],
	} as unknown as RenderContext;
	return { ctx, timers };
}

const image = (extra: Partial<ImageElement> = {}): ImageElement => ({ id: "i1", type: "image", x: 0, y: 0, w: 100, h: 50, rot: 0, dataUrl: PNG, ...extra });
const video = (extra: Partial<VideoElement> = {}): VideoElement => ({ id: "v1", type: "video", x: 0, y: 0, w: 100, h: 50, mode: "local", ...extra });

describe("S01 images in the drawn slide", () => {
	it("S01 a script URL as image source gives an <img> with no src, and nothing waits for it", () => {
		for (const dataUrl of ["javascript:alert(1)", " JavaScript:x", "vbscript:x", ""]) {
			const { ctx } = fixture();
			const wrap = imageInner(ctx, image({ dataUrl }));
			expect(wrap.querySelector("img")?.hasAttribute("src"), dataUrl).toBe(false);
			expect(ctx.pending.length).toBe(0);
		}
	});

	it("S01 an image element with a web address, path or blob: URL gets an <img> with no src, its alt text, and nothing waits for it", () => {
		for (const dataUrl of ["https://tracker.example.invalid/p.png", "http://tracker.example.invalid/p.png", "img/a.png", "blob:https://tracker.example.invalid/x", "data:text/html,x"]) {
			const { ctx } = fixture();
			const wrap = imageInner(ctx, image({ dataUrl, alt: "Logo" }));
			const img = wrap.querySelector("img");
			expect(img?.hasAttribute("src"), dataUrl).toBe(false);
			expect(img?.alt).toBe("Logo");
			expect(img?.style.width).toBe("100px");
			expect(ctx.pending.length).toBe(0);
			expect(ctx.problems).toEqual([]);
		}
	});

	it("S01 an embedded image is set as src and registered for waiting", () => {
		const { ctx } = fixture();
		const wrap = imageInner(ctx, image());
		expect(wrap.querySelector("img")?.getAttribute("src")).toBe(PNG);
		expect(ctx.pending.length).toBe(1);
	});

	it("S01 a video cover that is not an embedded image is not loaded: the placeholder is drawn", () => {
		for (const cover of ["javascript:x", "covers/a.png", "data:text/html,x", undefined]) {
			const { ctx } = fixture();
			const box = ctx.doc.createElement("div");
			renderVideoInto(ctx, box, video(cover === undefined ? {} : { cover }));
			expect(box.querySelector("img"), String(cover)).toBeNull();
			expect(box.querySelector(".vph")).not.toBeNull();
			expect(ctx.pending.length).toBe(0);
		}
	});

	it("S01 the cover placeholder is the label markup after cleaning", () => {
		const { ctx } = fixture('<b onclick="x">No cover</b><script>LEAK</script><img src="x"><div style="font-size:20px;position:fixed">go</div>');
		const box = ctx.doc.createElement("div");
		box.append("old");
		renderVideoInto(ctx, box, video());
		expect(box.children.length).toBe(1);
		const ph = box.firstElementChild as HTMLElement;
		expect(ph.tagName).toBe("DIV");
		expect(ph.className).toBe("vph");
		expect(ph.textContent).toBe("No covergo");
		expect(ph.querySelector("script, img")).toBeNull();
		expect(ph.querySelector("b")?.hasAttribute("onclick")).toBe(false);
		expect((ph.querySelector("div") as HTMLElement).style.position).toBe("");
		expect(box.textContent).not.toContain("old");
	});

	it("S01 an embedded cover is shown as an image with the video's alt text and registered for waiting", () => {
		const { ctx } = fixture();
		const box = ctx.doc.createElement("div");
		box.append("old", ctx.doc.createElement("i"));
		renderVideoInto(ctx, box, video({ cover: PNG, alt: "A clip" }));
		expect(box.children.length).toBe(1);
		const img = box.firstElementChild as HTMLImageElement;
		expect(img.tagName).toBe("IMG");
		expect(img.className).toBe("vcover");
		expect(img.getAttribute("src")).toBe(PNG);
		expect(img.alt).toBe("A clip");
		expect(ctx.pending.length).toBe(1);
		expect(box.textContent).toBe("");
	});

	it("S01 a cover of a video without alt text gets an empty alt", () => {
		const { ctx } = fixture();
		const box = ctx.doc.createElement("div");
		renderVideoInto(ctx, box, video({ cover: PNG }));
		expect(box.querySelector("img")?.getAttribute("alt")).toBe("");
	});
});

// R01: how an image is placed in its frame. The pixel comparison with the reference drawing is in
// the comparison tests; these pin the numbers that drawing is made from.
describe("R01 image frame", () => {
	it("R01 imageInner sets the frame class, the size and offset from the crop, the alt text and the round class", () => {
		const { ctx } = fixture();
		const wrap = imageInner(ctx, image({ crop: { l: 0.1, t: 0.25, r: 0.1, b: 0.25 }, alt: "Logo", round: true }));
		expect(wrap.tagName).toBe("DIV");
		expect(wrap.className.split(" ").sort()).toEqual(["imgc", "round"]);
		const img = wrap.querySelector("img") as HTMLImageElement;
		expect(wrap.children.length).toBe(1);
		expect(img.alt).toBe("Logo");
		expect(img.style.width).toBe("125px");
		expect(img.style.height).toBe("100px");
		expect(img.style.left).toBe("-12.5px");
		expect(img.style.top).toBe("-25px");
	});

	it("R01 a plain image has no round class and no alt attribute", () => {
		const { ctx } = fixture();
		const wrap = imageInner(ctx, image());
		expect(wrap.className).toBe("imgc");
		expect(wrap.querySelector("img")?.hasAttribute("alt")).toBe(false);
		expect(wrap.querySelector("img")?.style.width).toBe("100px");
	});

	it("R01 cropOf reads the stored crop as numbers and treats anything unreadable as no cut", () => {
		expect(cropOf({ crop: { l: 0.1, t: 0.2, r: 0.3, b: 0.4 }, w: 1, h: 1 })).toEqual({ l: 0.1, t: 0.2, r: 0.3, b: 0.4 });
		expect(cropOf({ crop: { l: "0.1", t: "x", r: undefined, b: -0.2 } as unknown as Crop, w: 1, h: 1 })).toEqual({ l: 0.1, t: 0, r: 0, b: -0.2 });
		expect(cropOf({ crop: { l: 0.5, t: 0, r: 0, b: 0 }, fit: "cover", natW: 10, natH: 10, w: 5, h: 10 })).toEqual({ l: 0.5, t: 0, r: 0, b: 0 });
		const stored: Crop = { l: 0.1, t: 0, r: 0, b: 0 };
		expect(cropOf({ crop: stored, w: 1, h: 1 })).not.toBe(stored);
	});

	it("R01 an old cover image is cropped to show its center", () => {
		expect(cropOf({ fit: "cover", natW: 400, natH: 300, w: 200, h: 200 })).toEqual({ l: 0.125, t: 0, r: 0.125, b: 0 });
		const tall = cropOf({ fit: "cover", natW: 300, natH: 400, w: 200, h: 200 });
		expect(tall).toEqual({ l: 0, t: 0.125, r: 0, b: 0.125 });
		const same = cropOf({ fit: "cover", natW: 100, natH: 100, w: 50, h: 50 });
		expect(same).toEqual({ l: 0, t: 0, r: 0, b: 0 });
		// A frame larger than the picture would ask for a negative cut: it is floored at zero.
		expect(cropOf({ fit: "cover", natW: 100, natH: 50, w: 400, h: 100 })).toEqual({ l: 0, t: 0.25, r: 0, b: 0.25 });
	});

	it("R01 cover without full size information, or any other fit, means no crop", () => {
		const none = { l: 0, t: 0, r: 0, b: 0 };
		expect(cropOf({ fit: "cover", natW: 0, natH: 300, w: 200, h: 200 })).toEqual(none);
		expect(cropOf({ fit: "cover", natW: 400, natH: 0, w: 200, h: 200 })).toEqual(none);
		expect(cropOf({ fit: "cover", natW: 400, natH: 300, w: 0, h: 200 })).toEqual(none);
		expect(cropOf({ fit: "cover", natW: 400, natH: 300, w: 200, h: 0 })).toEqual(none);
		expect(cropOf({ fit: "cover", natW: -400, natH: 300, w: 200, h: 200 })).toEqual(none);
		expect(cropOf({ fit: "cover", w: 200, h: 200 })).toEqual(none);
		expect(cropOf({ natW: 400, natH: 300, w: 200, h: 200 })).toEqual(none);
		expect(cropOf({ fit: "contain" as unknown as "cover", natW: 400, natH: 300, w: 200, h: 200 })).toEqual(none);
	});

	it("R01 cropIsEmpty is true only when every edge is cut by no more than a millionth", () => {
		expect(cropIsEmpty({ l: 0, t: 0, r: 0, b: 0 })).toBe(true);
		expect(cropIsEmpty({ l: 1e-6, t: 1e-6, r: 1e-6, b: 1e-6 })).toBe(true);
		expect(cropIsEmpty({ l: -1, t: -1, r: -1, b: -1 })).toBe(true);
		for (const edge of ["l", "t", "r", "b"] as const) {
			expect(cropIsEmpty({ l: 0, t: 0, r: 0, b: 0, [edge]: 2e-6 }), edge).toBe(false);
			expect(cropIsEmpty({ l: 0, t: 0, r: 0, b: 0, [edge]: 0.5 }), edge).toBe(false);
		}
	});

	it("R01 imgGeom scales the picture so the visible part fills the frame and moves it by the cut", () => {
		expect(imgGeom({ w: 200, h: 100 }, { l: 0, t: 0, r: 0, b: 0 })).toEqual({ dw: 200, dh: 100, left: -0, top: -0 });
		expect(imgGeom({ w: 100, h: 80 }, { l: 0.25, t: 0.1, r: 0.25, b: 0.4 })).toEqual({ dw: 200, dh: 160, left: -50, top: -16 });
		expect(imgGeom({ w: 100, h: 80 }, { l: 0.5, t: 0, r: 0, b: 0 })).toEqual({ dw: 200, dh: 80, left: -100, top: -0 });
		expect(imgGeom({ w: 100, h: 80 }, { l: 0, t: 0.5, r: 0, b: 0.25 })).toEqual({ dw: 100, dh: 320, left: -0, top: -160 });
	});

	it("R01 imgGeom never divides by less than 0.02, each axis on its own", () => {
		expect(imgGeom({ w: 10, h: 10 }, { l: 0.5, t: 0, r: 0.5, b: 0 })).toEqual({ dw: 500, dh: 10, left: -250, top: -0 });
		expect(imgGeom({ w: 10, h: 10 }, { l: 0.9, t: 0, r: 0.9, b: 0 }).dw).toBe(500);
		expect(imgGeom({ w: 10, h: 10 }, { l: 0, t: 0.7, r: 0, b: 0.7 })).toEqual({ dw: 10, dh: 500, left: -0, top: -350 });
	});

	it("R01 durText writes minutes and two-digit seconds, and nothing when the length is unknown", () => {
		expect(durText({})).toBe("");
		expect(durText({ src: { name: "a.mp4" } as unknown as VideoElement["src"] })).toBe("");
		const at = (durationSec: unknown): string => durText({ src: { name: "a.mp4", durationSec } } as unknown as Pick<VideoElement, "src">);
		expect(at(0)).toBe("");
		expect(at(-5)).toBe("");
		expect(at("x")).toBe("");
		expect(at(undefined)).toBe("");
		expect(at(0.4)).toBe("0:00");
		expect(at(5)).toBe("0:05");
		expect(at(59)).toBe("0:59");
		expect(at(60)).toBe("1:00");
		expect(at(65.4)).toBe("1:05");
		expect(at("125")).toBe("2:05");
		expect(at(3600)).toBe("60:00");
	});

	// ⚠ Math.round(s % 60) gives 60 for 59.5 <= s % 60 < 60, so the label reads "0:60" or "1:60".
	it.fails("R01 durText rolls 59.6 seconds over to 1:00, not 0:60", () => {
		const at = (durationSec: number): string => durText({ src: { name: "a.mp4", durationSec } } as unknown as Pick<VideoElement, "src">);
		expect(at(59.6)).toBe("1:00");
		expect(at(119.7)).toBe("2:00");
	});
});

describe("R01 waiting for an image", () => {
	interface FakeImg {
		complete: boolean;
		naturalWidth: number;
		src: string | null;
		decode?: () => Promise<void>;
		listeners: Record<string, (() => void) | undefined>;
	}
	const fake = (over: Partial<FakeImg> = {}): FakeImg & HTMLImageElement => {
		const f: FakeImg = { complete: false, naturalWidth: 0, src: "x", listeners: {}, ...over };
		return Object.assign(f, {
			addEventListener: (ev: string, fn: () => void) => {
				f.listeners[ev] = fn;
			},
			getAttribute: (n: string) => (n === "src" ? f.src : null),
		}) as unknown as FakeImg & HTMLImageElement;
	};
	const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5));
	async function settled(p: Promise<void> | undefined): Promise<boolean> {
		let done = false;
		void p?.then(() => (done = true));
		await flush();
		return done;
	}

	it("R01 a decode that succeeds settles the wait with no problem", async () => {
		const { ctx } = fixture();
		track(ctx, fake({ decode: () => Promise.resolve() }));
		expect(ctx.pending.length).toBe(1);
		expect(await settled(ctx.pending[0])).toBe(true);
		expect(ctx.problems).toEqual([]);
	});

	it("R01 a decode that fails is reported for the element, and the wait still ends", async () => {
		const { ctx } = fixture();
		ctx.elementId = "pic7";
		track(ctx, fake({ decode: () => Promise.reject(new Error("bad bytes")) }));
		expect(await settled(ctx.pending[0])).toBe(true);
		expect(ctx.problems).toEqual([{ kind: "image", elementId: "pic7", message: "bad bytes" }]);
	});

	it("R01 a failure is not reported for an image that has no src to fail on", async () => {
		const { ctx } = fixture();
		track(ctx, fake({ src: null, decode: () => Promise.reject(new Error("no source")) }));
		expect(await settled(ctx.pending[0])).toBe(true);
		track(ctx, fake({ src: "", decode: () => Promise.reject(new Error("no source")) }));
		await flush();
		expect(ctx.problems).toEqual([]);
	});

	it("R01 the element id of the report is the one that was current when the image was registered", async () => {
		const { ctx } = fixture();
		ctx.elementId = "first";
		track(ctx, fake({ decode: () => Promise.reject(new Error("x")) }));
		ctx.elementId = "second";
		await flush();
		expect(ctx.problems.map((p) => p.elementId)).toEqual(["first"]);
	});

	it("R01 a wait never lasts longer than ten seconds", async () => {
		const { ctx, timers } = fixture();
		track(ctx, fake({ decode: () => new Promise<void>(() => undefined) }));
		expect(await settled(ctx.pending[0])).toBe(false);
		expect(timers.map((t) => t.ms)).toEqual([10000]);
		timers[0]?.fn();
		expect(await settled(ctx.pending[0])).toBe(true);
		expect(ctx.problems).toEqual([]);
	});

	it("R01 without decode() the wait ends on load, and on error with a problem", async () => {
		const loaded = fixture();
		const img = fake();
		track(loaded.ctx, img);
		expect(Object.keys(img.listeners).sort()).toEqual(["error", "load"]);
		expect(await settled(loaded.ctx.pending[0])).toBe(false);
		img.listeners.load?.();
		expect(await settled(loaded.ctx.pending[0])).toBe(true);
		expect(loaded.ctx.problems).toEqual([]);

		const failed = fixture();
		const bad = fake();
		track(failed.ctx, bad);
		bad.listeners.error?.();
		expect(await settled(failed.ctx.pending[0])).toBe(true);
		expect(failed.ctx.problems).toEqual([{ kind: "image", elementId: "e1", message: "image failed to load" }]);
	});

	it("R01 without decode() an image that is already complete and has a size needs no event", async () => {
		const { ctx } = fixture();
		track(ctx, fake({ complete: true, naturalWidth: 8 }));
		expect(await settled(ctx.pending[0])).toBe(true);
		for (const half of [{ complete: true, naturalWidth: 0 }, { complete: false, naturalWidth: 8 }]) {
			const other = fixture();
			track(other.ctx, fake(half));
			expect(await settled(other.ctx.pending[0]), JSON.stringify(half)).toBe(false);
		}
	});
});

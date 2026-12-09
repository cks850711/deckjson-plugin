// @vitest-environment happy-dom
/* K35 / 3b B1: a source in the deck that is not an embedded image (web address, path) is never loaded
 * by the compression tools, in any batch scope, and the embedded pictures next to it still work. */
import { beforeEach, describe, expect, it } from "vitest";
import { click, clickTab, dump, open, pic, role, tick, useFakeCodec, wait } from "./recode-helpers";

useFakeCodec();

const loaded: string[] = [];
beforeEach(() => {
	loaded.length = 0;
	const Spy = new Proxy(window.Image, {
		construct: (target, args) =>
			new Proxy(Reflect.construct(target, args) as object, {
				set(obj, key, value) {
					if (key === "src") loaded.push(String(value));
					return Reflect.set(obj, key, value);
				},
			}),
	});
	Object.defineProperty(window, "Image", { value: Spy, configurable: true, writable: true });
});

const WEB = "https://tracker.invalid/pixel.png";
const image = (id: string, url: string) => ({ id, type: "image", x: 10, y: 10, w: 200, h: 100, dataUrl: url, natW: 2000, natH: 1000 });
const deck = {
	format: "deckjson",
	version: 1,
	lang: "zh-TW",
	pages: [
		{ id: "p1", bgImage: "images/bg.png", elements: [image("web", WEB), image("path", "images/a.png"), image("ok", pic(2000, 1000))] },
		{ id: "p2", bgImage: pic(3000, 1688), elements: [] },
	],
};

describe("K35 3b-B1 sources that are not embedded images", () => {
	it("K35 the size buttons of a web-address picture are switched off, and nothing is requested", async () => {
		const s = await open(deck);
		s.ed.setSelection(["web"]);
		await tick();
		clickTab(s.root, "content");
		await wait(400);
		const buttons = Array.from(s.root.querySelectorAll<HTMLButtonElement>('[data-role="img-recode"]'));
		expect(buttons).toHaveLength(3);
		for (const b of buttons) {
			expect(b.disabled).toBe(true);
			click(b);
		}
		await wait(100);
		expect(loaded.filter((u) => !u.startsWith("data:"))).toEqual([]);
	});

	it("K35 a batch over the page and the whole deck compresses only the embedded picture and says the others were left", async () => {
		const s = await open(deck);
		clickTab(s.root, "content");
		for (const what of ["page:std", "deck:std", "deckbg:std"]) {
			s.answers.push(true);
			click(role(s.root, "batch-recode", ["data-batch", what]));
			await wait(150);
		}
		expect(loaded.filter((u) => !u.startsWith("data:"))).toEqual([]);
		const d = dump(s.ed) as { pages: { bgImage?: string; elements: { id: string; dataUrl: string }[] }[] };
		expect(d.pages[0]?.elements.find((e) => e.id === "web")?.dataUrl).toBe(WEB);
		expect(d.pages[0]?.elements.find((e) => e.id === "path")?.dataUrl).toBe("images/a.png");
		expect(d.pages[0]?.bgImage).toBe("images/bg.png");
		expect(d.pages[0]?.elements.find((e) => e.id === "ok")?.dataUrl).not.toBe(pic(2000, 1000));
		expect(s.asked.some((q) => q.includes("不是內嵌圖片"))).toBe(true);
	});
});

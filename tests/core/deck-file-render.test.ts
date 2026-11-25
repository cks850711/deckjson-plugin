// @vitest-environment happy-dom
// happy-dom over jsdom: it has constructable stylesheets and adoptedStyleSheets, which renderPage uses.
import { describe, expect, it } from "vitest";
import { byId, draw, type Rec } from "./render-dom";

// F01, drawing side: background and cover values that are not data:image/ URLs stay in the deck
// (see deck-file.test.ts) but the slide does not load them, the same as before they were kept.

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const deckWith = (bgImage: string, cover: string): Rec => ({
	pages: [{ id: "p1", bgImage, elements: [{ id: "v1", type: "video", x: 0, y: 0, w: 80, h: 50, cover }] }],
});

async function slide(bgImage: string, cover: string): Promise<{ bg: string; cover: HTMLImageElement | null; placeholder: boolean }> {
	const { host } = await draw(deckWith(bgImage, cover), { idPrefix: "f01", math: () => () => undefined });
	const root = host.querySelector<HTMLElement>(".deckjson-slide");
	const video = byId(host, "v1");
	return {
		bg: root?.style.backgroundImage ?? "missing root",
		cover: video?.querySelector("img") ?? null,
		placeholder: !!video?.querySelector(".vph"),
	};
}

/* Records every src set on an <img> or Image. Only data: values are passed on, so a regression
   never makes the test itself request an address. */
const SRC = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
function watchImageSrc(): string[] {
	const seen: string[] = [];
	Object.defineProperty(HTMLImageElement.prototype, "src", {
		configurable: true,
		get(this: HTMLImageElement): unknown {
			return SRC?.get?.call(this);
		},
		set(this: HTMLImageElement, v: unknown) {
			seen.push(String(v));
			if (String(v).startsWith("data:")) SRC?.set?.call(this, v);
		},
	});
	return seen;
}
function unwatchImageSrc(): void {
	if (SRC) Object.defineProperty(HTMLImageElement.prototype, "src", SRC);
}

describe("F01 non-data: values on the slide", () => {
	it("F01 data:image/ backgrounds and covers are drawn", async () => {
		const s = await slide(PNG, PNG);
		expect(s.bg).toContain("data:image/png");
		expect(s.cover?.getAttribute("src")).toBe(PNG);
		expect(s.placeholder).toBe(false);
	});

	it("F01 other background and cover values are kept in the deck but not loaded", async () => {
		const seen = watchImageSrc();
		try {
			for (const v of ["https://example.com/bg.jpg", "img/bg.png", "notdata", "javascript:alert(1)", "data:text/html;base64,YWJj"]) {
				seen.length = 0;
				const s = await slide(v, v);
				expect(s.bg).toBe("");
				expect(s.cover).toBeNull();
				expect(s.placeholder).toBe(true);
				// Not even decoded off screen: setting src on any image starts the request.
				expect(seen, v).toEqual([]);
			}
		} finally {
			unwatchImageSrc();
		}
	});
});

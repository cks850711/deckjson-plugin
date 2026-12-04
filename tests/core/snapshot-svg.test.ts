// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { slideSvg } from "../../src/core/render/raster";
import { SLIDE_CSS } from "../../src/core/render/styles";
import { deckOf, draw, installFakeCanvas } from "./render-dom";

installFakeCanvas();
afterEach(() => {
	vi.restoreAllMocks();
	document.body.replaceChildren();
});

const OPTS = { idPrefix: "t", lang: "zh-TW" };
const text = (id: string, s: string) => ({ id, type: "text", x: 10, y: 10, w: 300, h: 50, paras: [{ runs: [{ text: s }] }] });
const chart = { id: "c1", type: "chart", x: 0, y: 100, w: 400, h: 300, option: { xAxis: { type: "category", data: ["a"] }, yAxis: {}, series: [{ type: "bar", data: [3] }] } };

async function slide(elements: object[], extra: Record<string, unknown> = {}): Promise<HTMLElement> {
	const { host } = await draw(deckOf(elements as never[], extra), OPTS);
	return host.firstElementChild as HTMLElement;
}

describe("K40 the slide becomes one SVG picture with the page inside", () => {
	it("K40 the SVG is as big as the stage times the resolution and draws the stage at one to one", async () => {
		const svg = slideSvg(await slide([text("t1", "hello")]), { w: 1280, h: 720 }, 3);
		expect(svg).toMatch(/^<svg [^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
		expect(svg).toMatch(/<svg [^>]*width="3840"/);
		expect(svg).toMatch(/<svg [^>]*height="2160"/);
		expect(svg).toMatch(/viewBox="0 0 1280 720"/);
		expect(svg).toMatch(/<foreignObject [^>]*width="1280"[^>]*height="720"/);
	});

	it("K40 the page's text, its size and the slide's rules travel with it", async () => {
		const svg = slideSvg(await slide([text("t1", "你好 snapshot")]), { w: 1280, h: 720 }, 1);
		expect(svg).toContain("你好 snapshot");
		expect(svg).toContain('xmlns="http://www.w3.org/1999/xhtml"');
		expect(svg).toContain("deckjson-slide");
		expect(svg).toContain(SLIDE_CSS.slice(0, 60));
		expect(svg).toContain("width: 1280px");
	});

	it("K40 the page colour is on the slide, so the picture is not see-through", async () => {
		const svg = slideSvg(await slide([], { }), { w: 1280, h: 720 }, 1);
		expect(svg.toLowerCase()).toMatch(/background-color: ?(#ffffff|rgb\(255, 255, 255\))/);
	});

	it("K40 a chart's canvas is swapped for a picture of what it shows, and the slide on screen is left alone", async () => {
		vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,QUJD");
		const root = await slide([chart]);
		expect(root.querySelectorAll("canvas").length).toBeGreaterThan(0);
		const svg = slideSvg(root, { w: 1280, h: 720 }, 1);
		expect(svg).not.toContain("<canvas");
		expect(svg).toContain('src="data:image/png;base64,QUJD"');
		expect(root.querySelectorAll("canvas").length).toBeGreaterThan(0);
	});

	it("K40 a canvas that cannot be read is left out and the rest still comes", async () => {
		vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(() => {
			throw new Error("tainted");
		});
		const svg = slideSvg(await slide([chart, text("t1", "still here")]), { w: 1280, h: 720 }, 1);
		expect(svg).not.toContain("<canvas");
		expect(svg).toContain("still here");
	});

	it("K40 characters XML cannot hold are dropped, so the picture can be read back", async () => {
		const root = await slide([text("t1", "a")]);
		const node = root.querySelector(".txt div");
		if (node) node.textContent = "x\u0001y\u000bz\uffff";
		const svg = slideSvg(root, { w: 1280, h: 720 }, 1);
		expect(svg).toContain("xyz");
		const bad = Array.from(svg).filter((ch) => {
			const c = ch.charCodeAt(0);
			return c < 9 || c === 11 || c === 12 || (c > 13 && c < 32) || c === 0xfffe || c === 0xffff;
		});
		expect(bad).toEqual([]);
	});

	it("K40 the style rules sit in a CDATA section, so a > or & in them cannot break the XML", async () => {
		const svg = slideSvg(await slide([]), { w: 100, h: 100 }, 1, { rules: "a>b{c:d}&" });
		expect(svg).toContain("<style><![CDATA[a>b{c:d}&]]></style>");
	});

	it("K40 the equation fonts come along only when the slide has an equation", async () => {
		const plain = slideSvg(await slide([text("t1", "a")]), { w: 100, h: 100 }, 1, { fonts: "@font-face{FONTS}" });
		expect(plain).not.toContain("FONTS");
		const root = await slide([text("t1", "a")]);
		const span = root.ownerDocument.createElement("span");
		span.className = "katex";
		root.appendChild(span);
		expect(slideSvg(root, { w: 100, h: 100 }, 1, { fonts: "@font-face{FONTS}" })).toContain("@font-face{FONTS}");
	});
});

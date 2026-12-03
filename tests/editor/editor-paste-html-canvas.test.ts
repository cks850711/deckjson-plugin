// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"enableJavaScriptEvaluation":true,"suppressInsecureJavaScriptEnvironmentWarning":true}}
// JavaScript evaluation is on so that the spy can fire: inline handlers, inserted scripts and
// javascript: links run in this DOM, which is what makes "nothing ran" a meaningful result.
import { describe, expect, it } from "vitest";
import { ELLIPSE, cleanUp, els, open, wrap } from "./clipboard-helpers";
import { file, pasteEvent, useFakeImage, wait } from "./image-helpers";
import { HTML, HTML_TABLE, PIECES, PLAIN_MARKUP, danger, drop, expectDeckAsBefore, expectNothingRan, hits, json, paste, provoke, untilCount } from "./paste-html-helpers";
import { pick } from "./layout-helpers";

// S03: HTML that arrives on the clipboard from a web page or another program is untrusted. Pasting
// it on the slide (not editing text) must never run code, load anything or put markup into the deck.
// The pastes are real paste events dispatched on the editor, carrying text/html and text/plain.

cleanUp();
useFakeImage();

describe("S03 the probe", () => {
	it("S03 the spy fires for the same pieces when they are inserted into the editor as markup", async () => {
		const h = await open();
		const parsed = new DOMParser().parseFromString(`${PIECES.anchor}${PIECES.img}${PIECES.svg}${PIECES.handlers}`, "text/html");
		h.root.append(...Array.from(parsed.body.childNodes));
		for (const n of Array.from(h.root.querySelectorAll("[onclick]"))) n.dispatchEvent(new Event("click"));
		await provoke(h.root);
		expect(hits).toEqual(expect.arrayContaining(["anchor", "img", "svg", "click"]));
	});
});

describe("S03 foreign HTML pasted on the slide", () => {
	const TARGETS: [string, (root: Element) => Element][] = [
		["the editor root", (root) => root],
		["the slide", (root) => root.querySelector('[data-role="slide"]') as Element],
		["a text box", (root) => root.querySelector('.el[data-id="t1"]') as Element],
		["a table", (root) => root.querySelector('.el[data-id="tb1"]') as Element],
	];

	it.each(TARGETS)("S03 HTML only, pasted on %s: not taken, nothing inserted, nothing ran", async (_n, at) => {
		const h = await open();
		await pick(h.root, "tb1");
		const before = json(h);
		const marks = danger();
		const count = els(h.ed).length;
		const e = paste(at(h.root), { "text/html": HTML });
		await wait(60);
		expect(e.defaultPrevented).toBe(false);
		expectDeckAsBefore(h, before, count);
		await expectNothingRan(marks);
	});

	it("S03 HTML with plain text that is markup: left to the browser, nothing inserted, nothing ran", async () => {
		const h = await open();
		const before = json(h);
		const marks = danger();
		const e = paste(h.root, { "text/html": HTML, "text/plain": PLAIN_MARKUP });
		await wait(60);
		expect(e.defaultPrevented).toBe(false);
		expectDeckAsBefore(h, before, els(h.ed).length);
		expect(h.root.textContent).not.toContain("onerror");
		await expectNothingRan(marks);
	});

	it("S03 HTML with plain element JSON: only the JSON is read; the HTML never reaches the deck", async () => {
		const h = await open();
		const marks = danger();
		const count = els(h.ed).length;
		const e = paste(h.root, { "text/html": HTML, "text/plain": wrap([ELLIPSE]) });
		await wait(60);
		expect(e.defaultPrevented).toBe(true);
		expect(els(h.ed)).toHaveLength(count + 1);
		expect(json(h)).not.toMatch(/onerror|onload|onclick|<script|<iframe|javascript:|tracker\.example/);
		await expectNothingRan(marks);
	});

	it("S03 a table copied from a web page or a spreadsheet becomes a native table (K23) and is not executed", async () => {
		const h = await open();
		const count = els(h.ed).length;
		const marks = danger();
		const e = paste(h.root, { "text/html": HTML_TABLE, "text/plain": "A\tB\n1\t2" });
		await untilCount(h, count + 1);
		expect(e.defaultPrevented).toBe(true);
		expect(els(h.ed)).toHaveLength(count + 1);
		expect(els(h.ed).at(-1)?.type).toBe("table");
		expect(json(h)).not.toMatch(/onerror|onload|onclick|<script|<iframe|javascript:|tracker\.example/);
		await expectNothingRan(marks);
	});

	it("S03 a table's HTML next to a picture: the table is taken (K23), the picture is not, nothing ran", async () => {
		const h = await open();
		const count = els(h.ed).length;
		const marks = danger();
		const e = pasteEvent([file("400x200")], { html: HTML_TABLE, text: "A\tB" });
		h.root.dispatchEvent(e);
		await untilCount(h, count + 1);
		await wait(60);
		expect(e.defaultPrevented).toBe(true);
		expect(els(h.ed)).toHaveLength(count + 1);
		expect(els(h.ed).at(-1)?.type).toBe("table");
		expect(json(h)).not.toMatch(/onerror|onload|onclick|<script|<iframe|javascript:|tracker\.example/);
		await expectNothingRan(marks);
	});

	it("S03 HTML next to a picture: the picture goes in as an image of the deck, the HTML is dropped", async () => {
		const h = await open();
		const marks = danger();
		const count = els(h.ed).length;
		const e = pasteEvent([file("400x200")], { html: HTML, text: PLAIN_MARKUP });
		h.root.dispatchEvent(e);
		await wait(60);
		expect(e.defaultPrevented).toBe(true);
		expect(els(h.ed)).toHaveLength(count + 1);
		expect(json(h)).not.toMatch(/onerror|onload|onclick|<script|<iframe|javascript:|tracker\.example/);
		const added = els(h.ed).at(-1);
		expect(added).toMatchObject({ type: "image" });
		expect(String(added?.dataUrl)).toMatch(/^data:image\/png;base64,/);
		await expectNothingRan(marks, false);
	});

	it("S03 HTML dropped on the slide (no files) is not taken and changes nothing", async () => {
		const h = await open();
		const before = json(h);
		const marks = danger();
		const slide = h.root.querySelector('[data-role="slide"]') as Element;
		const over = drop({ "text/html": HTML, "text/plain": PLAIN_MARKUP }, "dragover");
		const dropped = drop({ "text/html": HTML, "text/plain": PLAIN_MARKUP });
		slide.dispatchEvent(over);
		slide.dispatchEvent(dropped);
		await wait(60);
		expect(dropped.defaultPrevented).toBe(false);
		expectDeckAsBefore(h, before, els(h.ed).length);
		await expectNothingRan(marks);
	});
});

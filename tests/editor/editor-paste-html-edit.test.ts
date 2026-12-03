// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"enableJavaScriptEvaluation":true,"suppressInsecureJavaScriptEnvironmentWarning":true}}
// JavaScript evaluation is on so that the spy can fire (see the canvas test file).
import { describe, expect, it } from "vitest";
import { ELLIPSE, cleanUp, els, open, role, wrap } from "./clipboard-helpers";
import type { Harness } from "./clipboard-helpers";
import { dbl } from "./format-helpers";
import { HTML, HTML_TABLE, PIECES, PLAIN_MARKUP, danger, drop, expectNothingRan, hits, json, paste, provoke, tickMs, untilCount } from "./paste-html-helpers";
import { enter, pick, tab } from "./layout-helpers";
import { file, pasteEvent, useFakeImage, wait } from "./image-helpers";

// S03: foreign HTML pasted or dropped while text is edited in place, into a table, or into a field
// of the property panel. Only plain text may get in, and as text.

cleanUp();
useFakeImage();

const textOf = (h: Harness, id: string): string => {
	const paras = (els(h.ed).find((e) => e.id === id) as unknown as { paras: { runs: { text: string }[] }[] }).paras;
	return paras.map((p) => p.runs.map((r) => r.text).join("")).join("\n");
};

async function editing(id: string): Promise<{ h: Harness; box: HTMLElement; marks: string[] }> {
	const h = await open();
	const box = await dbl(h.root, id);
	expect(box).not.toBeNull();
	return { h, box, marks: danger() };
}

describe("S03 pasting while text is edited in place", () => {
	it.each(["t1", "s2"])("S03 HTML with plain text in %s: only the plain text goes in, as text, and the paste is taken", async (id) => {
		const { h, box, marks } = await editing(id);
		const e = paste(box, { "text/html": HTML, "text/plain": "pasted" });
		await tickMs();
		expect(e.defaultPrevented).toBe(true);
		// The text was all selected, as when editing starts, so the paste replaces it.
		expect(textOf(h, id)).toBe("pasted");
		expect(json(h)).not.toMatch(/onerror|onload|onclick|<script|<iframe|javascript:|tracker\.example/);
		await expectNothingRan(marks);
	});

	it("S03 HTML with no plain text: taken, and nothing goes in", async () => {
		const { h, box, marks } = await editing("t1");
		const before = textOf(h, "t1");
		const e = paste(box, { "text/html": HTML });
		await tickMs();
		expect(e.defaultPrevented).toBe(true);
		expect(textOf(h, "t1")).toBe(before);
		expect(json(h)).not.toMatch(/onerror|onload|<script|javascript:|tracker\.example/);
		await expectNothingRan(marks);
	});

	it("S03 plain text that is itself markup stays literal text: no node, no run of code", async () => {
		const { h, box, marks } = await editing("t1");
		const e = paste(box, { "text/html": HTML, "text/plain": PLAIN_MARKUP });
		await tickMs();
		expect(e.defaultPrevented).toBe(true);
		expect(textOf(h, "t1")).toContain(PLAIN_MARKUP);
		const live = role(h.root, "slide")?.querySelector('[contenteditable="true"]') as HTMLElement; // redrawn by the paste
		expect(live.querySelectorAll("img, script, svg, iframe, a").length).toBe(0);
		expect(live.textContent).toBe(PLAIN_MARKUP);
		expect(box.isConnected || live.isConnected).toBe(true);
		await expectNothingRan(marks);
	});

	it("S03 HTML dropped into the edited text is handled like a paste: only its plain text goes in", async () => {
		const { h, box, marks } = await editing("t1");
		const over = drop({ "text/html": HTML, "text/plain": "dropped" }, "dragover");
		box.dispatchEvent(over);
		expect(over.defaultPrevented).toBe(true);
		const dropped = drop({ "text/html": HTML, "text/plain": "dropped" });
		box.dispatchEvent(dropped);
		await tickMs();
		expect(dropped.defaultPrevented).toBe(true);
		expect(textOf(h, "t1")).toContain("dropped");
		expect(json(h)).not.toMatch(/onerror|onload|onclick|<script|<iframe|javascript:|tracker\.example/);
		await expectNothingRan(marks);
	});

	it("S03 HTML dropped into the edited text with no plain text: taken, nothing goes in", async () => {
		const { h, box, marks } = await editing("t1");
		const before = textOf(h, "t1");
		const dropped = drop({ "text/html": HTML });
		box.dispatchEvent(dropped);
		await tickMs();
		expect(dropped.defaultPrevented).toBe(true);
		expect(textOf(h, "t1")).toBe(before);
		await expectNothingRan(marks);
	});

	it("S03 element JSON on the clipboard while text is edited goes in as text, not as elements", async () => {
		const { h, box, marks } = await editing("t1");
		const count = els(h.ed).length;
		const e = paste(box, { "text/html": HTML, "text/plain": wrap([ELLIPSE]) });
		await tickMs();
		expect(e.defaultPrevented).toBe(true);
		expect(els(h.ed)).toHaveLength(count);
		expect(textOf(h, "t1")).toContain("deckjson-elements");
		await expectNothingRan(marks);
	});

	it("S03 a picture and HTML pasted into the edited text: only the plain text goes in, no picture is added", async () => {
		const { h, box, marks } = await editing("t1");
		const count = els(h.ed).length;
		const e = pasteEvent([file("400x200")], { html: HTML, text: "pasted" });
		box.dispatchEvent(e);
		await wait(60);
		expect(e.defaultPrevented).toBe(true);
		expect(els(h.ed)).toHaveLength(count);
		expect(textOf(h, "t1")).toBe("pasted");
		await expectNothingRan(marks);
	});

	it("S03 a paste (with or without a picture) that reaches the editor outside the edited text is left alone: nothing inserted", async () => {
		const { h, marks } = await editing("t1");
		const before = json(h);
		const slide = role(h.root, "slide") as HTMLElement;
		for (const at of [h.root, slide]) {
			const e = paste(at, { "text/html": HTML, "text/plain": wrap([ELLIPSE]) });
			expect(e.defaultPrevented).toBe(false);
			const withPicture = pasteEvent([file("400x200")], { html: HTML, text: "x" });
			at.dispatchEvent(withPicture);
			expect(withPicture.defaultPrevented).toBe(false);
		}
		await wait(60);
		expect(json(h)).toBe(before);
		await expectNothingRan(marks);
	});
});

describe("S03 pasting into a table", () => {
	it("S03 HTML pasted onto a selected table adds one new native table (K23), copies nothing that runs, and nothing ran", async () => {
		const h = await open();
		await pick(h.root, "tb1");
		const marks = danger();
		const before = els(h.ed);
		const count = before.length;
		const at = h.root.querySelector('.el[data-id="tb1"] td') ?? h.root;
		paste(at, { "text/html": HTML_TABLE + HTML });
		await untilCount(h, count + 1);
		await tickMs();
		expect(els(h.ed)).toHaveLength(count + 1);
		expect(els(h.ed).at(-1)?.type).toBe("table");
		expect(JSON.stringify(els(h.ed).find((x) => x.id === "tb1"))).toBe(JSON.stringify(before.find((x) => x.id === "tb1")));
		expect(json(h)).not.toMatch(/onerror|onload|onclick|<script|<iframe|javascript:|tracker\.example/);
		await expectNothingRan(marks);
		// HTML pasted while a cell is edited (K21) takes only the plain text: tests/editor/editor-cell-edit.test.ts.
	});
});

describe("S03 fields of the property panel", () => {
	it("S03 a paste of HTML (and of element JSON) into any field of the panel is left to the field: not taken, nothing inserted", async () => {
		const h = await open();
		await pick(h.root, "s1");
		const before = json(h);
		const count = els(h.ed).length;
		const marks = danger();
		let fields = 0;
		for (const name of ["layout", "content", "effects"]) {
			if (!h.root.querySelector(`[data-role="prop-tab"][data-tab="${name}"]`)) continue;
			await tab(h.root, name);
			for (const f of Array.from(h.root.querySelectorAll<HTMLElement>(".dje-props input, .dje-props select, .dje-props textarea"))) {
				fields += 1;
				const e = paste(f, { "text/html": HTML, "text/plain": wrap([ELLIPSE]) });
				expect(e.defaultPrevented, f.dataset.role).toBe(false);
			}
		}
		await tickMs();
		expect(fields).toBeGreaterThan(5);
		expect(json(h)).toBe(before);
		expect(els(h.ed)).toHaveLength(count);
		await expectNothingRan(marks);
	});

	it("S03 markup typed or pasted into the link and tooltip fields is stored as text and shown as a tooltip, never as markup", async () => {
		const h = await open();
		await pick(h.root, "s1");
		await tab(h.root, "effects");
		const marks = danger();
		await enter(h.root, "object-link", `https://example.test/${PIECES.img}${PIECES.script}`);
		await enter(h.root, "object-link-tip", `${PIECES.img}${PIECES.svg}${PIECES.script}`);
		await provoke(h.root);
		const link = (els(h.ed).find((e) => e.id === "s1") as unknown as { link: { url: string; tooltip: string } }).link;
		expect(link.tooltip).toBe(`${PIECES.img}${PIECES.svg}${PIECES.script}`);
		expect(h.root.querySelector('.el[data-id="s1"]')?.querySelectorAll("img, script, iframe, a").length).toBe(0);
		await expectNothingRan(marks);
	});

	it("S03 a javascript: address typed into the link field runs nothing and draws no link", async () => {
		const h = await open();
		await pick(h.root, "s1");
		await tab(h.root, "effects");
		const marks = danger();
		await enter(h.root, "object-link", `javascript:${"__djHits"}.push('field')`);
		await provoke(h.root);
		expect(document.querySelectorAll("a[href]").length).toBe(0);
		expect(hits).toEqual([]);
		await expectNothingRan(marks);
	});
});

// @vitest-environment happy-dom
// The bundled equation renderer is what an export uses when the caller passes none. Its options
// decide what the converter gets, so they are pinned by watching the calls to KaTeX.
import { describe, expect, it, vi } from "vitest";
import { exportPptx } from "../../src/core/export/pptx";

vi.mock("katex", async (importOriginal) => {
	const real = await importOriginal<typeof import("katex")>();
	const renderToString = vi.fn(real.renderToString);
	return { ...real, default: { ...real, renderToString }, renderToString };
});
import { renderToString } from "katex";

const eq = (id: string, tex: string): Record<string, unknown> => ({ id, type: "text", x: 0, y: 0, w: 300, h: 60, paras: [{ runs: [{ text: tex }], math: true }] });

describe("X08 mutation the bundled renderer's options", () => {
	it("X08 every equation is rendered as MathML only, in display mode, and an error is thrown rather than drawn", async () => {
		const spy = vi.mocked(renderToString);
		spy.mockClear();
		const deck = { format: "deckjson", version: 1, pages: [{ id: "p1", elements: [eq("e1", "x^2"), eq("e2", "\\frac{a}{b}")] }] };
		const r = await exportPptx(deck, { doc: document, lang: "en" });
		expect(r.problems).toEqual([]);
		expect(spy.mock.calls.map((c) => c[0])).toEqual(["x^2", "\\frac{a}{b}"]);
		for (const c of spy.mock.calls) expect(c[1]).toEqual({ output: "mathml", displayMode: true, throwOnError: true });
	});
});

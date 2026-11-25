// @vitest-environment happy-dom
// X06, native path: the native mapping throwing for one chart. The mapping is replaced by one that
// throws for options carrying a marker, since the real one is written not to throw.
import JSZip from "jszip";
import { describe, expect, it, vi } from "vitest";
import { exportPptx } from "../../src/core/export/pptx";
import { installFakeCanvas } from "./render-dom";

vi.mock("../../src/core/export/native-chart", async (importOriginal) => {
	const real = await importOriginal<typeof import("../../src/core/export/native-chart")>();
	return {
		...real,
		nativeMap: (op: unknown, labels: Parameters<typeof real.nativeMap>[1]) => {
			if ((op as { boom?: boolean }).boom) throw new Error("boom");
			return real.nativeMap(op, labels);
		},
	};
});

installFakeCanvas();

const cats = { xAxis: { type: "category", data: ["a", "b"] }, yAxis: { type: "value" } };
const chart = (id: string, option: object): object => ({ id, type: "chart", x: 30, y: 70, w: 410, h: 290, native: true, option });
const deckOf = (...pages: object[][]): object => ({ format: "deckjson", version: 1, pages: pages.map((elements, i) => ({ id: `p${i + 1}`, elements })) });

describe("X06 native mapping that throws", () => {
	it("X06 a native chart the mapping throws for is exported as an image with a notice; a good native chart stays native", async () => {
		const deck = deckOf([chart("c1", { ...cats, boom: true, series: [{ type: "bar", data: [1, 2] }] })], [chart("c2", { ...cats, series: [{ type: "bar", data: [1, 2] }] })]);
		const r = await exportPptx(deck, { doc: document, lang: "en" });
		const zip = await JSZip.loadAsync(r.bytes);
		expect(r.problems).toEqual([{ kind: "native-chart", page: 1, elementId: "c1", detail: "error" }]);
		expect(await zip.file("ppt/slides/slide1.xml")?.async("string")).toContain("<p:pic>");
		expect(await zip.file("ppt/slides/slide2.xml")?.async("string")).toContain("<p:graphicFrame>");
	});

	it("X06 a native chart that cannot be written natively nor drawn gets the placeholder and both notices", async () => {
		const deck = deckOf([chart("c1", { ...cats, xAxis: { type: "category", data: ["a"] }, yAxis: { type: "fooBar" }, boom: true, series: [{ type: "bar", data: [1] }] })]);
		const r = await exportPptx(deck, { doc: document, lang: "en" });
		expect(r.problems.map((p) => [p.kind, p.page, p.elementId])).toEqual([["native-chart", 1, "c1"], ["chart", 1, "c1"]]);
		expect(r.problems[1]?.detail).toContain("fooBar");
	});
});

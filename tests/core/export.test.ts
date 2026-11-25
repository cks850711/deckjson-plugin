// @vitest-environment happy-dom
// Stage 2 (pptx export) unit items. Each todo becomes a real test with the same name when the
// item is built; the comparison items X01-X05 live in the private harness (npm run compare:export).
import JSZip from "jszip";
import { describe, expect, it, test } from "vitest";
import { CHART_PLACEHOLDER } from "../../src/core/export/placeholder";
import { exportPptx } from "../../src/core/export/pptx";
import { installFakeCanvas } from "./render-dom";

installFakeCanvas();

type Rec = Record<string, unknown>;

const good: Rec = { xAxis: { type: "category", data: ["a", "b"] }, yAxis: { type: "value" }, series: [{ type: "bar", data: [1, 2] }] };
// ECharts throws "Component xAxis.fooBar is used but not imported" for this one
const bad: Rec = { ...good, xAxis: { type: "fooBar" } };
// An object where the export library wants a string: it only fails later, while writing the file
const badName: Rec = { ...good, series: [{ type: "bar", name: { a: 1 }, data: [1, 2] }] };

const text = (id: string, t: string): Rec => ({ id, type: "text", x: 0, y: 0, w: 300, h: 40, text: t });
const chart = (id: string, option: Rec, extra: Rec = {}): Rec => ({ id, type: "chart", x: 30, y: 70, w: 410, h: 290, option, ...extra });
const deckOf = (...pages: Rec[][]): Rec => ({ format: "deckjson", version: 1, pages: pages.map((elements, i) => ({ id: `p${i + 1}`, elements })) });

async function run(deck: Rec): Promise<{ zip: JSZip; problems: Awaited<ReturnType<typeof exportPptx>>["problems"] }> {
	const r = await exportPptx(deck, { doc: document, lang: "en" });
	return { zip: await JSZip.loadAsync(r.bytes), problems: r.problems };
}

const read = async (zip: JSZip, name: string): Promise<string> => (await zip.file(name)?.async("string")) ?? "";

/** The picture named `name` on slide `n`: its frame, alt text and the bytes of its image. */
async function picture(zip: JSZip, n: number, name: string): Promise<{ frame: string; descr: string; bytes: Uint8Array } | null> {
	const xml = await read(zip, `ppt/slides/slide${n}.xml`);
	const pic = [...xml.matchAll(/<p:pic>[\s\S]*?<\/p:pic>/g)].map((m) => m[0]).find((p) => p.includes(`name="${name}"`));
	if (!pic) return null;
	const rid = /r:embed="([^"]+)"/.exec(pic)?.[1] ?? "";
	const rels = await read(zip, `ppt/slides/_rels/slide${n}.xml.rels`);
	const rel = [...rels.matchAll(/<Relationship [^>]*>/g)].map((m) => m[0]).find((r) => r.includes(`Id="${rid}"`));
	const target = /Target="\.\.\/([^"]+)"/.exec(rel ?? "")?.[1] ?? "";
	const bytes = (await zip.file(`ppt/${target}`)?.async("uint8array")) ?? new Uint8Array();
	return { frame: /<a:off [^>]*\/>\s*<a:ext [^>]*\/>/.exec(pic)?.[0] ?? "", descr: /descr="([^"]*)"/.exec(pic)?.[1] ?? "", bytes };
}

const placeholderBytes = (): Uint8Array => new Uint8Array(Buffer.from(CHART_PLACEHOLDER.slice(CHART_PLACEHOLDER.indexOf(",") + 1), "base64"));

describe("X06 a broken chart", () => {
	it("X06 an image chart that ECharts rejects becomes a placeholder; the other pages export as usual", async () => {
		const deck = deckOf([text("t1", "Hello")], [chart("c1", bad)], [text("t3", "World"), chart("c3", good, { x: 500 })]);
		const { zip, problems } = await run(deck);
		expect(await read(zip, "ppt/slides/slide1.xml")).toContain("Hello");
		expect(await read(zip, "ppt/slides/slide3.xml")).toContain("World");
		// The good chart on page 3 is drawn, not replaced
		const ok = await picture(zip, 3, "c3");
		expect(ok).not.toBeNull();
		expect(ok?.bytes).not.toEqual(placeholderBytes());
		// The broken one sits where the chart was, as big as the chart was, with the placeholder image
		const ph = await picture(zip, 2, "c1");
		expect(ph?.bytes).toEqual(placeholderBytes());
		const ref = await picture((await run(deckOf([text("t1", "Hello")], [chart("c1", good)]))).zip, 2, "c1");
		expect(ph?.frame).toBe(ref?.frame);
		expect(ph?.descr).toContain("placeholder");
		// One readable notice: which page, which element, what ECharts said
		expect(problems).toEqual([{ kind: "chart", page: 2, elementId: "c1", detail: expect.stringContaining("fooBar") as string }]);
	});

	it("X06 several broken charts are each replaced and each reported, on the page and on the master", async () => {
		const deck = { ...deckOf([chart("a", bad), chart("b", good, { x: 500 })], [chart("c", bad, { alt: "Sales" })]), master: { on: true, flatten: true, elements: [chart("m", bad, { x: 700, y: 10, w: 100, h: 80 })] } };
		const { zip, problems } = await run(deck);
		expect(problems.map((p) => [p.kind, p.page, p.elementId])).toEqual([["chart", 1, "m"], ["chart", 1, "a"], ["chart", 2, "m"], ["chart", 2, "c"]]);
		expect((await picture(zip, 1, "a"))?.bytes).toEqual(placeholderBytes());
		expect((await picture(zip, 1, "b"))?.bytes).not.toEqual(placeholderBytes());
		// The alt text the author wrote is kept, with the notice after it
		expect((await picture(zip, 2, "c"))?.descr).toMatch(/^Sales \(.*placeholder.*\)$/);
	});

	it("X06 a native chart that fails while the file is written is exported as an image, with a notice for it", async () => {
		const deck = deckOf([text("t1", "Hello")], [chart("c1", badName, { native: true })], [text("t3", "World")]);
		const { zip, problems } = await run(deck);
		expect(await read(zip, "ppt/slides/slide1.xml")).toContain("Hello");
		expect(await read(zip, "ppt/slides/slide3.xml")).toContain("World");
		// No native chart part is left; the chart is a picture on its own page
		expect(Object.keys(zip.files).filter((n) => n.startsWith("ppt/charts/"))).toEqual([]);
		expect(await picture(zip, 2, "c1")).not.toBeNull();
		expect(problems).toContainEqual({ kind: "native-chart", page: 2, elementId: "c1", detail: "writeFailed" });
	});

	it("X06 a failure that is not about a native chart is still an error", async () => {
		await expect(exportPptx(deckOf([text("t1", "x")]), { doc: null as unknown as Document })).rejects.toThrow();
	});
});

test.todo("X07 the exported pptx is compressed, so the file is not twice the size");
test.todo("X08 when the equation renderer fails to load, the export writes the equation as text with a notice instead of failing");

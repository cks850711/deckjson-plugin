// @vitest-environment happy-dom
// X03: line breaks inside a paragraph or a table cell must export as the same lines the canvas
// shows. The canvas keeps the text with white-space: pre-wrap, so "\n" ends a line, "\r\n" is one
// break, and one trailing "\n" adds no empty line. The package is read back as PowerPoint reads it:
// a paragraph (a:p) is a line, and so is every a:br inside it.
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportPptx } from "../../src/core/export/pptx";

/** The lines the canvas shows for a text that has hard line breaks only. */
function canvasLines(text: string): string[] {
	const lines = text.split(/\r?\n/);
	if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
	return lines;
}

/** The lines of one text body: every paragraph starts a line, every a:br inside it starts another. */
function bodyLines(body: string): string[] {
	const out: string[] = [];
	for (const p of body.matchAll(/<a:p>[\s\S]*?<\/a:p>/g)) {
		let cur = "";
		for (const t of p[0].matchAll(/<a:br\/>|<a:br>[\s\S]*?<\/a:br>|<a:t>([^<]*)<\/a:t>/g)) {
			if (t[1] === undefined) {
				out.push(cur);
				cur = "";
			} else cur += t[1];
		}
		out.push(cur);
	}
	return out;
}

const frameOf = (slide: string, id: string, tag: "p:sp" | "p:graphicFrame"): string => {
	const at = slide.indexOf(`name="${id}"`);
	return slide.slice(at, slide.indexOf(`</${tag}>`, at));
};

async function slideXml(elements: unknown[]): Promise<string> {
	const deck = { format: "deckjson", version: 1, pages: [{ id: "p1", elements }] };
	const zip = await JSZip.loadAsync((await exportPptx(deck, { doc: document })).bytes);
	return (await zip.file("ppt/slides/slide1.xml")?.async("string")) ?? "";
}

const box = (id: string, paras: unknown[]): unknown => ({ id, type: "text", x: 10, y: 10, w: 400, h: 200, paras });
const table = (id: string, cells: unknown[]): unknown => ({ id, type: "table", x: 10, y: 300, colW: cells.map(() => 120), rowH: [40], cells: [cells] });
const flat = (text: string): unknown => ({ text });
const mixed = (...runs: unknown[]): unknown => ({ text: "", runs });

describe("X03 line breaks in a text paragraph", () => {
	const cases: [string, unknown[], string[][]][] = [
		["a run with a break followed by a run on the same line", [{ runs: [{ text: "line1\nline2" }, { text: "tail", bold: true }] }], [["line1", "line2tail"]]],
		["one trailing break adds no line", [{ runs: [{ text: "end\n" }] }], [["end"]]],
		["a blank line stays", [{ runs: [{ text: "a\n\nb" }] }], [["a", "", "b"]]],
		["\\r\\n is one break", [{ runs: [{ text: "a\r\nb" }, { text: "c" }] }], [["a", "bc"]]],
		["a paragraph that starts with a break", [{ runs: [{ text: "\nb" }] }], [["", "b"]]],
		["a break between runs", [{ runs: [{ text: "x" }, { text: "\n" }, { text: "y", italic: true }] }], [["x", "y"]]],
		["the next paragraph stays a separate line", [{ runs: [{ text: "a\nb" }] }, { runs: [{ text: "c" }] }], [["a", "b"], ["c"]]],
	];
	for (const [name, paras, want] of cases) {
		it(`X03 ${name}`, async () => {
			const body = frameOf(await slideXml([box("t1", paras)]), "t1", "p:sp");
			expect(bodyLines(body)).toEqual(want.flat());
			expect(body).not.toMatch(/<a:t>[^<]*[\r\n]/);
			// Every paragraph of the input is still one paragraph of the output
			expect((body.match(/<a:p>/g) ?? []).length).toBe(want.length);
		});
	}

	it("X03 keeps one bullet for a paragraph that has a break", async () => {
		const body = frameOf(await slideXml([box("t1", [{ runs: [{ text: "a\nb" }], bullet: { type: "bullet", level: 0 } }])]), "t1", "p:sp");
		expect((body.match(/<a:buChar/g) ?? []).length).toBe(1);
		expect(bodyLines(body)).toEqual(["a", "b"]);
	});

	it("X03 leaves a paragraph without a break exactly as before", async () => {
		const body = frameOf(await slideXml([box("t1", [{ runs: [{ text: "ab" }, { text: "c", bold: true }] }])]), "t1", "p:sp");
		expect(body).not.toContain("<a:br");
		expect(bodyLines(body)).toEqual(["abc"]);
	});
});

describe("X03 line breaks in a table cell", () => {
	const cells: [string, unknown][] = [
		["a flat cell with one trailing break", flat("a\n")],
		["a flat cell with a blank last line", flat("b\n\n")],
		["a flat cell with \\r\\n", flat("x\r\ny")],
		["a flat cell with a break in the middle", flat("x\ny")],
		["a flat cell without a break", flat("plain")],
		["a mixed cell: a break inside a run, then runs on the same line", mixed({ text: "氧化鐵黑\nFe" }, { text: "3", sub: true }, { text: "O" }, { text: "4", sub: true })],
		["a mixed cell with a run that starts with a break", mixed({ text: "Fe" }, { text: "3", sub: true }, { text: "\nO" }, { text: "4", sub: true })],
		["a mixed cell with a blank line", mixed({ text: "第一行\n\n第三行 H" }, { text: "2", sub: true }, { text: "O" })],
		["a mixed cell with one trailing break", mixed({ text: "x" }, { text: "y\n", bold: true })],
	];
	for (const [name, cell] of cells) {
		it(`X03 ${name}`, async () => {
			const text = (cell as { runs?: { text: string }[]; text: string }).runs?.map((r) => r.text).join("") ?? (cell as { text: string }).text;
			const body = frameOf(await slideXml([table("tb", [cell])]), "tb", "p:graphicFrame");
			expect(bodyLines(body)).toEqual(canvasLines(text));
			expect(body).not.toMatch(/<a:t>[^<]*[\r\n]/);
		});
	}
});

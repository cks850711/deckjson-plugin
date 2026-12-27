// @vitest-environment happy-dom
// X09: the fonts of a text link in the exported file. PowerPoint ignores the fonts of a run whose
// children are out of schema order, so the order is what these tests check, not only the names.
import { describe, expect, it } from "vitest";
import { patchFonts } from "../../src/core/export/xml";
import { deckOf, exportZip, page, read, type Rec } from "./export-zip-helpers";

const fonts = { ea: "PingFang TC", latin: "Fira Sans", tableLatin: "Table Face" };

/** Children of CT_TextCharacterProperties, in schema order. */
const ORDER = ["ln", "noFill", "solidFill", "gradFill", "effectLst", "highlight", "uFill", "latin", "ea", "cs", "sym", "hlinkClick", "hlinkMouseOver", "rtl", "extLst"];

interface Run {
	text: string;
	/** Names of the direct children of the run properties. */
	children: string[];
	faces: (string | null)[];
}

function readRuns(xml: string): Run[] {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	return Array.from(doc.getElementsByTagName("a:r")).map((r) => {
		const kids = Array.from(r.getElementsByTagName("a:rPr")[0]?.children ?? []);
		const face = (n: string): string | null => kids.find((k) => k.tagName === `a:${n}`)?.getAttribute("typeface") ?? null;
		return { text: r.getElementsByTagName("a:t")[0]?.textContent ?? "", children: kids.map((k) => k.tagName.replace("a:", "")), faces: [face("latin"), face("ea"), face("cs")] };
	});
}

const inOrder = (names: string[]): boolean => names.every((n, i) => ORDER.includes(n) && (i === 0 || ORDER.indexOf(names[i - 1] ?? "") <= ORDER.indexOf(n)));

const link = { url: "https://example.com/" };
const textBox = (runs: Rec[]): Rec => ({ id: "t", type: "text", x: 0, y: 0, w: 400, h: 60, paras: [{ runs }] });

async function runsOf(elements: Rec[], extra: Rec = {}): Promise<Run[]> {
	const { zip } = await exportZip(deckOf([page("p1", elements), page("p2", [])], { fonts, ...extra }));
	return readRuns(await read(zip, "ppt/slides/slide1.xml"));
}

describe("X09 fonts of text links", () => {
	it("X09 a link has the same fonts as the text around it, written before the link", async () => {
		const runs = await runsOf([textBox([{ text: "前文 a" }, { text: "連結 b", color: "1155CC", underline: true, link }, { text: "無色連結", link }, { text: "跳頁", color: "1155CC", link: { slide: 2 } }])]);
		expect(runs.map((r) => r.text)).toEqual(["前文 a", "連結 b", "無色連結", "跳頁"]);
		for (const r of runs) {
			expect(r.faces, r.text).toEqual(["Fira Sans", "PingFang TC", "Fira Sans"]);
			expect(inOrder(r.children), `${r.text}: ${r.children.join(" ")}`).toBe(true);
		}
		expect(runs.map((r) => r.children.includes("hlinkClick"))).toEqual([false, true, true, true]);
	});

	it("X09 a link with its own font keeps it, and theme fonts work the same way", async () => {
		const own = await runsOf([textBox([{ text: "連結", fontFace: "Own Face", link }])]);
		expect(own[0]?.faces).toEqual(["Own Face", "Own Face", "Own Face"]);
		expect(inOrder(own[0]?.children ?? [])).toBe(true);
		const themed = await runsOf([textBox([{ text: "連結", link }])], { fontMode: "inherit" });
		expect(themed[0]?.faces).toEqual(["+mn-lt", "+mn-ea", "+mn-cs"]);
		expect(inOrder(themed[0]?.children ?? [])).toBe(true);
	});

	it("X09 keeps the link itself whole, with what is inside it", () => {
		const hl = '<a:hlinkClick r:id="rId2" tooltip=""> <a:extLst><a:ext uri="{A}"/></a:extLst></a:hlinkClick>';
		expect(patchFonts(`<a:rPr b="1"><a:solidFill/>${hl}</a:rPr>`, "LT", "locked", fonts, "en")).toBe(
			`<a:rPr lang="en" b="1"><a:solidFill/><a:latin typeface="LT"/><a:ea typeface="PingFang TC"/><a:cs typeface="LT"/>${hl}</a:rPr>`,
		);
	});

	it("X09 puts the fonts before every property the schema lists after them", () => {
		for (const tag of ["sym", "hlinkClick", "hlinkMouseOver", "rtl", "extLst"]) {
			const out = patchFonts(`<a:rPr><a:ln/><a:${tag}/></a:rPr>`, "LT", "locked", fonts, "en");
			expect(out.indexOf("<a:cs "), tag).toBeLessThan(out.indexOf(`<a:${tag}`));
			expect(out.indexOf("<a:ln/>"), tag).toBeLessThan(out.indexOf("<a:latin "));
		}
	});
});

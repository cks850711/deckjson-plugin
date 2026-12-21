// @vitest-environment happy-dom
// S06: the panel's link field refuses a javascript:, vbscript: or data: address, says so, and leaves
// the link as it was; a paste drops such a link from what it brings. Every other address is taken
// and kept as typed.
import { describe, expect, it } from "vitest";
import { cleanUp, el, open, pasteIn, wrap } from "./clipboard-helpers";
import { enter, pick, role, tab, value } from "./layout-helpers";

cleanUp();

const BAD = ["javascript:alert(1)", "  JaVaScRiPt:alert(1)", "data:text/html,x", "vbscript:x", "java\tscript:x", "&#106;avascript:x", "%6Aavascript:x"];
const KEPT = ["file:///C:/a/b.pdf", "file://server/share/a.pdf", "\\\\server\\share\\a.pdf", "//server/share/a.pdf", "資料/報告.pdf", "../附件.xlsx", "C:\\Users\\a\\b.pdf", "ftp://a.example/b", "notes://open/x", "ms-msdt:id=x"];

describe("S06 the panel link field", () => {
	it.each(BAD)("S06 %j is refused: the link stays as it was, the field shows it, the person is told", async (url) => {
		const h = await open();
		await pick(h.root, "s1");
		await tab(h.root, "effects");
		await enter(h.root, "object-link", "https://ok.example/");
		await enter(h.root, "object-link", url);
		expect(el(h.ed, "s1").link).toEqual({ url: "https://ok.example/" });
		expect(value(h.root, "object-link")).toBe("https://ok.example/");
		expect(h.notices).toHaveLength(1);
	});

	it("S06 a refused address on an element with no link leaves it with none", async () => {
		const h = await open();
		await pick(h.root, "s1");
		await tab(h.root, "effects");
		await enter(h.root, "object-link", "javascript:x");
		expect(el(h.ed, "s1").link).toBeUndefined();
		expect(value(h.root, "object-link")).toBe("");
		expect(h.notices).toHaveLength(1);
	});

	it.each(["https://a.example/x", "mailto:a@b.example", "tel:+886123", ...KEPT])("S06 %j is taken as typed, with no notice", async (url) => {
		const h = await open();
		await pick(h.root, "s1");
		await tab(h.root, "effects");
		await enter(h.root, "object-link", url);
		expect(el(h.ed, "s1").link).toEqual({ url });
		expect(h.notices).toEqual([]);
	});

	it("S06 a page jump and clearing the field work as before", async () => {
		const h = await open();
		await pick(h.root, "s1");
		await tab(h.root, "effects");
		await enter(h.root, "object-link", "#2");
		expect(el(h.ed, "s1").link).toEqual({ slide: 2 });
		await enter(h.root, "object-link", "");
		expect(el(h.ed, "s1").link).toBeUndefined();
		expect(role(h.root, "object-link")).not.toBeNull();
		expect(h.notices).toEqual([]);
	});
});

describe("S06 a paste", () => {
	it.each(BAD)("S06 %j in pasted links is dropped, the safe link comes along", async (url) => {
		const h = await open();
		const list = [
			{ id: "n1", type: "shape", shape: "rect", x: 10, y: 10, w: 50, h: 30, link: { url } },
			{ id: "n2", type: "text", x: 10, y: 60, w: 100, h: 30, paras: [{ runs: [{ text: "a", link: { url } }, { text: "b", link: { url: "https://ok.example" } }] }] },
		];
		await pasteIn(h.root, wrap(list));
		const text = JSON.stringify(h.ed.elements());
		expect(text).not.toMatch(/javascript|vbscript|data:text|&#106|%6A/i);
		expect(text).toContain("https://ok.example");
	});

	it.each(KEPT)("S06 %j in pasted links comes along as it was", async (url) => {
		const h = await open();
		const list = [
			{ id: "n1", type: "shape", shape: "rect", x: 10, y: 10, w: 50, h: 30, link: { url } },
			{ id: "n2", type: "text", x: 10, y: 60, w: 100, h: 30, paras: [{ runs: [{ text: "a", link: { url } }] }] },
		];
		await pasteIn(h.root, wrap(list));
		const text = JSON.stringify(h.ed.elements());
		expect(text.split(JSON.stringify(url).slice(1, -1)).length - 1).toBe(2);
	});
});

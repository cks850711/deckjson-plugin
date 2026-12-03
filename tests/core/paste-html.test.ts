// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cleanCss, sanitizeHtml } from "../../src/core/render/paste-html";

// K23 (and S03): foreign html is parsed in a document without a browsing context and copied element
// by element into nodes this code creates. Only known tags and a short list of attributes get across;
// nothing that can run, load or navigate does.

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const clean = (html: string, max?: { elements?: number; depth?: number }) => {
	const r = sanitizeHtml(window, html, max);
	if (!r) return null;
	const box = document.createElement("div");
	box.append(r.fragment);
	return { box, ...r };
};
const html = (s: string): string => clean(s)?.box.innerHTML ?? "NULL";

describe("K23 which elements get across", () => {
	it("K23 a table with its text and formatting tags is copied as it is", () => {
		expect(html("<table><tbody><tr><td>a <b>b</b> <i>c</i></td><th>d</th></tr></tbody></table>")).toBe("<table><tbody><tr><td>a <b>b</b> <i>c</i></td><th>d</th></tr></tbody></table>");
	});

	it("K23 elements that run or load something are dropped with their content", () => {
		const bad = ["script", "object", "applet", "template", "noscript", "svg", "math", "form", "button", "textarea", "select", "video", "audio", "picture", "canvas", "dialog", "title"];
		for (const tag of bad) expect(html(`<table><tr><td>keep<${tag} src="x" href="x" data="x">inside</${tag}></td></tr></table>`), tag).toBe("<table><tbody><tr><td>keep</td></tr></tbody></table>");
		expect(html("<table><tr><td>keep<iframe>inside</iframe></td></tr></table>")).toBe("<table><tbody><tr><td>keep</td></tr></tbody></table>");
		for (const tag of ["embed", "meta", "link", "base", "input", "source"]) expect(html(`<table><tr><td>keep<${tag} src="x" href="x" content="x"></td></tr></table>`), tag).toBe("<table><tbody><tr><td>keep</td></tr></tbody></table>");
	});

	it("K23 an element this code does not know becomes a span, so no custom element can be created from pasted names", () => {
		expect(html("<table><tr><td><my-widget>a</my-widget><blink>b</blink><details>c</details></td></tr></table>")).toBe(
			"<table><tbody><tr><td><span>a</span><span>b</span><span>c</span></td></tr></tbody></table>",
		);
	});

	it("K23 comments and processing instructions are not copied", () => {
		expect(html("<table><tr><td>a<!--[if gte mso 9]><xml>x</xml><![endif]-->b</td></tr></table>")).toBe("<table><tbody><tr><td>ab</td></tr></tbody></table>");
	});

	it("K23 every element in the result is created by this code: none of the parsed nodes is moved", () => {
		const r = sanitizeHtml(window, "<table><tr><td>a</td></tr></table>");
		const parsedTable = new DOMParser().parseFromString("<table><tr><td>a</td></tr></table>", "text/html").querySelector("table");
		const table = r?.fragment.querySelector("table");
		expect(table).not.toBe(parsedTable);
		expect(table?.ownerDocument).toBe(document);
	});
});

describe("K23 which attributes get across", () => {
	it("K23 event handlers and every attribute outside the list are dropped, the layout ones stay", () => {
		const out = html(`<table border="1" onload="x()" background="http://e.example/a.png" id="i"><tr onclick="x()"><td colspan="2" rowspan="1" align="center" valign="top" bgcolor="#fff" width="10" height="5" nowrap onmouseover="x()" title="t" data-x="y" class="xl65" style="color:red">a</td></tr></table>`);
		expect(out).not.toMatch(/onload|onclick|onmouseover|background=|id=|title=|data-x/);
		expect(out).toContain('colspan="2"');
		expect(out).toContain('align="center"');
		expect(out).toContain('bgcolor="#fff"');
		expect(out).toContain('class="xl65"');
		expect(out).toContain('border="1"');
	});

	it("K23 a link keeps its text and loses its address", () => {
		expect(html(`<table><tr><td><a href="javascript:alert(1)" target="_blank" onclick="x()">open</a></td></tr></table>`)).toBe("<table><tbody><tr><td><a>open</a></td></tr></tbody></table>");
	});

	it("K23 a picture is kept only when its address is picture data inside the html", () => {
		const r = clean(`<table><tr><td><img src="${PNG}" width="3" height="2"><img src="http://e.example/a.png"><img src="javascript:x()"><img src="data:text/html,<script>x()</script>"><img srcset="http://e.example/b.png 2x"><img></td></tr></table>`);
		const imgs = Array.from(r?.box.querySelectorAll("img") ?? []);
		expect(imgs).toHaveLength(1);
		expect(imgs[0]?.getAttribute("src")).toBe(PNG);
		expect(imgs[0]?.getAttribute("srcset")).toBeNull();
		expect(r?.skipped).toBe(5);
	});

	it("K23 pictures outside a table cell are dropped but not counted as lost cell pictures", () => {
		const r = clean(`<img src="http://e.example/a.png"><table><tr><td>a</td></tr></table>`);
		expect(r?.skipped).toBe(0);
		expect(r?.box.querySelector("img")).toBeNull();
	});
});

describe("K23 style", () => {
	it("K23 a style attribute loses everything that can fetch or run", () => {
		const bad = [
			"background:url(http://e.example/a.png)",
			"background-image:URL( 'http://e.example/a.png' )",
			"background:\\75rl(http://e.example/a.png)",
			"background:image-set('http://e.example/a.png' 1x)",
			"width:expression(alert(1))",
			"behavior:url(#default#VML)",
			"list-style:src(http://e.example/a.png)",
			"content:element(#x)",
			"background:cross-fade(url(a), url(b))",
		];
		for (const css of bad) {
			const out = cleanCss(css);
			expect(out, css).not.toMatch(/(^|[^-\w])(url|src|image-set|cross-fade|element|expression)\s*\(/i);
			expect(out, css).not.toContain("\\");
		}
	});

	it("K23 a plain style is not changed", () => {
		expect(cleanCss("color:#C00000;font-weight:700;background:rgb(1, 2, 3)")).toBe("color:#C00000;font-weight:700;background:rgb(1, 2, 3)");
	});

	it("K23 an import is made harmless and a rule's colour stays", () => {
		const out = cleanCss("@import url(http://e.example/a.css);.a{color:red}");
		expect(out).not.toMatch(/@import/);
		expect(out).toContain(".a{color:red}");
	});

	it("K23 style elements are collected, cleaned, and left out of the copied tree", () => {
		const r = clean(`<style>.a{background:url(http://e.example/b.png);color:red}</style><table><tr><td class="a">x</td></tr></table>`);
		expect(r?.styles).toHaveLength(1);
		expect(r?.styles[0]).toContain("color:red");
		expect(r?.styles[0]).not.toMatch(/url\(/i);
		expect(r?.box.querySelector("style")).toBeNull();
	});

	it("K23 a style element in the head of a whole page is found too", () => {
		const r = clean(`<html><head><style>td{color:red}</style></head><body><table><tr><td>x</td></tr></table></body></html>`);
		expect(r?.styles).toHaveLength(1);
	});

	it("K23 the style attribute of a copied element is the cleaned one", () => {
		const r = clean(`<table><tr><td style="color:red;background:url(http://e.example/a.png)">x</td></tr></table>`);
		const style = r?.box.querySelector("td")?.getAttribute("style") ?? "";
		expect(style).toContain("color:red");
		expect(style).not.toMatch(/(^|[^-\w])url\s*\(/i);
	});
});

describe("K23 size", () => {
	it("K23 more elements than the limit give no result", () => {
		expect(clean("<table><tr><td>a</td><td>b</td><td>c</td></tr></table>", { elements: 8 })).toBeNull();
		expect(clean("<table><tr><td>a</td><td>b</td><td>c</td></tr></table>", { elements: 9 })).not.toBeNull();
	});

	it("K23 nesting is cut at the depth limit without recursion, so a very deep paste does not overflow the stack", () => {
		const deep = `${"<div>".repeat(400)}x${"</div>".repeat(400)}<table><tr><td>t</td></tr></table>`;
		const r = clean(deep, { depth: 100 });
		expect(r).not.toBeNull();
		let depth = 0;
		for (let n: Element | null = r?.box.querySelector("div") ?? null; n; n = n.firstElementChild) depth++;
		expect(depth).toBeLessThanOrEqual(101);
	});

	it("K23 html with no table gives an empty result the caller can see", () => {
		expect(clean("<p>just text</p>")?.box.querySelector("table")).toBeNull();
	});
});

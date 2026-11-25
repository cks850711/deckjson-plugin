// @vitest-environment happy-dom
// happy-dom over jsdom: see render-dom.ts. Its DOMParser needs a small fix-up, see markup-dom.ts.
import { describe, expect, it } from "vitest";
import { appendHTML, htmlClean, setHTML } from "../../src/core/render/sanitize";
import { makeDoc } from "./markup-dom";

// S01: markup strings from a foreign deck (labels, icons) are parsed apart, checked against allow
// lists and only then moved into the page. These tests call setHTML(), appendHTML() and htmlClean()
// directly and look at the nodes that end up in the target and at what was reported as removed.

const SVG = "http://www.w3.org/2000/svg";
const MATHML = "http://www.w3.org/1998/Math/MathML";

interface Filled {
	readonly target: Element;
	readonly dropped: string[];
	readonly html: string;
}

function fill(html: string, kind: "div" | "svg" = "div"): Filled {
	const doc = makeDoc();
	const target = kind === "svg" ? doc.createElementNS(SVG, "g") : doc.createElement("div");
	const dropped: string[] = [];
	setHTML(target, html, (what) => dropped.push(what));
	return { target, dropped, html: target.innerHTML };
}

const tags = (root: Element): string[] => Array.from(root.querySelectorAll("*")).map((n) => n.localName);

describe("S01 allowed and unknown elements", () => {
	const KEPT: [string, string][] = [
		["b", "<b>x</b>"],
		["br", "x<br>y"],
		["code", "<code>x</code>"],
		["details", "<details>x</details>"],
		["div", "<div>x</div>"],
		["h4", "<h4>x</h4>"],
		["kbd", "<kbd>x</kbd>"],
		["label", "<label>x</label>"],
		["li", "<ul><li>x</li></ul>"],
		["mark", "<mark>x</mark>"],
		["option", "<option>x</option>"],
		["p", "<p>x</p>"],
		["span", "<span>x</span>"],
		["sub", "<sub>x</sub>"],
		["summary", "<details><summary>x</summary></details>"],
		["sup", "<sup>x</sup>"],
		["table", "<table><tbody><tr><td>x</td></tr></tbody></table>"],
		["tbody", "<table><tbody><tr><td>x</td></tr></tbody></table>"],
		["td", "<table><tbody><tr><td>x</td></tr></tbody></table>"],
		["th", "<table><thead><tr><th>x</th></tr></thead></table>"],
		["thead", "<table><thead><tr><th>x</th></tr></thead></table>"],
		["tr", "<table><tbody><tr><td>x</td></tr></tbody></table>"],
		["u", "<u>x</u>"],
		["ul", "<ul><li>x</li></ul>"],
	];

	it.each(KEPT)("S01 <%s> is kept", (tag, html) => {
		const f = fill(html);
		expect(f.target.querySelector(tag), f.html).not.toBeNull();
		expect(f.dropped).toEqual([]);
	});

	it("S01 elements that are not listed are unwrapped: their children stay, and each is reported", () => {
		const f = fill("<i>a<b>b</b></i><a href=x>c</a><section><em>d</em></section><font>e</font><img src=x alt=y>f<input value=z>");
		expect(f.html).toBe("a<b>b</b>cdef");
		expect(f.dropped).toEqual(["<i>", "<a>", "<section>", "<em>", "<font>", "<img>", "<input>"]);
	});

	it("S01 what sits inside an unwrapped element is cleaned before it is moved up", () => {
		const f = fill('<i><b onclick="x" id="y">t</b><script>LEAK</script></i><section><div style="background:red"><a>l</a></div></section>');
		expect(f.html).toBe("<b>t</b><div>l</div>");
		expect(f.dropped).toContain("b[onclick]");
		expect(f.dropped).toContain("b[id]");
		expect(f.dropped).toContain("<script>");
		expect(f.dropped).toContain("div[style]");
	});

	it("S01 the children of a kept element are cleaned too, at every depth", () => {
		const f = fill('<div><p><span onmouseover="x">a<i>b</i></span></p><ul><li><u id="z">c</u></li></ul></div>');
		expect(f.html).toBe("<div><p><span>ab</span></p><ul><li><u>c</u></li></ul></div>");
	});

	const DROPPED = ["script", "style", "template", "noscript", "iframe", "frame", "frameset", "object", "noembed", "noframes", "textarea", "title", "xmp"];

	it.each(DROPPED)("S01 <%s> goes with its content and does not leak as text", (name) => {
		const f = fill(`A<${name}>LEAK<b>LEAK</b></${name}>B`);
		expect(f.target.textContent).not.toContain("LEAK");
		expect(f.target.textContent).toContain("A");
		expect(f.dropped).toContain(`<${name}>`);
	});

	it("S01 <embed> is dropped", () => {
		const f = fill("A<embed src=x>B");
		expect(f.html).toBe("AB");
		expect(f.dropped).toEqual(["<embed>"]);
	});

	it("S01 an SVG foreignObject is dropped with its content, whatever the case of its name", () => {
		const f = fill("<svg><foreignObject><p>LEAK</p></foreignObject></svg>");
		expect(f.html).toBe("<svg></svg>");
		expect(f.dropped).toContain("<foreignObject>");
	});

	it("S01 comments are removed and text is kept as written", () => {
		expect(fill("a<!--c-->b<!-- <script>x</script> -->c").html).toBe("abc");
		expect(fill("1 &lt; 2 &amp; &lt;b&gt;x&lt;/b&gt;").target.textContent).toBe("1 < 2 & <b>x</b>");
		expect(fill("<!--c-->").target.childNodes.length).toBe(0);
	});

	it("S01 only the first template wrapper is read: content after an early </template> is ignored", () => {
		expect(fill("ok</template><b>no</b><script>no</script>").html).toBe("ok");
	});

	it("S01 htmlClean takes only HTML and SVG elements of the lists; an element of another namespace is unwrapped even if its name is listed", () => {
		const doc = makeDoc();
		const root = doc.createElement("div");
		const math = doc.createElementNS(MATHML, "b");
		math.append("m");
		const svgDiv = doc.createElementNS(SVG, "div");
		svgDiv.append("s");
		const html = doc.createElement("span");
		html.append("h");
		root.append(math, svgDiv, html);
		const dropped: string[] = [];
		htmlClean(root, (w) => dropped.push(w));
		expect(root.innerHTML).toBe("ms<span>h</span>");
		expect(dropped).toEqual(["<b>", "<div>"]);
	});

	it("S01 htmlClean removes nodes that are neither text nor elements", () => {
		const doc = makeDoc();
		const root = doc.createElement("div");
		root.append("a", doc.createComment("c"), doc.createProcessingInstruction("pi", "x"), "b");
		htmlClean(root);
		expect(root.childNodes.length).toBe(2);
		expect(root.textContent).toBe("ab");
	});
});

describe("S01 attributes", () => {
	it("S01 class and style stay on every listed HTML element; id, on*, src, href, title and data-* go", () => {
		const f = fill('<div class="a b" id="i" onclick="x" title="t" data-x="1" src="s" href="h" style="color:red">t</div><span class="c" onmouseover="y">u</span>');
		const [div, span] = Array.from(f.target.children);
		expect(div?.getAttributeNames().sort()).toEqual(["class", "style"]);
		expect(div?.className).toBe("a b");
		expect(span?.getAttributeNames()).toEqual(["class"]);
		expect(f.dropped).toEqual(["div[id]", "div[onclick]", "div[title]", "div[data-x]", "div[src]", "div[href]", "span[onmouseover]"]);
	});

	it("S01 the extra attributes of h4, div and option work only on those elements", () => {
		const f = fill('<h4 data-tab="t" data-fig="f">h</h4><div data-fig="g" data-tab="u" value="v">d</div><span data-tab="x" data-fig="y" value="z" selected>s</span><option value="o" selected data-tab="q" label="l">o</option>');
		const [h4, div, span, option] = Array.from(f.target.children);
		expect(h4?.getAttributeNames()).toEqual(["data-tab"]);
		expect(div?.getAttributeNames()).toEqual(["data-fig"]);
		expect(span?.getAttributeNames()).toEqual([]);
		expect(option?.getAttributeNames().sort()).toEqual(["selected", "value"]);
	});

	it.each(["url(x)", "URL(x)", "url   (x)", "url\t(x)", "image-set(x)", "IMAGE-SET (x)", "expression(x)", "Expression  (x)", "a\\b", "\\75rl(x)"])("S01 an attribute value %j is removed", (value) => {
		const f = fill(`<div class="${value}">t</div>`);
		expect(f.target.firstElementChild?.hasAttribute("class"), f.html).toBe(false);
		expect(f.dropped).toContain("div[class]");
	});

	it.each(["plain", "a-b_c", "url", "url-box", "expressive", "image set", "urls (x"])("S01 an attribute value %j is kept", (value) => {
		const f = fill(`<div class="${value}">t</div>`);
		expect(f.target.firstElementChild?.getAttribute("class")).toBe(value);
	});

	it("S01 only allowed CSS properties stay in a style attribute, the rest are removed one by one", () => {
		const f = fill('<p style="color:red;position:fixed;background:url(x);font-size:12px;min-width:3px;opacity:.5;white-space:nowrap">x</p>');
		const p = f.target.querySelector("p") as HTMLElement;
		expect(p.style.color).toBe("red");
		expect(p.style.fontSize).toBe("12px");
		expect(p.style.minWidth).toBe("3px");
		expect(p.style.opacity).toBe(".5");
		expect(p.style.whiteSpace).toBe("nowrap");
		expect(p.style.position).toBe("");
		expect(p.style.getPropertyValue("background-image")).toBe("");
		expect(Array.from(p.style).every((n) => !n.startsWith("background"))).toBe(true);
		expect(f.dropped).toContain("style: position");
		expect(f.dropped).toContain("style: background-image");
		expect(f.dropped.filter((d) => d === "p[style]")).toEqual([]);
	});

	it.each(["white-space-collapse:collapse", "text-wrap-mode:nowrap", "text-wrap:nowrap"])("S01 the CSS property %s is allowed and position next to it is not", (decl) => {
		const f = fill(`<p style="${decl};position:fixed">x</p>`);
		const p = f.target.querySelector("p") as HTMLElement;
		const name = decl.split(":")[0] as string;
		expect(Array.from(p.style)).toContain(name);
		expect(Array.from(p.style)).not.toContain("position");
		expect(f.dropped).toContain("style: position");
		expect(f.dropped).not.toContain(`style: ${name}`);
	});

	it("S01 a style attribute with nothing allowed left is removed altogether", () => {
		const f = fill('<p style="background:url(https://example.com/x)">x</p><p style="position:absolute;top:0">y</p>');
		expect(f.target.querySelectorAll("p[style]").length).toBe(0);
		expect(f.dropped.filter((d) => d === "p[style]").length).toBe(2);
		expect(f.dropped).toContain("style: top");
	});

	it("S01 a style attribute that has only allowed properties is kept as it is", () => {
		const f = fill('<span style="color:red;font-size:10px">x</span>');
		expect(f.target.querySelector("span")?.getAttribute("style")).toContain("color");
		expect(f.dropped).toEqual([]);
	});
});

describe("S01 SVG inside markup", () => {
	it("S01 only svg, use and path survive inside an <svg>; other elements are unwrapped", () => {
		const f = fill("<svg><circle/><g><path d='M0 0'/></g><text>t</text><use href='#a'/></svg>");
		expect(f.html).toBe('<svg><path d="M0 0"></path>t<use href="#a"></use></svg>');
		expect(f.target.querySelector("path")?.namespaceURI).toBe(SVG);
		expect(f.dropped).toEqual(["<circle>", "<g>", "<text>"]);
	});

	it("S01 path keeps its drawing attributes and loses everything else", () => {
		const f = fill("<svg><path d='M0 0' fill='red' stroke='blue' stroke-width='2' stroke-dasharray='1 2' opacity='.5' vector-effect='non-scaling-stroke' class='c' id='i' style='color:red' onclick='x' href='#a'/></svg>");
		const names = f.target.querySelector("path")?.getAttributeNames().sort();
		expect(names).toEqual(["class", "d", "fill", "opacity", "stroke", "stroke-dasharray", "stroke-width", "vector-effect"]);
		expect(f.dropped).toEqual(["path[id]", "path[style]", "path[onclick]", "path[href]"]);
	});

	it("S01 only svg elements take the SVG attribute table: d on a div and fill on svg are removed", () => {
		const f = fill("<div d='M0' fill='red' stroke='x'>t</div><svg fill='red' width='9' class='k'><path d='M0 0'/></svg>");
		expect(f.target.querySelector("div")?.getAttributeNames()).toEqual([]);
		expect(f.target.querySelector("svg")?.getAttributeNames()).toEqual(["class"]);
	});

	it.each(["url(#g)", "URL (#g)", "url\t(#g)", "a\\b"])("S01 a paint %j that could load something is removed from a path", (value) => {
		for (const attr of ["fill", "stroke", "stroke-dasharray", "opacity", "d"]) {
			const f = fill(`<svg><path ${attr}="${value}"/></svg>`);
			expect(f.target.querySelector("path")?.hasAttribute(attr), `${attr} ${value}`).toBe(false);
		}
	});

	it.each(["#a", "#icon-1", "#A_b-c", "#a1", "#abc"])("S01 <use href=%j> points at an icon of the same document and is kept", (href) => {
		expect(fill(`<svg><use href="${href}"/></svg>`).target.querySelector("use")?.getAttribute("href")).toBe(href);
	});

	it.each(["", "#", "#1a", "#-a", "#a b", "#a.b", "#a?x", "#a#b", "x#a", " #a", "#a ", "https://example.com/i.svg#a", "data:image/svg+xml;base64,AAAA", "//example.com/i.svg#a", "javascript:x", "i.svg#a", "#a\n"])("S01 <use href=%j> is removed", (href) => {
		const f = fill(`<svg><use href="${href}"/></svg>`);
		expect(f.target.querySelector("use")?.hasAttribute("href"), JSON.stringify(href)).toBe(false);
		expect(f.dropped).toContain("use[href]");
	});

	it("S01 other attributes of use, such as xlink:href, are removed", () => {
		const f = fill("<svg><use xlink:href='#a' src='x' id='u'/></svg>");
		expect(f.target.querySelector("use")?.getAttributeNames()).toEqual([]);
	});

	// ⚠ The allow list gives <use> the class attribute, but keepAttr() runs the same-document test on
	// every attribute of <use>, so a class is dropped unless its value looks like "#id".
	it.fails("S01 class on <use> is kept like on every other SVG element", () => {
		const f = fill("<svg><use class='icon' href='#a'/></svg>");
		expect(f.target.querySelector("use")?.getAttribute("class")).toBe("icon");
	});

	it("S01 into an SVG target the string is parsed as SVG: path and use keep their SVG namespace", () => {
		const f = fill("<path d='M0 0' onclick='x'/><use href='#a'/><text>t</text>", "svg");
		expect(f.html).toBe('<path d="M0 0"></path><use href="#a"></use>t');
		expect(Array.from(f.target.children).map((c) => c.namespaceURI)).toEqual([SVG, SVG]);
		expect(f.dropped).toEqual(["path[onclick]", "<text>"]);
	});

	it("S01 content cannot leave the SVG wrapper by closing it early", () => {
		const f = fill("<path d='M0 0'/></svg><b>LEAK</b><script>LEAK</script>", "svg");
		expect(f.html).toBe('<path d="M0 0"></path>');
	});

	it("S01 the same markup given to an HTML target is not wrapped in an <svg>", () => {
		const f = fill("<path d='M0 0'/>");
		expect(f.html).toBe("");
		expect(f.dropped).toEqual(["<path>"]);
	});
});

describe("S01 setHTML and appendHTML", () => {
	it("S01 setHTML replaces what the target held; appendHTML adds after it", () => {
		const doc = makeDoc();
		const t = doc.createElement("div");
		t.append("old", doc.createElement("i"));
		setHTML(t, "<b>new</b>");
		expect(t.innerHTML).toBe("<b>new</b>");
		appendHTML(t, "<u>more</u>x");
		expect(t.innerHTML).toBe("<b>new</b><u>more</u>x");
		appendHTML(t, "<script>LEAK</script>");
		expect(t.innerHTML).toBe("<b>new</b><u>more</u>x");
	});

	it("S01 the nodes inserted are the ones that were checked, owned by the target's document", () => {
		const doc = makeDoc();
		const t = doc.createElement("div");
		setHTML(t, "<b>x</b>");
		expect(t.firstChild?.ownerDocument).toBe(doc);
		appendHTML(t, "<u>y</u>");
		expect(t.lastChild?.ownerDocument).toBe(doc);
	});

	it("S01 removals are reported only to a caller that asks, and the default does not throw", () => {
		const doc = makeDoc();
		const t = doc.createElement("div");
		expect(() => setHTML(t, "<script>x</script><b onclick='y'>z</b>")).not.toThrow();
		expect(() => appendHTML(t, "<script>x</script><b onclick='y'>z</b>")).not.toThrow();
		expect(t.innerHTML).toBe("<b>z</b><b>z</b>");
	});

	it("S01 a target whose document has no window gets nothing: setHTML empties it, appendHTML leaves it", () => {
		const doc = makeDoc({ view: null });
		const t = doc.createElement("div");
		t.textContent = "old";
		appendHTML(t, "<b>x</b>");
		expect(t.innerHTML).toBe("old");
		setHTML(t, "<b>x</b>");
		expect(t.innerHTML).toBe("");
	});

	it("S01 when the parser gives no template there is nothing to insert", () => {
		const empty = makeDoc({ after: () => new DOMParser().parseFromString("<!DOCTYPE html>", "text/html") });
		const t = empty.createElement("div");
		setHTML(t, "<b>x</b>");
		expect(t.innerHTML).toBe("");
		const meta = makeDoc({ after: () => new DOMParser().parseFromString("<!DOCTYPE html><head><meta></head>", "text/html") });
		const m = meta.createElement("div");
		m.append("old");
		setHTML(m, "<b>x</b>");
		expect(m.innerHTML).toBe("");
	});

	it("S01 into an SVG target a parse without the wrapper element inserts nothing", () => {
		const doc = makeDoc({
			after: (parsed) => {
				(parsed.head.firstElementChild as HTMLTemplateElement).content.replaceChildren();
				return parsed;
			},
		});
		const g = doc.createElementNS(SVG, "g");
		g.append(doc.createElementNS(SVG, "path"));
		setHTML(g, "<path d='M0 0'/>");
		expect(g.childNodes.length).toBe(0);
	});

	it("S01 the string is parsed as a fragment with the document's own parser, not through innerHTML on the target", () => {
		const t = fill("<option value='a'>A</option><option value='b' selected>B</option>").target;
		expect(tags(t)).toEqual(["option", "option"]);
		expect(t.querySelectorAll("option[selected]").length).toBe(1);
	});
});

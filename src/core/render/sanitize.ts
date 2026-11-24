/* The one way markup strings reach the DOM. Anything with tags (labels with <b>, icons, the video
 * placeholder) goes through setHTML()/appendHTML(), never innerHTML:
 *   1. The string is parsed in a separate document made by DOMParser. That document has no browsing
 *      context: parsing runs no script, loads no image and fires no event.
 *   2. The tree is walked against the allow lists below. Unknown elements are unwrapped (children
 *      kept); elements that carry code or styles are dropped with their content; unknown attributes
 *      and comments are dropped.
 *   3. The cleaned nodes themselves are moved into the target. They are never serialized and parsed
 *      again, so what was checked is exactly what is inserted.
 * The allow lists follow what is actually written. A tag, attribute or CSS property that is not
 * listed is removed and reported through `onDrop`. */

const HTML_NS = "http://www.w3.org/1999/xhtml";
const SVG_NS = "http://www.w3.org/2000/svg";
const HTML_TAGS = new Set(["b", "br", "code", "details", "div", "h4", "kbd", "label", "li", "mark", "option", "p", "span", "sub", "summary", "sup", "table", "tbody", "td", "th", "thead", "tr", "u", "ul"]);
const SVG_TAGS = new Set(["svg", "use", "path"]);
/** Removed together with their content (compared case-insensitively): their content is code,
 *  styles or a fragment outside the tree, which unwrapped would only leak through as text. */
const DROP = new Set(["script", "style", "template", "noscript", "iframe", "frame", "frameset", "object", "embed", "noembed", "noframes", "textarea", "title", "xmp", "foreignobject"]);
/** "*" applies to every allowed element of that namespace. Everything else goes, so on*, id, src and
 *  xlink:href never survive. */
const HTML_ATTRS: ReadonlyMap<string, readonly string[]> = new Map([
	["*", ["class", "style"]],
	["h4", ["data-tab"]],
	["div", ["data-fig"]],
	["option", ["value", "selected"]],
]);
const SVG_ATTRS: ReadonlyMap<string, readonly string[]> = new Map([
	["*", ["class"]],
	["use", ["href"]],
	["path", ["d", "fill", "stroke", "stroke-width", "stroke-dasharray", "opacity", "vector-effect"]],
]);
/* CSS properties kept in style attributes; none of them takes a URL, so values need no check.
   The names are what el.style lists, i.e. longhands: white-space expands to white-space-collapse
   and text-wrap-mode in current browsers (text-wrap in slightly older ones). */
const CSS_KEEP = new Set(["color", "font-size", "min-width", "opacity", "white-space", "white-space-collapse", "text-wrap-mode", "text-wrap"]);
/** Other attribute values: fill/stroke may hold url(...); a backslash blocks escapes like u\72l(. */
const BAD_VALUE = /\\|url\s*\(|image-set\s*\(|expression\s*\(/i;
/** <use> may only point at an icon in the same document; external or data: URLs load other SVG. */
const USE_HREF = /^#[a-z][\w-]*$/i;

/** Called once per removed thing, e.g. "<script>" or "div[onclick]". */
export type DropReporter = (what: string) => void;

/* The leading doctype makes the separate document parse in standards mode like the page (otherwise
   e.g. <p>...<table> would not close the <p>). The string sits inside a <template>, the first child
   of <head>, so it is parsed as a fragment and top-level <tr>, <td> and <option> survive. A
   </template> inside the content ends the wrapper early and the rest is ignored, i.e. truncated. */
function parse(win: Window & typeof globalThis, html: string): HTMLTemplateElement | null {
	const head = new win.DOMParser().parseFromString(`<!DOCTYPE html><template>${html}`, "text/html").head;
	const t = head.firstChild;
	return t instanceof win.HTMLTemplateElement ? t : null;
}

/** Returns false when the whole style attribute must go (nothing allowed is left). */
function keepStyle(n: ElementCSSInlineStyle, drop: DropReporter): boolean {
	const bad = Array.from(n.style).filter((p) => !CSS_KEEP.has(p));
	for (const p of bad) {
		drop(`style: ${p}`);
		n.style.removeProperty(p);
	}
	return n.style.length > 0;
}

function keepAttr(n: Element, a: Attr, allow: readonly string[], drop: DropReporter): boolean {
	if (!allow.includes(a.name)) return false;
	if (a.name === "style") return "style" in n ? keepStyle(n as Element & ElementCSSInlineStyle, drop) : false;
	if (n.localName === "use") return USE_HREF.test(a.value);
	return !BAD_VALUE.test(a.value);
}

function cleanAttrs(n: Element, svg: boolean, drop: DropReporter): void {
	const table = svg ? SVG_ATTRS : HTML_ATTRS;
	const allow = (table.get("*") ?? []).concat(table.get(n.localName) ?? []);
	for (const a of Array.from(n.attributes)) {
		if (keepAttr(n, a, allow, drop)) continue;
		drop(`${n.localName}[${a.name}]`);
		n.removeAttributeNode(a);
	}
}

/** Cleans the children of `parent` in place. */
export function htmlClean(parent: Node, drop: DropReporter = ignore): void {
	for (const n of Array.from(parent.childNodes)) {
		if (n.nodeType === 3) continue;
		if (!(n.nodeType === 1 && "localName" in n)) {
			parent.removeChild(n);
			continue;
		}
		const e = n as Element;
		const svg = e.namespaceURI === SVG_NS;
		const known = svg ? SVG_TAGS.has(e.localName) : e.namespaceURI === HTML_NS && HTML_TAGS.has(e.localName);
		if (!known) {
			drop(`<${e.localName}>`);
			if (DROP.has(e.localName.toLowerCase())) e.remove();
			else {
				htmlClean(e, drop);
				e.replaceWith(...Array.from(e.childNodes));
			}
			continue;
		}
		cleanAttrs(e, svg, drop);
		htmlClean(e, drop);
	}
}

/* For an SVG target the string is wrapped in <svg> before parsing: <path> and friends are SVG
   elements only inside <svg>; parsed bare they become unknown HTML elements (innerHTML would have
   parsed in the target's namespace). */
function htmlNodes(target: Element, html: string, drop: DropReporter): Node[] {
	const win = target.ownerDocument.defaultView;
	if (!win) return [];
	const inSvg = target.namespaceURI === SVG_NS;
	const t = parse(win, inSvg ? `<svg>${html}</svg>` : html);
	if (!t) return [];
	const root = inSvg ? t.content.firstChild : t.content;
	if (!root) return [];
	htmlClean(root, drop);
	return Array.from(root.childNodes);
}

/** Replaces all children of `target` with the cleaned nodes of `html`. */
export function setHTML(target: Element, html: string, drop: DropReporter = ignore): void {
	target.replaceChildren(...htmlNodes(target, html, drop));
}

/** Appends the cleaned nodes of `html` to `target`. */
export function appendHTML(target: Element, html: string, drop: DropReporter = ignore): void {
	target.append(...htmlNodes(target, html, drop));
}

function ignore(): void {
	/* removals are not reported unless the caller asks */
}

/* Foreign html from the clipboard, made safe to lay out (K23, S03). The html is parsed by a
 * DOMParser, whose document has no browsing context: nothing in it runs and nothing it names is
 * loaded. What goes on from there is a copy, not the parsed nodes: elements are created by this code,
 * one at a time, from a list of tags it knows, and only a short list of attributes is copied onto
 * them. So no event handler, address, form control, frame, script or custom element can get across,
 * whatever the source wrote. The copy is walked with a stack, not recursion, so nesting cannot
 * overflow the call stack. */
import { PASTE_TABLE_MAX_DEPTH, PASTE_TABLE_MAX_ELEMENTS } from "../model/paste-table";

const XHTML = "http://www.w3.org/1999/xhtml";

/* Dropped together with everything inside them. */
const DROP = new Set(
	("script noscript template iframe frame frameset object embed applet portal meta link base title head svg math form input button " +
		"textarea select option optgroup datalist video audio source track picture canvas dialog map area param slot xmp plaintext noembed noframes style").split(" "),
);

/* Copied under their own name. Anything else, a custom element or an unknown name, is copied as a span: a
   name that happens to be registered as a custom element on the page must not start it. */
const KNOWN = new Set(
	("table thead tbody tfoot tr td th caption colgroup col p div span br b strong i em u s strike del ins sub sup font center a abbr small big mark " +
		"code pre tt kbd samp var cite q blockquote ul ol li dl dt dd h1 h2 h3 h4 h5 h6 hr address section article header footer main nav aside wbr " +
		"label figure figcaption bdi bdo time data img").split(" "),
);

/* Copied onto any element: what the layout and the look of a cell depend on. No `id`, `href`, `title`,
   `background`, `srcset`, `target`, `on*` or `data-*`. `src` is handled with the picture. */
const ATTRS = new Set(
	("class align valign bgcolor width height colspan rowspan span border cellspacing cellpadding nowrap bordercolor rules frame color face size dir hspace vspace").split(" "),
);

/* Functions that take an address (or, `expression`, code); one of these in a style would fetch something
   or run when the copy is drawn. The name is changed so the browser reads a function it does not know,
   which makes that one declaration invalid and leaves the rest. */
const FETCHING = /(url|src|image-set|cross-fade|element|paint|image|expression)(\s*\()/gi;

/** Style text with everything that can fetch or run made harmless. Escapes are removed first: `\75rl(`
 *  is `url(` to a browser. */
export function cleanCss(css: string): string {
	return css.replace(/\\/g, "").replace(/@import[^;{}]*;?/gi, "").replace(FETCHING, "$1-x$2");
}

/** A picture whose address is the picture itself. */
const isEmbedded = (src: string): boolean => /^\s*data:image\//i.test(src);

export interface SanitizeLimits {
	elements?: number;
	depth?: number;
}

export interface Sanitized {
	/** The copy of the page's body. */
	fragment: DocumentFragment;
	/** The page's style sheets, cleaned. */
	styles: string[];
	/** Pictures inside table cells that were left out: an address, no address, or not a picture. */
	skipped: number;
}

interface Job {
	src: Node;
	dst: Node;
	depth: number;
}

function copyElement(doc: Document, e: Element, tag: string): HTMLElement {
	const out = doc.createElement(KNOWN.has(tag) ? tag : "span");
	for (const a of Array.from(e.attributes)) {
		const name = a.name.toLowerCase();
		if (name === "style") out.setAttribute("style", cleanCss(a.value));
		else if (ATTRS.has(name)) out.setAttribute(name, a.value);
	}
	return out;
}

/** Parses `html` and copies its body into `win`'s document as safe nodes. Null when it has more
 *  elements than `limits.elements` (default 200,000). Nesting past `limits.depth` (default 256) is cut. */
export function sanitizeHtml(win: Window & typeof globalThis, html: string, limits: SanitizeLimits = {}): Sanitized | null {
	const parsed = new win.DOMParser().parseFromString(html, "text/html");
	if (parsed.getElementsByTagName("*").length > (limits.elements ?? PASTE_TABLE_MAX_ELEMENTS)) return null;
	const maxDepth = limits.depth ?? PASTE_TABLE_MAX_DEPTH;
	const doc = win.document;
	const fragment = doc.createDocumentFragment();
	const styles = Array.from(parsed.querySelectorAll("style")).map((s) => cleanCss(s.textContent ?? ""));
	let skipped = 0;
	const stack: Job[] = Array.from(parsed.body.childNodes, (src) => ({ src, dst: fragment, depth: 1 })).reverse();
	for (let job = stack.pop(); job; job = stack.pop()) {
		const { src, dst, depth } = job;
		if (depth > maxDepth) continue;
		if (src.nodeType === 3) {
			dst.appendChild(doc.createTextNode(src.nodeValue ?? ""));
			continue;
		}
		if (src.nodeType !== 1) continue;
		const e = src as Element;
		const tag = e.localName.toLowerCase();
		if (e.namespaceURI !== XHTML || DROP.has(tag)) continue;
		if (tag === "img") {
			const address = e.getAttribute("src") ?? "";
			if (!isEmbedded(address)) {
				if (e.closest("td, th")) skipped++;
				continue;
			}
			const img = copyElement(doc, e, tag);
			img.setAttribute("src", address);
			dst.appendChild(img);
			continue;
		}
		const out = copyElement(doc, e, tag);
		dst.appendChild(out);
		const kids = Array.from(e.childNodes, (child) => ({ src: child, dst: out, depth: depth + 1 }));
		for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i] as Job);
	}
	return { fragment, styles, skipped };
}

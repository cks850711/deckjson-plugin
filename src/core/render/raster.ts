/* A slide as a picture without any library (snapshots, K40). The slide the core drew is copied,
 * written out as XHTML and put inside an SVG `<foreignObject>`; the browser draws that SVG like any
 * other picture, so text, shapes, tables and fonts come out exactly as the slide on screen (same
 * layout engine), and an SVG can be drawn at any size without getting blurry. The SVG is then
 * painted on a canvas and encoded as PNG or JPEG.
 *
 * What an SVG picture can load is limited to data: URLs: no stylesheet, font or picture from
 * outside. The slide has none of those (pictures are embedded, its rules are in SLIDE_CSS, the
 * equation fonts come inlined), so nothing is lost and nothing is fetched. A canvas is not part of
 * the markup, so charts (which ECharts draws on a canvas) are swapped for a picture of the canvas.
 * Everything here belongs to the document the slide is in: it uses the slide's own window. */
import { snapPixels, type SnapFormat } from "../model/snapshot";
import { SLIDE_CSS, SLIDE_FONT_CSS } from "./styles";

const SVG_NS = "http://www.w3.org/2000/svg";
const XHTML_NS = "http://www.w3.org/1999/xhtml";
/** How long to wait for the browser to load the SVG picture. */
const LOAD_WAIT_MS = 60000;
/** JPEG quality, the reference implementation's. */
const JPEG_QUALITY = 0.92;

export interface SlideCss {
	/** The slide's rules (default SLIDE_CSS). */
	rules?: string;
	/** The equation fonts, added only when the slide has an equation (default SLIDE_FONT_CSS). */
	fonts?: string;
}

/** Everything XML 1.0 allows in text; the rest (control characters, lone surrogates) would make the
 *  browser refuse the whole picture. */
const NOT_XML = /[^\t\n\r -퟿-�\u{10000}-\u{10ffff}]/gu;

const cdata = (css: string): string => `<![CDATA[${css.replace(/\]\]>/g, "]]]]><![CDATA[>")}]]>`;

/** In the copy `to`, every canvas of `from` becomes an <img> of what the canvas shows now. A canvas
 *  that cannot be read (tainted) is left out. */
function swapCanvases(from: HTMLElement, to: HTMLElement): void {
	const sources = Array.from(from.querySelectorAll("canvas"));
	const copies = Array.from(to.querySelectorAll("canvas"));
	sources.forEach((cv, i) => {
		const copy = copies[i];
		if (!copy) return;
		let url = "";
		try {
			url = cv.toDataURL("image/png");
		} catch {
			url = "";
		}
		if (!url || url === "data:,") {
			copy.remove();
			return;
		}
		const img = to.ownerDocument.createElement("img");
		img.setAttribute("src", url);
		const style = copy.getAttribute("style");
		if (style) img.setAttribute("style", style);
		if (copy.className) img.className = copy.className;
		copy.replaceWith(img);
	});
}

/** The SVG text for the drawn slide `root` (the `.deckjson-slide` node renderPage made), `size` the
 *  stage in px, drawn `scale` times as big. `root` itself is not touched. */
export function slideSvg(root: HTMLElement, size: { w: number; h: number }, scale: number, css: SlideCss = {}): string {
	const win = root.ownerDocument.defaultView;
	if (!win) throw new Error("slideSvg: the slide must belong to a document with a window");
	const copy = root.cloneNode(true) as HTMLElement;
	swapCanvases(root, copy);
	const rules = css.rules ?? SLIDE_CSS;
	const fonts = css.fonts ?? SLIDE_FONT_CSS;
	const sheet = fonts && copy.querySelector(".katex") ? `${rules}\n${fonts}` : rules;
	const px = snapPixels(size, scale);
	const w = String(size.w);
	const h = String(size.h);
	const body = new win.XMLSerializer().serializeToString(copy);
	const svg =
		`<svg xmlns="${SVG_NS}" width="${String(px.w)}" height="${String(px.h)}" viewBox="0 0 ${w} ${h}">` +
		`<foreignObject x="0" y="0" width="${w}" height="${h}"><div xmlns="${XHTML_NS}"><style>${cdata(sheet)}</style>${body}</div></foreignObject></svg>`;
	return NOT_XML.test(svg) ? svg.replace(NOT_XML, "") : svg;
}

function loadImage(win: Window & typeof globalThis, url: string): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const img = new win.Image();
		const timer = win.setTimeout(() => {
			reject(new Error("the slide took too long to draw as a picture"));
		}, LOAD_WAIT_MS);
		img.onload = () => {
			win.clearTimeout(timer);
			resolve(img);
		};
		img.onerror = () => {
			win.clearTimeout(timer);
			reject(new Error("the browser could not draw the slide as a picture"));
		};
		img.src = url;
	});
}

/** Draws the SVG `svg` (from slideSvg) on a canvas of `px` pixels and encodes it. A JPEG has no
 *  see-through, so it is laid on `bg` (6 hex digits, the page colour) first. */
export async function rasterizeSvg(win: Window & typeof globalThis, svg: string, px: { w: number; h: number }, format: SnapFormat, bg: string): Promise<Blob> {
	const img = await loadImage(win, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
	const cv = win.document.createElement("canvas");
	cv.width = px.w;
	cv.height = px.h;
	const ctx = cv.getContext("2d");
	if (!ctx) throw new Error("the browser has no canvas to draw on");
	if (format === "jpeg") {
		ctx.fillStyle = `#${bg}`;
		ctx.fillRect(0, 0, px.w, px.h);
	}
	ctx.drawImage(img, 0, 0, px.w, px.h);
	return new Promise<Blob>((resolve, reject) => {
		cv.toBlob(
			(b) => {
				if (b) resolve(b);
				else reject(new Error("the picture could not be encoded"));
			},
			format === "jpeg" ? "image/jpeg" : "image/png",
			JPEG_QUALITY,
		);
	});
}

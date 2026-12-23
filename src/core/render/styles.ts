/* The slide's stylesheet. Every selector starts with the slide root's class, so the rules never
 * reach anything outside a rendered slide.
 *
 * The values reproduce what the reference implementation's canvas inherits and sets, because the
 * comparison test wants the same pixels. Two groups need care:
 *   - The root re-declares what the reference page body passes down: 14px/1.5, a light text color
 *     (visible wherever an element does not set its own color, e.g. a chart error message) and
 *     border-box sizing for every node. The other inherited text properties are reset to their
 *     initial values so the page the slide sits in cannot change the layout.
 *   - Rules shared by page and master elements are written :is(.el,.mel) X. Written as .el X, master
 *     elements lose their layout: images fall back to natural size, SVG is clipped, text boxes lose
 *     their flex layout (vertical alignment stops working).
 * Editing aids (selection, outlines, grid, reserved zones, badges) are not part of a rendered slide
 * and have no rules here. */
import { KATEX_FONT_FACES, KATEX_RULES } from "./katex-assets";

export const SLIDE_CLASS = "deckjson-slide";
const S = `.${SLIDE_CLASS}`;
const M = `${S} :is(.el,.mel)`;

const ROOT = `${S}{position:relative;isolation:isolate;overflow:visible;margin:0;padding:0;border:0;background:#fff;
background-size:100% 100%;background-repeat:no-repeat;
font-family:var(--font-latin),var(--font-ea),sans-serif;font-size:14px;line-height:1.5;color:#e6e8ec;
font-weight:400;font-style:normal;font-variant:normal;font-stretch:normal;letter-spacing:normal;word-spacing:normal;
text-align:start;text-indent:0;text-transform:none;text-shadow:none;white-space:normal;word-break:normal;
overflow-wrap:normal;direction:ltr;writing-mode:horizontal-tb;visibility:visible;-webkit-text-stroke:0}
${S},${S} *{box-sizing:border-box}`;

const ELEMENTS = `${S} .el{position:absolute}
${M}{transform-origin:50% 50%}
${S} .mel{position:absolute;pointer-events:none;z-index:0}
${S} .pgnum{position:absolute;pointer-events:none;display:grid;align-content:center;line-height:1.2;font-family:var(--font-latin),var(--font-ea),sans-serif;z-index:5}
${M} .vcover{width:100%;height:100%;object-fit:cover;display:block}
${M} .vph{width:100%;height:100%;display:grid;place-content:center;background:#20242c;color:#8d94a0;font-size:12px;gap:4px;text-align:center}`;

/* Equation paragraphs: alignment follows the paragraph, not KaTeX's centered display mode with its
   1em margins. --math-em scales KaTeX against the paragraph size so it matches Cambria Math at the
   same size in PowerPoint. No-wrap rules come after .math so a no-wrap equation stays unwrapped. */
const TEXT = `${M} .txt{width:100%;height:100%;display:flex;flex-direction:column;overflow:visible;line-height:1.2;word-break:break-word}
${M} .txt>div{white-space:pre-wrap}
${M} .txt>div.math{white-space:normal}
${M} .txt>div.math .katex-display{margin:0;text-align:inherit}
${M} .txt>div.math .katex-display>.katex{text-align:inherit;font-size:var(--math-em,1.21em)}
${M} .txt.nw{white-space:pre}
${M} .txt>div.nw{white-space:pre}
${S} .isB{font-weight:700}
${S} .isI{font-style:italic}
${S} .isSup{vertical-align:super}
${S} .isSub{vertical-align:sub}
${M} .txt.txtAbs{position:absolute}
${M} .txt.txtAbs.fill{inset:0}
${M} svg.flip{transform-origin:50% 50%}
${S} .el.measuring{visibility:hidden;pointer-events:none}
${S} .el.measuring.fitW .txt{width:auto}
${S} .el.measuring.fitH .txt{height:auto}`;

/* Image crop: the outer box is a window (overflow hidden), the inner img is scaled and offset so
   only the crop area shows, which is exactly OOXML srcRect (the cropped area stretches to fill the
   frame). The element box itself must not clip: shape shadows and arrowheads overflow it. */
const MEDIA = `${M} table{border-collapse:collapse;table-layout:fixed;background:transparent;font-family:"Roboto","Noto Sans TC",sans-serif}
${M} td{padding:0 3px;line-height:1.2;overflow:hidden;white-space:pre-wrap;word-break:break-word}
${M} svg{display:block;overflow:visible}
${M} img{width:100%;height:100%;display:block;-webkit-user-drag:none}
${M} .imgc{position:absolute;inset:0;overflow:hidden}
${M} .imgc.round{border-radius:50%}
${M} .imgc img{position:absolute;width:auto;height:auto;max-width:none;max-height:none}`;

/** All slide rules, KaTeX's last (its rules come after the slide's in the reference page too). */
export const SLIDE_CSS = [ROOT, ELEMENTS, TEXT, MEDIA, KATEX_RULES].join("\n");

/** Font faces for equations. Kept apart from SLIDE_CSS because @font-face only takes effect in a
 *  document-level stylesheet (Chromium ignores it inside a shadow root). */
export const SLIDE_FONT_CSS = KATEX_FONT_FACES;

interface Sheets {
	readonly rules: CSSStyleSheet;
	readonly fonts: CSSStyleSheet;
}

/** One pair of constructed sheets per window; a constructed sheet can only be adopted by documents
 *  and shadow roots of the window that made it. */
const SHEETS = new WeakMap<Window, Sheets>();

function sheetsFor(win: Window & typeof globalThis): Sheets | null {
	const known = SHEETS.get(win);
	if (known) return known;
	if (typeof win.CSSStyleSheet !== "function") return null;
	const rules = new win.CSSStyleSheet();
	const fonts = new win.CSSStyleSheet();
	if (typeof rules.replaceSync !== "function") return null;
	rules.replaceSync(SLIDE_CSS);
	fonts.replaceSync(SLIDE_FONT_CSS);
	const made = { rules, fonts };
	SHEETS.set(win, made);
	return made;
}

function adopt(target: DocumentOrShadowRoot, sheet: CSSStyleSheet): void {
	if (!Array.isArray(target.adoptedStyleSheets) || target.adoptedStyleSheets.includes(sheet)) return;
	target.adoptedStyleSheets = [...target.adoptedStyleSheets, sheet];
}

/** Takes this copy of the module's sheets out of `win`'s document again. An adopted sheet stays until
 *  someone removes it, so the host calls this when it unloads. */
export function releaseSlideStyles(win: Window): void {
	const sheets = SHEETS.get(win);
	const doc = win.document;
	if (!sheets || !Array.isArray(doc.adoptedStyleSheets)) return;
	doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((s) => s !== sheets.rules && s !== sheets.fonts);
}

/* Styles go to the tree the host lives in: the document, or the shadow root an embed may wrap the
   host in (then the rules stay inside it). No <style> element is created and nothing is added
   when the sheets are already adopted. Environments without constructable stylesheets (some test
   DOMs) get no styles; the slide content is still built. */
export function adoptSlideStyles(host: HTMLElement, win: Window & typeof globalThis): void {
	const sheets = sheetsFor(win);
	if (!sheets) return;
	const doc = host.ownerDocument;
	const root = host.getRootNode();
	/* Told by the node, not by `instanceof win.ShadowRoot`: a shadow root made in another window (a
	   note moved to a pop-out, T10) is not of this window's class. */
	adopt(root !== doc && root.nodeType === 11 ? (root as ShadowRoot) : doc, sheets.rules);
	adopt(doc, sheets.fonts);
}

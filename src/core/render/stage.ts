/* The slide itself: background, font variables, master elements, page elements and the footer
 * previews (page number, date), in that stacking order. */
import { dateBox, dateText, pageNumBox, pt2px, type FooterBox } from "../model/constants";
import { elTypeOk } from "../model/normalize-elements";
import type { DeckElement, Page, PageElement, PageNumberSettings } from "../model/types";
import { el, type RenderContext } from "./context";
import { renderEl } from "./element";
import { isDataImage } from "./media";

/* The three font slots become CSS variables on the slide root; text, page numbers and tables read
   them, so changing a font in the deck settings changes the preview at once. */
export function applyFontVars(ctx: RenderContext, root: HTMLElement): void {
	const f = ctx.deck.fonts;
	root.style.setProperty("--font-latin", `"${f.latin}"`);
	root.style.setProperty("--font-ea", `"${f.ea}"`);
	root.style.setProperty("--font-table", `"${f.tableLatin}"`);
}

/** A url() argument as a quoted CSS string. Background images are data: URLs, which never contain
 *  these characters; escaping only keeps a broken value from ending the string early. */
export function cssUrl(v: string): string {
	return `url("${v.replace(/[\\"]/g, "\\$&").replace(/[\n\r\f]/g, " ")}")`;
}

/** The elements drawn under every page that uses the master. */
export function masterElementsOf(ctx: RenderContext, page: Page): PageElement[] {
	const m = ctx.deck.master;
	return m && m.on && !page.noMaster ? m.elements : [];
}

function drawable(e: PageElement): e is DeckElement {
	return !e.hidden && elTypeOk(e.type);
}

/* Footer previews are not elements (not selectable, not layered); they only show where the export
   will put the page number and date. ⚠ In inherit font mode this is how the file looks on its own:
   pasted into another deck, position and size come from that deck's footer placeholders. */
function footer(ctx: RenderContext, root: HTMLElement, b: FooterBox, text: string): void {
	const d = el(ctx, "div", "pgnum");
	d.style.cssText = `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;font-size:${pt2px(b.sizePt)}px;color:#${b.color};text-align:${b.align};`;
	d.textContent = text;
	root.appendChild(d);
}

function renderPageNum(ctx: RenderContext, root: HTMLElement, index: number): void {
	const shown = (cfg: PageNumberSettings | undefined): boolean => !!cfg && !(cfg.skipFirst && index === 0);
	if (shown(ctx.deck.pageNum)) footer(ctx, root, pageNumBox(ctx.deck), String(index + 1));
	if (shown(ctx.deck.date)) footer(ctx, root, dateBox(ctx.deck), dateText(ctx.deck, ctx.now, ctx.lang));
}

/** Fills the slide root with page `index`. */
export function buildSlide(ctx: RenderContext, root: HTMLElement, index: number): void {
	const page = ctx.deck.pages[index];
	if (!page) return;
	root.style.width = `${ctx.deck.stage.w}px`;
	root.style.height = `${ctx.deck.stage.h}px`;
	// Longhands only: the shorthand would reset background-size and -repeat from the stylesheet
	root.style.backgroundColor = `#${page.bg || "FFFFFF"}`;
	// The page background stretches over the whole slide, like the export's <p:bg> blipFill stretch
	root.style.backgroundImage = isDataImage(page.bgImage) ? cssUrl(page.bgImage) : "";
	applyFontVars(ctx, root);
	// Master elements lie underneath and are not selectable: they do not belong to this page
	for (const e of masterElementsOf(ctx, page)) if (drawable(e)) root.appendChild(renderEl(ctx, e, "mel"));
	for (const e of page.elements) if (drawable(e)) root.appendChild(renderEl(ctx, e, "el"));
	renderPageNum(ctx, root, index);
}

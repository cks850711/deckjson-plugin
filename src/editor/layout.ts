/* The editor's frame inside its root element: toolbar on top, page list on the left, the slide in
 * the middle, the property panel on the right. Later items fill the regions; this file only builds
 * them and hands back the nodes the instance needs.
 *
 *   [data-role=slide]          the slide: top-left corner is deck coordinate 0,0, scaled by the view zoom
 *     .dje-slide-host          renderPage() target (core draws the slide here and replaces its children)
 *     .dje-overlay             editing aids drawn above the slide: selection box, handles, marquee */
import { h } from "./dom";
import type { Translate } from "./i18n";

export const ROOT_CLASS = "deckjson-root";
export const EDITOR_CLASS = "deckjson-editor";

export interface Layout {
	toolbar: HTMLElement;
	pages: HTMLElement;
	scroll: HTMLElement;
	/** Sized to the zoomed slide, so the scroll area knows how far to scroll. */
	outer: HTMLElement;
	slide: HTMLElement;
	host: HTMLElement;
	overlay: HTMLElement;
	props: HTMLElement;
}

export function buildLayout(root: HTMLElement, t: Translate): Layout {
	const doc = root.ownerDocument;
	const host = h(doc, "div", { cls: "dje-slide-host" });
	const overlay = h(doc, "div", { cls: "dje-overlay" });
	const slide = h(doc, "div", { cls: "dje-slide", role: "slide", attrs: { "aria-label": t("投影片") } }, [host, overlay]);
	const outer = h(doc, "div", { cls: "dje-stage-outer" }, [slide]);
	const scroll = h(doc, "div", { cls: "dje-stage-scroll" }, [outer]);
	const toolbar = h(doc, "div", { cls: "dje-toolbar", role: "toolbar", attrs: { "aria-label": t("工具列") } });
	const pages = h(doc, "div", { cls: "dje-pages", role: "page-panel", attrs: { "aria-label": t("頁面清單") } });
	const props = h(doc, "div", { cls: "dje-props", role: "props", attrs: { "aria-label": t("屬性面板") } });
	const main = h(doc, "div", { cls: "dje-main" }, [pages, scroll, props]);
	root.classList.add(ROOT_CLASS, EDITOR_CLASS);
	root.replaceChildren(toolbar, main);
	return { toolbar, pages, scroll, outer, slide, host, overlay, props };
}

/** Sizes the slide for the deck's stage and the view zoom (1 = one slide pixel per CSS pixel). */
export function applyStage(layout: Layout, w: number, h: number, zoom: number): void {
	layout.slide.style.width = `${w}px`;
	layout.slide.style.height = `${h}px`;
	layout.slide.style.transform = zoom === 1 ? "" : `scale(${zoom})`;
	layout.outer.style.width = `${w * zoom}px`;
	layout.outer.style.height = `${h * zoom}px`;
}

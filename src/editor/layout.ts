/* The editor's frame inside its root element: toolbar on top, page list on the left, the slide in
 * the middle, the property panel on the right. Later items fill the regions; this file only builds
 * them and hands back the nodes the instance needs.
 *
 *   [data-role=slide]          the slide: top-left corner is deck coordinate 0,0, scaled by the view zoom
 *     .dje-slide-host          renderPage() target (core draws the slide here and replaces its children)
 *     .dje-overlay             editing aids drawn above the slide: selection box, handles, marquee
 *     [data-role=master-frame] the orange frame shown while the master is edited (K26) */
import { h } from "./dom";
import type { Translate } from "./i18n";

export const ROOT_CLASS = "deckjson-root";
export const EDITOR_CLASS = "deckjson-editor";

export interface Layout {
	toolbar: HTMLElement;
	/** Everything under the toolbar. */
	main: HTMLElement;
	pages: HTMLElement;
	scroll: HTMLElement;
	/** The scroll area and the floating bar over it. */
	stagecol: HTMLElement;
	/** The floating bar at the bottom of the canvas (K30); view.ts and grid.ts fill it. */
	viewbar: HTMLElement;
	/** The box at the left of that bar that holds its notes (break-hint.ts, link-bar.ts, overflow-hint.ts) in
	 *  full: opened, a panel over the canvas; closed, only their few words are in the bar (notes-bar.ts). */
	notes: HTMLElement;
	/** Sized to the zoomed slide, so the scroll area knows how far to scroll. */
	outer: HTMLElement;
	slide: HTMLElement;
	host: HTMLElement;
	overlay: HTMLElement;
	props: HTMLElement;
	/** Orange frame around the slide while the master is edited; hidden otherwise (K26). */
	masterFrame: HTMLElement;
	/** Under the page list, outside it: holds the master button (K26) and the one of the slide sorter (K94). */
	masterSlot: HTMLElement;
	/** The bar over the bottom of the canvas while the master is edited, with its "done" button (K26). */
	masterBar: HTMLElement;
}

function buildMasterBar(doc: Document, t: Translate): HTMLElement {
	const text = h(doc, "span", { cls: "dje-master-text" }, [h(doc, "b", { text: t("正在編輯母版") }), h(doc, "small", { text: t("這裡放的元素會出現在每一頁　·　本頁原本的內容只是暫時隱藏，離開後就回來") })]);
	const done = h(doc, "button", { cls: "dje-master-done", role: "master-bar-done", text: t("完成，回到頁面"), attrs: { type: "button", title: t("離開母版編輯") } });
	return h(doc, "div", { cls: "dje-master-bar", role: "master-bar", attrs: { hidden: "" } }, [text, done]);
}

export function buildLayout(root: HTMLElement, t: Translate): Layout {
	const doc = root.ownerDocument;
	const host = h(doc, "div", { cls: "dje-slide-host" });
	const overlay = h(doc, "div", { cls: "dje-overlay" });
	const masterFrame = h(doc, "div", { cls: "dje-master-frame", role: "master-frame", attrs: { hidden: "" } });
	const slide = h(doc, "div", { cls: "dje-slide", role: "slide", attrs: { "aria-label": t("投影片") } }, [host, overlay, masterFrame]);
	const outer = h(doc, "div", { cls: "dje-stage-outer" }, [slide]);
	const scroll = h(doc, "div", { cls: "dje-stage-scroll", role: "stage-scroll" }, [outer]);
	const notes = h(doc, "div", { cls: "dje-notes", role: "notes" });
	const viewbar = h(doc, "div", { cls: "dje-viewbar", role: "view-bar" }, [notes]);
	const masterBar = buildMasterBar(doc, t);
	const stagecol = h(doc, "div", { cls: "dje-stagecol" }, [scroll, viewbar, masterBar]);
	const toolbar = h(doc, "div", { cls: "dje-toolbar", role: "toolbar", attrs: { "aria-label": t("工具列") } });
	const pages = h(doc, "div", { cls: "dje-pages", role: "page-panel", attrs: { "aria-label": t("頁面清單"), tabindex: "0" } });
	const props = h(doc, "div", { cls: "dje-props", role: "props", attrs: { "aria-label": t("屬性面板") } });
	const masterSlot = h(doc, "div", { cls: "dje-master-slot" });
	const pageCol = h(doc, "div", { cls: "dje-pagecol" }, [pages, masterSlot]);
	const main = h(doc, "div", { cls: "dje-main" }, [pageCol, stagecol, props]);
	root.classList.add(ROOT_CLASS, EDITOR_CLASS);
	root.replaceChildren(toolbar, main);
	return { toolbar, main, pages, scroll, stagecol, viewbar, notes, outer, slide, host, overlay, props, masterFrame, masterSlot, masterBar };
}

/** Sizes the slide for the deck's stage and the view zoom (1 = one slide pixel per CSS pixel). With
 *  `margin` the slide sits that far from the left and top of the scroll content, which is as large as
 *  the slide plus that margin on every side (K30: this is how a slide is centred); without it the
 *  slide is flush with the content's 24 pixel margin. */
export function applyStage(layout: Layout, w: number, h: number, zoom: number, margin?: { x: number; y: number }): void {
	const mx = margin?.x ?? 0;
	const my = margin?.y ?? 0;
	layout.slide.style.width = `${w}px`;
	layout.slide.style.height = `${h}px`;
	layout.slide.style.transform = zoom === 1 ? "" : `scale(${zoom})`;
	layout.slide.style.marginLeft = margin ? `${mx}px` : "";
	layout.slide.style.marginTop = margin ? `${my}px` : "";
	layout.outer.classList.toggle("dje-stage-free", !!margin);
	layout.outer.style.width = `${w * zoom + 2 * mx}px`;
	layout.outer.style.height = `${h * zoom + 2 * my}px`;
}

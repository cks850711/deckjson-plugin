// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { adoptSlideStyles } from "../../src/core/render/styles";
import { releaseStyles } from "../../src/shell/release-styles";

// An adopted stylesheet stays in its document until someone takes it out, and every load of the plugin
// makes new ones: without this each disable and enable leaves one more pair behind.

type Win = Window & typeof globalThis;

/** A workspace as far as releaseStyles() looks: the main window's container and the leaves' views. */
function workspace(...docs: Document[]) {
	const at = (doc: Document) => doc.createElement("div");
	return {
		containerEl: at(document),
		iterateAllLeaves: (run: (leaf: { view: { containerEl: HTMLElement } }) => void) => {
			for (const doc of docs) run({ view: { containerEl: at(doc) } });
		},
	};
}

function draw(win: Win): void {
	const host = win.document.createElement("div");
	win.document.body.appendChild(host);
	adoptSlideStyles(host, win);
}

describe("what the plugin takes out of the documents when it unloads", () => {
	it("S0- the slide's rules and fonts leave the main window, other sheets stay", () => {
		const other = new CSSStyleSheet();
		document.adoptedStyleSheets = [other];
		draw(window);
		expect(document.adoptedStyleSheets.length).toBe(3);
		releaseStyles(workspace());
		expect(document.adoptedStyleSheets).toEqual([other]);
	});

	it("S0- a pop-out window that shows a deck is cleared too", async () => {
		const { Window } = await import("happy-dom");
		const popout = new Window() as unknown as Win;
		draw(popout);
		expect(popout.document.adoptedStyleSheets.length).toBe(2);
		releaseStyles(workspace(popout.document));
		expect(popout.document.adoptedStyleSheets.length).toBe(0);
	});

	it("S0- a window the plugin never drew in is left as it is", () => {
		const other = new CSSStyleSheet();
		document.adoptedStyleSheets = [other];
		releaseStyles(workspace());
		expect(document.adoptedStyleSheets).toEqual([other]);
	});
});

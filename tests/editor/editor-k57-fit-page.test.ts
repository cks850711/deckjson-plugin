// @vitest-environment happy-dom
/* The "Fit page" button: back to the view a tab opens a deck with, the whole slide and never over 100%. */
import { describe, expect, it } from "vitest";
import { chosenView, openView } from "../../src/editor/index";
import { cleanUp, enter, fireResize, open, press, role, sizeArea, slideOf, zoomInput } from "./view-helpers";

cleanUp();

const slider = (root: Element): HTMLInputElement => role<HTMLInputElement>(root, "zoom-slider") as HTMLInputElement;

/** An editor shown as a tab shows it, in a scroll area of 800 by 500: the whole 1280 by 720 slide is 60%. */
async function asTab(area = { w: 800, h: 500 }) {
	const made = await open();
	sizeArea(made.ed, area);
	openView(made.ed, null);
	return made;
}

const placed = (root: Element): string[] => {
	const s = slideOf(root).style;
	return [s.transform, s.marginLeft, s.marginTop];
};

describe("K57 the Fit page button", () => {
	it("K57 it sits left of fit width, named in both languages", async () => {
		for (const [lang, text] of [["zh", "整頁"], ["en", "Fit page"]] as const) {
			const { root } = await open({ lang });
			const b = role(root, "fit-page") as HTMLButtonElement;
			expect(b.textContent).toBe(text);
			expect(b.nextElementSibling).toBe(role(root, "fit-width"));
			expect(b.getAttribute("aria-label")).toBe(b.title);
			expect(b.title.length).toBeGreaterThan(text.length);
		}
	});

	it("K57 it brings back the size and place the deck opened with, in the box and on the slider", async () => {
		/* a large area: both fits enlarge the slide, the opening view stops at 100% */
		const { ed, root } = await asTab({ w: 2000, h: 1000 });
		const opened = { zoom: ed.zoom, box: zoomInput(root).value, thumb: slider(root).value, placed: placed(root) };
		expect(opened.box).toBe("100");
		for (const other of ["typed", "fit-width", "fit-height"]) {
			if (other === "typed") await enter(root, "zoom-input", "250");
			else await press(root, other);
			expect(zoomInput(root).value, other).not.toBe("100");
			await press(root, "fit-page");
			expect({ zoom: ed.zoom, box: zoomInput(root).value, thumb: slider(root).value, placed: placed(root) }, other).toEqual(opened);
		}
	});

	it("K57 it follows the window as the opening view does, never over 100%", async () => {
		const area = { w: 800, h: 500 };
		const { root } = await asTab(area);
		await enter(root, "zoom-input", "250");
		await press(root, "fit-page");
		area.w = 3000;
		area.h = 2000;
		fireResize();
		expect(zoomInput(root).value).toBe("100");
		area.w = 672;
		area.h = 500;
		fireResize();
		expect(zoomInput(root).value).toBe("50");
	});

	it("K57 it records no undo step and leaves nothing to save", async () => {
		let changes = 0;
		const { ed, root } = await asTab();
		ed.history.onChange = () => void changes++;
		const before = JSON.stringify(ed.debugState().deck);
		await press(root, "fit-page");
		expect(ed.history.canUndo()).toBe(false);
		expect(changes).toBe(0);
		expect(JSON.stringify(ed.debugState().deck)).toBe(before);
	});

	it("K57 after it the tab remembers no chosen zoom, so the next editor opens on the whole slide", async () => {
		const { ed, root } = await asTab();
		await enter(root, "zoom-input", "250");
		expect(chosenView(ed)).not.toBeNull();
		await press(root, "fit-page");
		expect(chosenView(ed)).toBeNull();
	});

	it("K57 in an area too small to fit anything it leaves the view alone", async () => {
		const area = { w: 800, h: 500 };
		const { root } = await asTab(area);
		await enter(root, "zoom-input", "250");
		area.w = 150;
		area.h = 100;
		await press(root, "fit-page");
		expect(zoomInput(root).value).toBe("250");
	});
});

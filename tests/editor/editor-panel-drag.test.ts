// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanUp as cleanUpCharts, click, modal, open as openCharts, openChart, role } from "./chart-helpers";
import { cleanUp, ev, open, openPanel, panel } from "./layers-helpers";

/* Inside Obsidian's tab the floating panels are `position: fixed` in the tab's frame, not in the window's
 * (.workspace-leaf has `contain: strict`): with the file list open, their left 0 is 307 px into the window.
 * happy-dom has no layout, so the rectangles are made up: the frame below, and a panel of 100 x 50 that
 * sits where its style says inside that frame. */

const FRAME = { left: 307, top: 40, w: 1000, h: 700 };
const rect = (left: number, top: number, width: number, height: number) => ({ left, top, right: left + width, bottom: top + height, width, height, x: left, y: top }) as DOMRect;

let frame = FRAME;
function fakeLayout(): void {
	vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
		if (this.dataset.role === "drag-frame") return rect(frame.left, frame.top, frame.w, frame.h);
		if (this.classList.contains("dje-chart") || this.classList.contains("dje-layers")) {
			const left = this.style.left === "" ? 700 : frame.left + parseFloat(this.style.left);
			const top = this.style.top === "" ? 96 : frame.top + parseFloat(this.style.top);
			return rect(left, top, 100, 50);
		}
		return rect(0, 0, 0, 0);
	});
}

cleanUpCharts();
cleanUp();
afterEach(() => {
	vi.restoreAllMocks();
	frame = FRAME;
});

const where = (p: HTMLElement) => [p.style.left, p.style.top];
function drag(head: HTMLElement, from: [number, number], to: [number, number]): void {
	head.dispatchEvent(ev("pointerdown", from[1], from[0]));
	head.dispatchEvent(ev("pointermove", to[1], to[0]));
	head.dispatchEvent(ev("pointerup", to[1], to[0]));
}

describe("C02 moving the chart window inside a tab that does not start at the window's corner", () => {
	it("C02 it moves by the distance dragged, and stops at the tab's edges", async () => {
		fakeLayout();
		const h = await openCharts();
		await openChart(h, "c1");
		const win = modal(h) as HTMLElement;
		const head = win.querySelector<HTMLElement>(".dje-chart-head") as HTMLElement;
		drag(head, [720, 100], [730, 120]);
		expect(where(win)).toEqual([`${String(700 - FRAME.left + 10)}px`, `${String(96 - FRAME.top + 20)}px`]);
		drag(head, [730, 120], [9000, 9000]);
		expect(where(win)).toEqual([`${String(FRAME.w - 100)}px`, `${String(FRAME.h - 50)}px`]);
		drag(head, [1300, 700], [-9000, -9000]);
		expect(where(win)).toEqual(["0px", "0px"]);
	});

	it("C02 a moved window is brought back into a tab that got smaller, when the chart is opened again", async () => {
		fakeLayout();
		const h = await openCharts();
		await openChart(h, "c1");
		const win = modal(h) as HTMLElement;
		drag(win.querySelector<HTMLElement>(".dje-chart-head") as HTMLElement, [720, 100], [9000, 9000]);
		click(role(h.root, "chart-close"));
		frame = { ...FRAME, w: 400, h: 300 };
		await openChart(h, "c1");
		expect(where(win)).toEqual(["300px", "250px"]);
	});
});

describe("K27 moving the layer panel inside a tab that does not start at the window's corner", () => {
	it("K27 it moves by the distance dragged, stops at the tab's edges, and is brought back when the tab got smaller", async () => {
		fakeLayout();
		const { root } = await open();
		await openPanel(root);
		const p = panel(root) as HTMLElement;
		const head = role(root, "layers-head") as HTMLElement;
		drag(head, [720, 100], [710, 130]);
		expect(where(p)).toEqual([`${String(700 - FRAME.left - 10)}px`, `${String(96 - FRAME.top + 30)}px`]);
		drag(head, [710, 130], [9000, 9000]);
		expect(where(p)).toEqual(["900px", "650px"]);
		click(role(root, "layers-toggle"));
		frame = { ...FRAME, w: 400, h: 300 };
		click(role(root, "layers-toggle"));
		expect(where(p)).toEqual(["300px", "250px"]);
	});
});

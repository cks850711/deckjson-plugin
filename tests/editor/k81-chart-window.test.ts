// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanUp, modal, open, openChart } from "./chart-helpers";

/* K81: in the chart window a label stays on the line of its field, and the window opens below the
 * toolbar. happy-dom has no layout, so the rectangles are made up. */
cleanUp();
afterEach(() => vi.restoreAllMocks());

const FRAME = { left: 300, top: 40, w: 1000, h: 700 };
const rect = (left: number, top: number, width: number, height: number) => ({ left, top, right: left + width, bottom: top + height, width, height, x: left, y: top }) as DOMRect;

describe("K81 the chart window", () => {
	it("K81 every visible label is in one unbreakable piece with its field", async () => {
		const h = await open();
		await openChart(h, "c1");
		const win = modal(h) as HTMLElement;
		const labels = Array.from(win.querySelectorAll(".dje-chart-vis .dje-chart-row label:not(.dje-chart-check)"));
		expect(labels.length).toBeGreaterThan(0);
		for (const l of labels) {
			const piece = l.parentElement as HTMLElement;
			expect(piece.className, l.textContent ?? "").toBe("dje-chart-field");
			expect(piece.querySelectorAll('[data-role="chart-field"]')).toHaveLength(1);
		}
		const css = readFileSync("src/editor/editor.css", "utf8");
		expect(/\.dje-chart-field \{[^}]*white-space: nowrap;/.test(css)).toBe(true);
		expect(/\.dje-chart-field \{[^}]*flex-wrap/.test(css)).toBe(false);
	});

	it("K81 it opens below the toolbar, however tall that is, and ends inside its tab", async () => {
		let bar = 48;
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
			if (this.dataset.role === "drag-frame") return rect(FRAME.left, FRAME.top, FRAME.w, FRAME.h);
			if (this.classList.contains("dje-toolbar")) return rect(FRAME.left, FRAME.top, FRAME.w, bar);
			return rect(0, 0, 0, 0);
		});
		for (const height of [48, 96]) {
			bar = height;
			const h = await open();
			await openChart(h, "c1");
			const win = modal(h) as HTMLElement;
			const top = parseFloat(win.style.top);
			expect(top).toBeGreaterThanOrEqual(height);
			expect(top + parseFloat(win.style.maxHeight)).toBeLessThanOrEqual(FRAME.h);
		}
	});
});

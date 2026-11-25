// @vitest-environment happy-dom
// Reviewer probe: deck color fields written into CSS shorthands can carry url(...).
import { describe, expect, it } from "vitest";
import { renderPage } from "../../src/core/render";
import { byId, mount } from "../core/render-dom";

const URL = "https://tracker.example.invalid/p.png";
const opts = { idPrefix: "x", math: () => () => undefined };
const deck = (elements: Record<string, unknown>[]) => ({ format: "deckjson", version: 1, pages: [{ id: "p1", elements }] });
const urlsIn = (root: Element): string[] =>
	[root, ...Array.from(root.querySelectorAll("*"))].map((n) => n.getAttribute("style") ?? "").filter((s) => /url\(\s*["']?https?:/i.test(s));

describe("review: color fields into CSS", () => {
	it("text box fill", async () => {
		const host = mount();
		await renderPage(deck([{ id: "t1", type: "text", x: 0, y: 0, w: 100, h: 40, text: "a", fill: `FFF url(${URL})` }]), 0, host, opts);
		console.log("text fill style:", byId(host, "t1")?.getAttribute("style"));
		expect(urlsIn(host)).toEqual([]);
	});
	it("table cell fill", async () => {
		const host = mount();
		await renderPage(deck([{ id: "tb", type: "table", x: 0, y: 0, colW: [100], rowH: [30], cells: [[{ text: "a", fill: `FFF url(${URL})` }]] }]), 0, host, opts);
		console.log("cell style:", byId(host, "tb")?.querySelector("td")?.getAttribute("style"));
		expect(urlsIn(host)).toEqual([]);
	});
	it("page bg", async () => {
		const host = mount();
		await renderPage({ format: "deckjson", version: 1, pages: [{ id: "p1", bg: `FFF url(${URL})`, elements: [] }] }, 0, host, opts);
		console.log("root style:", host.querySelector(".deckjson-slide")?.getAttribute("style"));
		expect(urlsIn(host)).toEqual([]);
	});
});

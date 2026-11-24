// @vitest-environment happy-dom
// happy-dom over jsdom: it has constructable stylesheets and adoptedStyleSheets, which renderPage uses.
import { describe, expect, it } from "vitest";
import { renderPage, type MathRender } from "../../src/core/render";
import { byId, deckOf, draw, mount, type Rec } from "./render-dom";

// R02: renderPage(deck, pageIndex, host, { idPrefix }) is the only way ids are namespaced.
// Two decks share the element ids "e1" (gradient-filled shape) and "e2" (double-headed arrow) but
// differ in gradient stops and arrow color; both are drawn into hosts of the same document.

interface DeckLook {
	stops: [string, string];
	arrow: string;
}

const LOOK_A: DeckLook = { stops: ["FF0000", "00FF00"], arrow: "112233" };
const LOOK_B: DeckLook = { stops: ["0000FF", "FFFF00"], arrow: "AABBCC" };

function isolationDeck(look: DeckLook): Rec {
	const stops = [
		{ pos: 0, color: look.stops[0] },
		{ pos: 100, color: look.stops[1] },
	];
	return deckOf([
		{ id: "e1", type: "shape", shape: "rect", x: 10, y: 10, w: 200, h: 100, fill: look.stops[0], grad: { type: "linear", angle: 0, stops } },
		{ id: "e2", type: "shape", shape: "doubleArrow", x: 10, y: 200, w: 300, h: 0, lineColor: look.arrow },
	]);
}

const URL_REF = /url\(#([^)]+)\)/g;
const REF_ATTRS = ["fill", "stroke", "marker-start", "marker-mid", "marker-end", "filter", "clip-path", "mask", "style"];

/** Every url(#id) reference written in an attribute of a node inside `host`. */
function urlRefs(host: Element): { node: Element; attr: string; id: string }[] {
	const out: { node: Element; attr: string; id: string }[] = [];
	for (const node of Array.from(host.querySelectorAll("*"))) {
		for (const attr of REF_ATTRS) {
			const v = node.getAttribute(attr);
			if (!v) continue;
			URL_REF.lastIndex = 0;
			for (let m = URL_REF.exec(v); m; m = URL_REF.exec(v)) out.push({ node, attr, id: m[1] ?? "" });
		}
	}
	return out;
}

/** The node with `id` inside `scope` (attribute match: ids may hold characters a selector would need escaped). */
function inside(scope: Element, id: string): Element | null {
	return Array.from(scope.querySelectorAll("[id]")).find((n) => n.id === id) ?? null;
}

function idsInDocument(): string[] {
	return Array.from(document.querySelectorAll("[id]")).map((n) => n.id);
}

function gradientStops(host: HTMLElement): string[] {
	const path = byId(host, "e1")?.querySelector("path[fill^='url(']");
	const ref = /url\(#([^)]+)\)/.exec(path?.getAttribute("fill") ?? "")?.[1] ?? "";
	const grad = inside(host, ref);
	return Array.from(grad?.querySelectorAll("stop") ?? []).map((s) => s.getAttribute("stop-color") ?? "");
}

function markerFills(host: HTMLElement): string[] {
	const line = byId(host, "e2")?.querySelector("line");
	return ["marker-start", "marker-end"].map((a) => {
		const ref = /url\(#([^)]+)\)/.exec(line?.getAttribute(a) ?? "")?.[1] ?? "";
		return inside(host, ref)?.querySelector("polygon")?.getAttribute("fill") ?? "";
	});
}

describe("R02 definition ids", () => {
	it("R02 gradients and arrows use their own deck's definitions when ids collide", async () => {
		const a = await draw(isolationDeck(LOOK_A), { idPrefix: "a" });
		const b = await draw(isolationDeck(LOOK_B), { idPrefix: "b" });
		for (const [host, prefix] of [
			[a.host, "a"],
			[b.host, "b"],
		] as const) {
			const refs = urlRefs(host);
			// one gradient fill, one start and one end marker
			expect(refs.map((r) => r.attr).sort()).toEqual(["fill", "marker-end", "marker-start"]);
			for (const r of refs) {
				expect(inside(host, r.id), `${r.attr} -> #${r.id}`).not.toBeNull();
				expect(r.id.startsWith(`${prefix}-`)).toBe(true);
			}
		}
		expect(gradientStops(a.host)).toEqual(LOOK_A.stops.map((c) => `#${c}`));
		expect(gradientStops(b.host)).toEqual(LOOK_B.stops.map((c) => `#${c}`));
		expect(markerFills(a.host)).toEqual([`#${LOOK_A.arrow}`, `#${LOOK_A.arrow}`]);
		expect(markerFills(b.host)).toEqual([`#${LOOK_B.arrow}`, `#${LOOK_B.arrow}`]);
		const ids = idsInDocument();
		expect(ids.length).toBeGreaterThanOrEqual(6);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it("R02 the same deck drawn twice with the same prefix still has no duplicate ids", async () => {
		const first = await draw(isolationDeck(LOOK_A), { idPrefix: "same" });
		const second = await draw(isolationDeck(LOOK_A), { idPrefix: "same" });
		const ids = idsInDocument();
		expect(new Set(ids).size).toBe(ids.length);
		for (const host of [first.host, second.host]) for (const r of urlRefs(host)) expect(inside(host, r.id)).not.toBeNull();
	});

	it("R02 a prefix with characters that are not allowed in ids is reduced to safe ones", async () => {
		const { host } = await draw(isolationDeck(LOOK_A), { idPrefix: 'x"> y' });
		const refs = urlRefs(host);
		expect(refs.length).toBe(3);
		for (const r of refs) expect(r.id).toMatch(/^x___y-[A-Za-z0-9_-]+$/);
	});
});

// R03: the equation renderer is injected, so the test can make it fail without a network.

const TEX = "x^2 + y^2";

function mathDeck(...more: Rec[]): Rec {
	return deckOf([
		{ id: "t1", type: "text", x: 0, y: 0, w: 300, h: 40, text: "plain text" },
		{ id: "m1", type: "text", x: 0, y: 100, w: 300, h: 80, paras: [{ math: true, runs: [{ text: TEX }] }] },
		...more,
	]);
}

/** The equation shows its TeX source as a bare text node, and the text box is drawn normally. */
function expectFallback(host: HTMLElement, id: string, tex: string): void {
	const math = byId(host, id)?.querySelector<HTMLElement>(".math");
	expect(math?.textContent).toBe(tex);
	expect(math?.children.length).toBe(0);
}

function expectTextDrawn(host: HTMLElement): void {
	const span = byId(host, "t1")?.querySelector("span");
	expect(span?.textContent).toBe("plain text");
}

describe("R03 equation fallback", () => {
	it("R03 a failed equation shows its TeX source and the other elements still render", async () => {
		const host = mount();
		const result = await renderPage(mathDeck(), 0, host, { idPrefix: "m", math: () => Promise.reject(new Error("library failed to load")) });
		expectFallback(host, "m1", TEX);
		expectTextDrawn(host);
		expect(result.problems).toEqual([{ kind: "math", elementId: "m1", message: "library failed to load" }]);
	});

	it("R03 a loader that throws or returns no function is reported the same way", async () => {
		const loaders = [
			() => {
				throw new Error("sync failure");
			},
			() => "not a renderer" as unknown as MathRender,
		];
		for (const math of loaders) {
			const { host, result } = await draw(mathDeck(), { idPrefix: "m", math });
			expectFallback(host, "m1", TEX);
			expectTextDrawn(host);
			expect(result.problems.map((p) => [p.kind, p.elementId])).toEqual([["math", "m1"]]);
		}
	});

	it("R03 one equation failing does not stop the next one from rendering", async () => {
		const second = { id: "m2", type: "text", x: 0, y: 200, w: 300, h: 80, paras: [{ math: true, runs: [{ text: "a+b" }] }] };
		const render: MathRender = (tex, target) => {
			if (tex === TEX) {
				target.textContent = "half-drawn";
				throw new Error("bad equation");
			}
			target.replaceChildren(target.ownerDocument.createElement("b"));
		};
		const { host, result } = await draw(mathDeck(second), { idPrefix: "m", math: () => render });
		expectFallback(host, "m1", TEX);
		expect(byId(host, "m2")?.querySelector(".math > b")).not.toBeNull();
		expectTextDrawn(host);
		expect(result.problems).toEqual([{ kind: "math", elementId: "m1", message: "bad equation" }]);
	});

	it("R03 the loader is called once per page, and not at all without equations", async () => {
		let calls = 0;
		const math = (): MathRender => {
			calls++;
			return () => undefined;
		};
		const second = { id: "m2", type: "text", x: 0, y: 200, w: 300, h: 80, paras: [{ math: true, runs: [{ text: "a+b" }] }] };
		await draw(mathDeck(second), { idPrefix: "m", math });
		expect(calls).toBe(1);
		await draw(deckOf([{ id: "t1", type: "text", x: 0, y: 0, w: 300, h: 40, text: "no math" }]), { idPrefix: "m", math });
		expect(calls).toBe(1);
	});
});

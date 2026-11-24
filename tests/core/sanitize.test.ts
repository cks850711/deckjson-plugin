import { describe, expect, it, test } from "vitest";
import { VERT_MODES, dashArray, dashKind } from "../../src/core/model/constants";
import { presetPaths, shapePaths } from "../../src/core/model/geom";
import { normalizeDeck } from "../../src/core/model/normalize";
import { isLineEl } from "../../src/core/model/shapes";
import type { Deck } from "../../src/core/model/types";
import { own } from "../../src/core/model/util";

// S01: foreign decks are untrusted; nothing in them may become executable markup.
// Input: a deck whose text runs, chart tooltip strings, element ids and element type fields contain
// `<img src=x onerror=...>`, `<script>`, `"><svg onload=...>` and `javascript:` URLs.
// Setup: render every page into a DOM host (DOM implementation in the test) with a spy that records
// any attempt to run code (a global flag the payloads would set).
// Assert: the spy is never triggered; the host contains no `script` element and no element with an
// `on*` attribute or a `javascript:` URL; the payloads appear as literal text where text is shown;
// ids and types containing markup are either escaped or rejected, never inserted as HTML.
test.todo("S01 HTML in text, tooltips, ids and type fields from a foreign deck does not run code");

// S02: lookups keyed by deck-provided strings must not walk the prototype chain.
// Only normalize() and the model lookups the renderer calls are covered here (Node environment).
// Running renderPage() on the same deck needs a DOM and is covered by the DOM-based batch
// (R02, R03, S01).

const NAMES = ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"];

function elementsOf(deck: Deck): Record<string, unknown>[] {
	return (deck.pages[0] as unknown as { elements: Record<string, unknown>[] }).elements;
}

function deckOf(...extra: Record<string, unknown>[]): Record<string, unknown> {
	const text = { id: "keep", type: "text", x: 0, y: 0, w: 200, h: 40, text: "still here" };
	return { format: "deckjson", version: 1, pages: [{ id: "p1", elements: [text, ...extra] }] };
}

/** Own property names of Object.prototype, and whether a probe key leaked onto plain objects. */
function protoState(): string {
	return JSON.stringify([Object.getOwnPropertyNames(Object.prototype).sort(), Object.getPrototypeOf(Object.prototype), ({} as Record<string, unknown>).polluted]);
}

describe("deck strings never walk the prototype chain", () => {
	it.each(NAMES)("S02 a shape of kind %s falls back to a rectangle", (name) => {
		const shape = { id: "s1", type: "shape", shape: name, x: 0, y: 0, w: 120, h: 80 };
		const { deck } = normalizeDeck(deckOf(shape));
		const el = elementsOf(deck).find((e) => e.id === "s1");
		expect(el?.shape).toBe("rect");
	});

	it.each(NAMES)("S02 a line style of %s on a line is dropped, as for any unknown style", (name) => {
		const line = { id: "l1", type: "shape", shape: "line", x: 0, y: 0, w: 120, h: 0, dash: name };
		const { deck } = normalizeDeck(deckOf(line));
		const el = elementsOf(deck).find((e) => e.id === "l1");
		expect(el?.shape).toBe("line");
		expect(el && "dash" in el).toBe(false);
	});

	it.each(NAMES)("S02 vertical text of %s is dropped from text boxes and shapes with text", (name) => {
		const box = { id: "v1", type: "text", x: 0, y: 0, w: 120, h: 80, text: "abc", vert: name };
		const shape = { id: "v2", type: "shape", shape: "rect", x: 0, y: 0, w: 120, h: 80, paras: [{ runs: [{ text: "abc" }] }], vert: name };
		const { deck } = normalizeDeck(deckOf(box, shape));
		for (const id of ["v1", "v2"]) {
			const el = elementsOf(deck).find((e) => e.id === id);
			expect(el && "vert" in el).toBe(false);
		}
	});

	it("S02 a valid vertical mode and dash style are kept", () => {
		const box = { id: "v1", type: "text", x: 0, y: 0, w: 120, h: 80, text: "abc", vert: "eaVert" };
		const line = { id: "l1", type: "shape", shape: "line", x: 0, y: 0, w: 120, h: 0, dash: "dash" };
		const { deck } = normalizeDeck(deckOf(box, line));
		expect(elementsOf(deck).find((e) => e.id === "v1")?.vert).toBe("eaVert");
		expect(elementsOf(deck).find((e) => e.id === "l1")?.dash).toBe("dash");
	});

	it("S02 all the fields at once: the page keeps every element and opening throws nothing", () => {
		const els: Record<string, unknown>[] = [];
		NAMES.forEach((n, i) => {
			els.push({ id: `s${i}`, type: "shape", shape: n, x: 0, y: 0, w: 100, h: 60, dash: n, paras: [{ runs: [{ text: n }] }], vert: n });
			els.push({ id: `l${i}`, type: "shape", shape: "arrow", x: 0, y: 0, w: 100, h: 0, dash: n });
			els.push({ id: `t${i}`, type: "text", x: 0, y: 0, w: 100, h: 60, text: n, vert: n });
		});
		const { deck } = normalizeDeck(deckOf(...els));
		const out = elementsOf(deck);
		expect(out.map((e) => e.id)).toEqual(["keep", ...els.map((e) => e.id)]);
		expect(out.find((e) => e.id === "keep")?.text).toBe("still here");
	});

	it("S02 Object.prototype is unchanged after opening such a deck", () => {
		const before = protoState();
		const els = NAMES.map((n, i) => ({ id: `s${i}`, type: "shape", shape: n, dash: n, vert: n, x: 0, y: 0, w: 50, h: 50, paras: [{ runs: [{ text: n }] }] }));
		const raw = JSON.stringify(deckOf(...els));
		normalizeDeck(JSON.parse(raw));
		expect(protoState()).toBe(before);
	});

	it("S02 a map named __proto__ is stored as a plain entry and does not change the prototype", () => {
		const geo = { type: "FeatureCollection", features: [] };
		const raw = `{"format":"deckjson","version":1,"maps":{"__proto__":${JSON.stringify(geo)}},"pages":[{"id":"p1","elements":[]}]}`;
		const before = protoState();
		const { deck } = normalizeDeck(JSON.parse(raw));
		const maps = (deck as unknown as { maps: Record<string, unknown> }).maps;
		expect(Object.keys(maps)).toEqual(["__proto__"]);
		expect(Object.getPrototypeOf(maps)).toBe(Object.prototype);
		expect(protoState()).toBe(before);
	});

	it.each(NAMES)("S02 the lookups used for drawing give the documented default for %s", (name) => {
		// Called directly: drawing and the editor may hold values that were not normalized.
		expect(isLineEl({ type: "shape", shape: name })).toBe(false);
		expect(dashKind({ dash: name }).key).toBe("solid");
		expect(dashArray({ dash: name }, 2)).toBe("");
		expect(own(VERT_MODES, name)).toBeUndefined();
		const rect = presetPaths("rect", 100, 60);
		expect(shapePaths({ shape: name, w: 100, h: 60 })).toEqual(rect);
		expect(presetPaths(name, 100, 60)).toEqual([]);
	});
});

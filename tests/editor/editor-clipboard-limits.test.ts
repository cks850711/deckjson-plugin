// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"enableJavaScriptEvaluation":true,"suppressInsecureJavaScriptEnvironmentWarning":true}}
// JavaScript evaluation is on so that the S04 spy can fire: inline handlers, inserted scripts and
// javascript: links run in this DOM, which is what makes "nothing ran" a meaningful result.
import { describe, expect, it } from "vitest";
import { cleanUp, copyOut, els, last, open, pasteIn, role, tick, wrap } from "./clipboard-helpers";
import type { Harness, Rec } from "./clipboard-helpers";
import { PAYLOADS, hits, json, quietPaste, untouched } from "./clipboard-safe-helpers";
import { press } from "./layout-helpers";

// S04, second half: names that walk the prototype chain, content that is too big, and text that is
// not valid element JSON. Same way in as the first half: a paste event on the editor's root.

cleanUp();

const NAMES = ["constructor", "__proto__", "prototype", "toString", "hasOwnProperty", "valueOf"];

function protoState(): string {
	return JSON.stringify([Object.getOwnPropertyNames(Object.prototype).sort(), Object.getPrototypeOf(Object.prototype), ({} as Rec).polluted, ({} as Rec).type]);
}

/* Written as text on purpose: in an object literal "__proto__" would set the prototype, in JSON.parse
   it is an own key, which is how it arrives from a clipboard. */
function protoText(name: string): string {
	const trap = (tag: string): string => `{"${name}":{"polluted":"${tag}","type":"shape","prototype":{"polluted":"${tag}"}},"constructor":{"prototype":{"polluted":"${tag}"}},"__proto__":{"polluted":"${tag}","type":"shape"},"prototype":{"polluted":"${tag}"}}`;
	const mix = (tag: string): string => trap(tag).slice(1, -1);
	return `{"format":"deckjson-elements","${name}":{"elements":[]},"__proto__":{"pages":[1],"elements":[]},"elements":[{"id":"a","type":"text","x":10,"y":600,"w":200,"h":40,${mix("el")},"paras":[{${mix("para")},"runs":[{"text":"hi",${mix("run")},"link":{"url":"https://example.com",${mix("link")}}}]}]},{"id":"b","type":"shape","shape":"${name}","dash":"${name}","vert":"${name}","x":10,"y":650,"w":50,"h":50,"fill":"${name}","paras":[{"runs":[{"text":"${name}"}]}]},{"id":"c","type":"table","x":10,"y":720,"colW":[50],"rowH":[20],${mix("table")},"cells":[[{"text":"t",${mix("cell")}}]]},{"id":"d","type":"chart","x":300,"y":600,"w":200,"h":100,"option":{${mix("option")},"series":[{"type":"bar","data":[1,2],${mix("series")}}]}}]}`;
}

describe("S04 names that walk the prototype chain", () => {
	it.each(NAMES)("S04 pasting fields named %s changes no prototype and still pastes the elements", async (name) => {
		const h = await open();
		const before = protoState();
		const { e, errors } = await quietPaste(h, protoText(name));
		expect(errors).toEqual([]);
		expect(e?.defaultPrevented).toBe(true);
		expect(protoState()).toBe(before);
		const added = els(h.ed).slice(-4);
		expect(added.map((n) => n.type)).toEqual(["text", "shape", "table", "chart"]);
		for (const n of added) {
			expect(Object.getPrototypeOf(n)).toBe(Object.prototype);
			expect(n.polluted).toBeUndefined();
		}
		const text = added[0] as Rec & { paras: { runs: Rec[] }[] };
		expect(text.paras[0]?.runs[0]?.text).toBe("hi");
		expect(Object.getPrototypeOf(text.paras[0])).toBe(Object.prototype);
		expect(Object.getPrototypeOf(text.paras[0]?.runs[0])).toBe(Object.prototype);
		expect(added[1]?.shape).toBe("rect");
		expect(added[1]).not.toHaveProperty("dash");
		expect(added[1]).not.toHaveProperty("vert");
	});

	it.each(NAMES)("S04 after pasting fields named %s the elements can be selected, moved, copied, undone and redone", async (name) => {
		const h = await open();
		const before = protoState();
		await pasteIn(h.root, protoText(name));
		const errors: string[] = [];
		const onError = (ev: Event): void => void errors.push((ev as ErrorEvent).message);
		window.addEventListener("error", onError);
		try {
			h.ed.setSelection(els(h.ed).slice(-4).map((n) => String(n.id)));
			await tick();
			for (const tabName of ["layout", "content", "paragraph", "effects"]) if (role(h.root, "prop-tab", ["data-tab", tabName])) await press(h.root, "prop-tab", ["data-tab", tabName]);
			h.root.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
			h.ed.handleKey(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
			await tick();
			expect(copyOut(h.root).text).toContain("deckjson-elements");
			h.ed.undo();
			h.ed.redo();
			await tick();
		} finally {
			window.removeEventListener("error", onError);
		}
		expect(errors).toEqual([]);
		expect(protoState()).toBe(before);
	});

	it("S04 a copy of the pasted elements pastes again without a trace of the traps", async () => {
		const h = await open();
		const before = protoState();
		await pasteIn(h.root, protoText("__proto__"));
		h.ed.setSelection(els(h.ed).slice(-4).map((n) => String(n.id)));
		const { text } = copyOut(h.root);
		await pasteIn(h.root, text);
		expect(protoState()).toBe(before);
		expect(els(h.ed)).toHaveLength(7 + 8);
		for (const n of els(h.ed)) expect((n).polluted).toBeUndefined();
	});

	it("S04 an object whose only content sits under __proto__ or constructor is not an element list", async () => {
		const h = await open();
		const before = json(h);
		const tails = [
			`{"__proto__":{"elements":[{"id":"a","type":"shape","x":1,"y":1}]}}`,
			`{"constructor":{"elements":[{"id":"a","type":"shape","x":1,"y":1}]}}`,
			`{"prototype":{"type":"shape","x":1}}`,
			`{"format":"deckjson-elements","__proto__":{"elements":[{"id":"a","type":"shape","x":1,"y":1}]}}`,
		];
		for (const t of tails) {
			const { e, errors } = await quietPaste(h, t);
			expect(errors, t).toEqual([]);
			expect(e?.defaultPrevented, t).toBe(false);
		}
		untouched(h, before, 7);
	});
});

describe("S04 content that is too big", () => {
	it("S04 a clipboard text far over any real element is refused with a message, nothing is pasted and no undo step is left", async () => {
		const h = await open();
		const before = json(h);
		const huge = `{"format":"deckjson-elements","elements":[{"id":"a","type":"text","x":1,"y":1,"w":10,"h":10,"text":"${"x".repeat(70_000_000)}"}]}`;
		const { e, errors } = await quietPaste(h, huge);
		expect(errors).toEqual([]);
		expect(e?.defaultPrevented).toBe(true);
		expect(h.notices).toHaveLength(1);
		untouched(h, before, 7);
	}, 30_000);

	it("S04 elements nested a hundred thousand levels deep are refused with a message and the editor goes on working", async () => {
		const h = await open();
		const before = json(h);
		const n = 100_000;
		const deep = `{"format":"deckjson-elements","elements":[{"id":"a","type":"text","x":1,"y":1,"w":10,"h":10,"text":"a","extra":${"[".repeat(n)}${"]".repeat(n)}}]}`;
		const { e, errors } = await quietPaste(h, deep);
		expect(errors).toEqual([]);
		expect(e?.defaultPrevented).toBe(true);
		expect(h.notices).toHaveLength(1);
		untouched(h, before, 7);
		await pasteIn(h.root, wrap([{ id: "ok", type: "shape", shape: "rect", x: 1, y: 1, w: 10, h: 10 }]));
		expect(els(h.ed)).toHaveLength(8);
	});

	it("S04 objects nested a hundred thousand levels deep are refused too", async () => {
		const h = await open();
		const before = json(h);
		const n = 100_000;
		const deep = `{"id":"a","type":"shape","x":1,"y":1,"w":10,"h":10,"extra":${'{"k":'.repeat(n)}1${"}".repeat(n)}}`;
		const { errors } = await quietPaste(h, deep);
		expect(errors).toEqual([]);
		untouched(h, before, 7);
	});

	it("S04 nesting that real elements have is pasted: a table, a run with a link, a chart option twenty levels deep", async () => {
		const h = await open();
		let nest: unknown = { v: 1 };
		for (let i = 0; i < 20; i++) nest = { k: nest };
		const list = [
			{ id: "a", type: "table", x: 10, y: 600, colW: [60], rowH: [24], cells: [[{ runs: [{ text: "a", link: { url: "https://example.com" } }] }]] },
			{ id: "b", type: "chart", x: 300, y: 600, w: 200, h: 100, option: { xAxis: { type: "category", data: ["a"] }, yAxis: { type: "value" }, series: [{ type: "bar", data: [1], extra: nest }] } },
		];
		const { errors } = await quietPaste(h, wrap(list));
		expect(errors).toEqual([]);
		expect(els(h.ed).slice(-2).map((n) => n.type)).toEqual(["table", "chart"]);
	});

	it("S04 thousands of elements in one paste are refused with a message", async () => {
		const h = await open();
		const before = json(h);
		const many = Array.from({ length: 5000 }, (_, i) => ({ id: `m${String(i)}`, type: "shape", shape: "rect", x: i % 900, y: 600, w: 10, h: 10 }));
		const { e, errors } = await quietPaste(h, wrap(many));
		expect(errors).toEqual([]);
		expect(e?.defaultPrevented).toBe(true);
		expect(h.notices).toHaveLength(1);
		untouched(h, before, 7);
	}, 30_000);

	it("S04 a couple of hundred elements in one paste is fine", async () => {
		const h = await open();
		const some = Array.from({ length: 200 }, (_, i) => ({ id: `m${String(i)}`, type: "shape", shape: "rect", x: i * 4, y: 600, w: 10, h: 10 }));
		const { errors } = await quietPaste(h, wrap(some));
		expect(errors).toEqual([]);
		expect(els(h.ed)).toHaveLength(207);
	}, 30_000);

	it("S04 a picture a few megabytes in size is still pasted", async () => {
		const h = await open();
		const dataUrl = `data:image/png;base64,${"A".repeat(4_000_000)}`;
		await pasteIn(h.root, wrap([{ id: "big", type: "image", x: 10, y: 600, w: 100, h: 100, natW: 100, natH: 100, dataUrl }]));
		expect(last(h.ed).type).toBe("image");
	}, 30_000);
});

describe("S04 text that is not valid element JSON", () => {
	const BAD = [
		`{"format":"deckjson-elements","elements":[{"type":"text","x":0`,
		`{"a":}`,
		`[1,2`,
		`{'type':'text','x':1}`,
		`{"type":"text","x":1,}`,
		`\u0000{"type":"text","x":1}`,
		`{"format":"deckjson-elements","elements":[null,5,"x",[],{}]}`,
		`[null,1,"x",[],{}]`,
		`{"format":"deckjson-elements","elements":"<img src=x onerror=1>"}`,
		`{<img src=x onerror=1>}`,
		`[${PAYLOADS.script}]`,
	];

	it.each(BAD)("S04 the text %j is not pasted, changes nothing and leaves no undo step", async (text) => {
		const h = await open();
		const before = json(h);
		const { e, errors } = await quietPaste(h, text);
		expect(errors).toEqual([]);
		expect(e?.defaultPrevented).toBe(false);
		untouched(h, before, 7);
		expect(hits).toEqual([]);
	});

	it("S04 in a list of elements what is not an element is dropped and the elements next to it are pasted", async () => {
		const h = await open();
		const { errors } = await quietPaste(h, `{"format":"deckjson-elements","elements":[null,5,"x",[],{"id":"g","type":"shape","shape":"rect","x":1,"y":1,"w":10,"h":10},{"type":"weird","x":1}]}`);
		expect(errors).toEqual([]);
		expect(els(h.ed)).toHaveLength(8);
		expect(last(h.ed).type).toBe("shape");
	});

	it("S04 a valid-looking element the deck cannot hold leaves the deck, the selection and the history as they were", async () => {
		const h = await open();
		await pick1(h);
		const before = json(h);
		const sel = [...h.ed.selIds];
		const { errors } = await quietPaste(h, wrap([{ id: "t9", type: "table", x: 1, y: 1, colW: 5, rowH: [1], cells: "no" }]));
		expect(errors).toEqual([]);
		expect(json(h)).toBe(before);
		expect(h.ed.selIds).toEqual(sel);
		expect(h.notices).toHaveLength(1);
		expect(h.ed.history.canUndo()).toBe(false);
	});
});

async function pick1(h: Harness): Promise<void> {
	h.ed.setSelection(["s1"]);
	await tick();
}

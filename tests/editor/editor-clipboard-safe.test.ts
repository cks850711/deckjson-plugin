// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"enableJavaScriptEvaluation":true,"suppressInsecureJavaScriptEnvironmentWarning":true}}
// JavaScript evaluation is on so that the S04 spy can fire: inline handlers, inserted scripts and
// javascript: links run in this DOM, which is what makes "nothing ran" a meaningful result.
import { describe, expect, it } from "vitest";
import { cleanUp, els, last, open, pasteIn, role, wrap } from "./clipboard-helpers";
import type { Rec } from "./clipboard-helpers";
import { PAYLOADS, WEB, attributeProblems, hits, hostileList, json, provoke, quietPaste, requests, untouched } from "./clipboard-safe-helpers";
import { press } from "./layout-helpers";

// S04: what another person copied is untrusted text. Pasting it must never run code, load
// anything, change a prototype or take the editor down. These tests paste through the real path:
// a paste event on the editor's root whose clipboard holds the text.

cleanUp();

describe("S04 the probe", () => {
	it("S04 the spy fires for the same payloads when they are inserted into the editor as markup", async () => {
		const h = await open();
		const parsed = new DOMParser().parseFromString(`<a href="${PAYLOADS.js}">x</a>${PAYLOADS.img}${PAYLOADS.svg}`, "text/html");
		h.root.append(...Array.from(parsed.body.childNodes));
		await provoke(h.root);
		expect(hits.sort()).toEqual(["img", "js", "svg"]);
	});
});

describe("S04 HTML and event attributes in pasted fields", () => {
	it("S04 text runs, tooltips, alt text, ids, group ids and table cells with markup are pasted and run nothing", async () => {
		const h = await open();
		const { e, errors } = await quietPaste(h, wrap(hostileList()));
		expect(errors).toEqual([]);
		expect(e?.defaultPrevented).toBe(true);
		expect(els(h.ed)).toHaveLength(7 + 4);
		for (const tabName of ["layout", "content", "paragraph", "effects"]) {
			if (role(h.root, "prop-tab", ["data-tab", tabName])) await press(h.root, "prop-tab", ["data-tab", tabName]);
			await provoke(h.root);
		}
		await provoke(h.root);
		expect(hits).toEqual([]);
		expect(requests).toEqual([]);
		expect(h.root.querySelectorAll("script, iframe, object, embed").length).toBe(0);
		expect(h.root.querySelectorAll("img[src], svg[onload]").length).toBe(0);
		expect(attributeProblems(h.root)).toEqual([]);
	});

	it("S04 the payloads appear as literal text where text is shown", async () => {
		const h = await open();
		await pasteIn(h.root, wrap(hostileList()));
		const added = els(h.ed).slice(-4);
		const text = (i: number): string | null => h.root.querySelector<HTMLElement>(`.el[data-id="${String(added[i]?.id)}"]`)?.textContent ?? null;
		expect(text(0)).toBe(PAYLOADS.img + PAYLOADS.script + PAYLOADS.svg + "go");
		expect(text(1)).toBe(PAYLOADS.svg + PAYLOADS.img);
		expect(text(2)).toBe(PAYLOADS.img + PAYLOADS.script);
		expect(text(3)).toContain(PAYLOADS.img);
	});

	it("S04 ids and group ids that carry markup are replaced, never kept", async () => {
		const h = await open();
		await pasteIn(h.root, wrap(hostileList()));
		for (const n of els(h.ed).slice(-4)) {
			expect(String(n.id)).toMatch(/^[A-Za-z0-9_-]+$/);
			if (typeof n.groupId === "string") expect(n.groupId).toMatch(/^[A-Za-z0-9_-]+$/);
		}
		for (const node of Array.from(h.root.querySelectorAll<HTMLElement>("[data-id]"))) expect(node.dataset.id).toMatch(/^[A-Za-z0-9_-]+$/);
	});

	it("S04 an element whose type carries markup or names an inherited property is not pasted and not taken", async () => {
		const h = await open();
		const before = json(h);
		for (const type of [PAYLOADS.img, `text${PAYLOADS.script}`, "constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"]) {
			const e = await pasteIn(h.root, wrap([{ id: "x1", type, x: 1, y: 1, w: 10, h: 10, text: "a" }]));
			expect(e.defaultPrevented, type).toBe(false);
		}
		untouched(h, before, 7);
	});

	it("S04 an image or video carrying a script, page or web address loads nothing and draws no foreign source", async () => {
		const h = await open();
		const bad = [PAYLOADS.js, "data:text/html,<script>1</script>", WEB, ` ${PAYLOADS.js}`];
		const list = bad.flatMap((u, i) => [
			{ id: `i${String(i)}`, type: "image", x: 10 + i * 40, y: 600, w: 30, h: 30, dataUrl: u },
			{ id: `v${String(i)}`, type: "video", x: 10 + i * 40, y: 640, w: 30, h: 30, cover: u },
		]);
		const { errors } = await quietPaste(h, wrap(list));
		expect(errors).toEqual([]);
		await provoke(h.root);
		expect(hits).toEqual([]);
		expect(requests).toEqual([]);
		for (const img of Array.from(h.root.querySelectorAll("img"))) expect(img.getAttribute("src") ?? "").toMatch(/^(data:image\/|$)/);
		expect(h.root.querySelectorAll("iframe, object, embed, video[src], source").length).toBe(0);
	});

	it("S04 a chart with HTML tooltips and script links is drawn without running or requesting anything", async () => {
		const h = await open();
		const { img, script, svg, js } = PAYLOADS;
		const option = {
			title: { text: "T", link: js, target: "self", sublink: `\t${js}` },
			tooltip: { formatter: img, renderMode: "html" },
			toolbox: { feature: { dataView: { lang: [img, script, svg], title: img }, saveAsImage: { name: svg } } },
			xAxis: { type: "category", data: ["a", "b"] },
			yAxis: { type: "value" },
			series: { type: "bar", data: [1, 2], tooltip: { formatter: svg } },
		};
		const { errors } = await quietPaste(h, wrap([{ id: "c1", type: "chart", x: 10, y: 600, w: 300, h: 200, option }]));
		expect(errors).toEqual([]);
		await new Promise((resolve) => setTimeout(resolve, 100));
		await provoke(h.root);
		expect(hits).toEqual([]);
		expect(requests).toEqual([]);
		expect(h.root.querySelectorAll("script, iframe, object, embed, img[src]").length).toBe(0);
	});
});

describe("S04 links", () => {
	const UNSAFE = [
		"javascript:alert(1)",
		"JaVaScRiPt:alert(1)",
		"  javascript:alert(1)",
		"java\tscript:alert(1)",
		"java\nscript:alert(1)",
		"\u0001javascript:alert(1)",
		"data:text/html,<script>alert(1)</script>",
		"data:text/html;base64,PHNjcmlwdD4=",
		"vbscript:msgbox(1)",
	];
	// S06 (2026-12-22, as PowerPoint): a file: address and a path are kept now.
	const SAFE = ["https://example.com/a?b=1", "http://example.com", "mailto:a@example.com", "tel:+886912345678", "file:///etc/passwd", "docs/page.html"];
	const urlsIn = (n: Rec): string[] => {
		const out: string[] = [];
		const link = (l: unknown): void => {
			if (l && typeof l === "object" && typeof (l as Rec).url === "string") out.push((l as Rec).url as string);
		};
		link(n.link);
		for (const p of (n.paras ?? []) as { runs?: Rec[] }[]) for (const r of p.runs ?? []) link(r.link);
		for (const row of (n.cells ?? []) as { runs?: Rec[] }[][]) for (const c of row) for (const r of c.runs ?? []) link(r.link);
		return out;
	};
	const withLinks = (url: string): Rec[] => [
		{ id: "a1", type: "text", x: 10, y: 600, w: 300, h: 40, paras: [{ runs: [{ text: "run", link: { url } }] }] },
		{ id: "a2", type: "shape", shape: "rect", x: 10, y: 650, w: 100, h: 40, link: { url, tooltip: "tip" } },
		{ id: "a3", type: "table", x: 10, y: 700, colW: [100], rowH: [30], cells: [[{ runs: [{ text: "cell", link: { url } }] }]] },
		{ id: "a4", type: "text", x: 400, y: 600, w: 300, h: 40, paras: [{ md: `[md](${url})` }] },
	];

	it.each(UNSAFE)("S04 a link to %j is removed from runs, elements, table cells and markdown, and the text stays", async (url) => {
		const h = await open();
		const { errors } = await quietPaste(h, wrap(withLinks(url)));
		expect(errors).toEqual([]);
		const added = els(h.ed).slice(-4);
		expect(added).toHaveLength(4);
		expect(added.flatMap(urlsIn)).toEqual([]);
		// A markdown link whose address does not parse stays literal text; that is not a link.
		expect(JSON.stringify(added.map((n) => [n.link, ...((n.paras ?? []) as Rec[]).flatMap((p) => ((p.runs ?? []) as Rec[]).map((r) => r.link))]))).not.toMatch(/script:|data:/i);
		const shown = (i: number): string => h.root.querySelector<HTMLElement>(`.el[data-id="${String(added[i]?.id)}"]`)?.textContent ?? "";
		expect([shown(0), shown(2)]).toEqual(["run", "cell"]);
		expect(shown(3)).toContain("md");
		await provoke(h.root);
		expect(hits).toEqual([]);
		expect(requests).toEqual([]);
	});

	it.each(SAFE)("S04 a link to %s is kept", async (url) => {
		const h = await open();
		await pasteIn(h.root, wrap(withLinks(url)));
		const added = els(h.ed).slice(-4);
		expect(added.map((n) => urlsIn(n))).toEqual([[url], [url], [url], [url]]);
	});

	it("S04 a jump to a slide of the deck is kept", async () => {
		const h = await open();
		await pasteIn(h.root, wrap([{ id: "a1", type: "shape", shape: "rect", x: 10, y: 600, w: 100, h: 40, link: { slide: 2, tooltip: "go" } }]));
		expect(last(h.ed).link).toEqual({ slide: 2, tooltip: "go" });
	});

	it("S04 a link of the deck that is already there is not touched by a paste", async () => {
		const h = await open();
		const odd = (els(h.ed)[0] as Rec & { paras: { runs: Rec[] }[] }).paras[0]?.runs[0];
		if (odd) odd.link = { url: "notes://open/x" };
		await pasteIn(h.root, wrap(withLinks("https://example.com")));
		expect((els(h.ed)[0] as Rec & { paras: { runs: Rec[] }[] }).paras[0]?.runs[0]?.link).toEqual({ url: "notes://open/x" });
	});
});


// @vitest-environment happy-dom
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { nativeChartOk } from "../../src/core/model/chart";
import { chartDeck, click, role, settle, openChart } from "./chart-helpers";
import { cleanUp, open as openDeck, type Harness, type Rec } from "./deck-helpers";
import { all, chinese, HAN, seen } from "./i18n-helpers";
import { tick } from "./format-helpers";

cleanUp();

/* I02: why a chart cannot be exported as a native chart, and the messages the editor sends to the shell. */
const ROOT = join(import.meta.dirname, "../..");

describe("I02 why a chart cannot be exported as a native chart", () => {
	const cat = { type: "category", data: ["a", "b"] };
	const val = { type: "value" };
	/* One chart for each answer the core gives for "the panel cannot edit its data": no series, two pies, no category axis, a kind of series the panel does not cover. */
	const cases: Record<string, Rec> = {
		none: {},
		twoPies: { series: [{ type: "pie", data: [{ name: "a", value: 1 }] }, { type: "pie", data: [{ name: "b", value: 2 }] }] },
		noAxis: { xAxis: val, yAxis: val, series: [{ type: "bar", data: [1, 2] }] },
		gauge: { series: [{ type: "gauge", data: [{ value: 40 }] }] },
		mixed: { xAxis: cat, yAxis: val, series: [{ type: "bar", data: [1, 2] }, { type: "scatter", data: [1, 2] }] },
		radar: { radar: { indicator: [{ name: "a", max: 5 }] }, series: [{ type: "radar", data: [{ value: [1] }] }] },
	};
	const deck = (): Rec => ({
		format: "deckjson",
		version: 1,
		lang: "zh-TW",
		stage: { w: 1280, h: 720 },
		pages: [{ id: "p1", elements: Object.entries(cases).map(([id, option]) => ({ id, type: "chart", x: 10, y: 10, w: 300, h: 200, option: { animation: false, ...option } })) }],
	});

	/** What the content tab says about the export of the chart that is selected. */
	async function panelNote(h: Harness, id: string): Promise<string[]> {
		h.ed.setSelection([id]);
		click(role(h.root, "prop-tab", ["data-tab", "content"]));
		await settle(h);
		const panel = h.root.querySelector('[data-role="props"]') as HTMLElement;
		return seen(panel).filter((s) => /PNG|native|原生/.test(s));
	}

	it("I02 in the English interface the content tab says in English why the chart goes out as a PNG", async () => {
		const h = await openDeck({ deck: deck(), lang: "en" });
		for (const id of Object.keys(cases)) {
			const notes = await panelNote(h, id);
			expect(notes.length, id).toBeGreaterThan(0);
			expect(notes.filter((s) => HAN.test(s)), id).toEqual([]);
			expect(h.root.querySelector('[data-role="props"]') && chinese(h.root.querySelector('[data-role="props"]') as HTMLElement), id).toEqual([]);
		}
		const note = (await panelNote(h, "gauge")).join(" ");
		expect(note).toContain("PNG");
		expect(note).toMatch(/native chart/i);
	});

	it("I02 the same note in the Chinese interface is Chinese", async () => {
		const h = await openDeck({ deck: deck(), lang: "zh" });
		for (const id of Object.keys(cases)) {
			const notes = await panelNote(h, id);
			expect(notes.length, id).toBeGreaterThan(0);
			expect(notes.some((s) => s.startsWith("這張圖走 PNG")), id).toBe(!nativeChartOk(cases[id]));
		}
		expect(Object.values(cases).filter((o) => !nativeChartOk(o)).length).toBeGreaterThan(3);
	});

	it("I02 the English chart window gives each reason the panel cannot edit the data in English, locked line included", async () => {
		const h = await openDeck({ deck: deck(), lang: "en" });
		const reasons = new Map<string, string>();
		for (const id of Object.keys(cases)) {
			await openChart(h, id);
			const win = role(h.root, "chart-modal") as HTMLElement;
			expect(chinese(win), id).toEqual([]);
			const lock = win.querySelector(".dje-chart-lock") ?? Array.from(win.querySelectorAll("*")).find((n) => (n.textContent ?? "").startsWith("🔒") && n.children.length === 0);
			if (lock) reasons.set(id, lock.textContent ?? "");
			click(role(h.root, "chart-close"));
		}
		/* A reason is shown for every chart whose data the panel cannot edit, and each is its own sentence. */
		expect(Array.from(reasons.keys()).sort()).toEqual(["gauge", "mixed", "none", "noAxis", "radar", "twoPies"].sort());
		expect(new Set(reasons.values()).size).toBeGreaterThan(3);
		expect(reasons.get("none")).toMatch(/series/);
		expect(reasons.get("gauge")).toContain("gauge");
	});

	it("I02 the Chinese chart window gives those reasons in Chinese", async () => {
		const h = await openDeck({ deck: deck(), lang: "zh" });
		const reasons: string[] = [];
		for (const id of Object.keys(cases)) {
			await openChart(h, id);
			const win = role(h.root, "chart-modal") as HTMLElement;
			const lock = Array.from(win.querySelectorAll("*")).find((n) => (n.textContent ?? "").startsWith("🔒") && n.children.length === 0);
			reasons.push(lock?.textContent ?? "");
			click(role(h.root, "chart-close"));
		}
		expect(reasons.filter((r) => !HAN.test(r))).toEqual([]);
		expect(reasons.some((r) => r.includes("option 內沒有 series"))).toBe(true);
	});

	it("I02 the fields the window switches off for a reason carry that reason as their tooltip in English", async () => {
		const h = await openDeck({ deck: chartDeck(), lang: "en" });
		let off = 0;
		for (const id of ["c1", "c3", "n1", "n3", "n6"]) {
			await openChart(h, id);
			const win = role(h.root, "chart-modal") as HTMLElement;
			for (const f of all<HTMLInputElement>(win, "chart-field").filter((n) => n.disabled)) {
				off++;
				expect(HAN.test(f.title), `${id}: ${f.title}`).toBe(false);
			}
			click(role(h.root, "chart-close"));
		}
		expect(off).toBeGreaterThan(0);
		await tick();
	});
});

/* notify, confirm and ask texts do not pass through the coverage scan of the string tables the way labels do, so what
 * is checked here is that none of them is handed Chinese straight: a text goes through the translator first. */
describe("I02 messages and questions the editor sends to the shell", () => {
	const DIR = join(ROOT, "src/editor");
	const CALLED = new Set(["notify", "confirm", "ask", "confirmed"]);

	function calls(): { file: string; text: string; wrapped: boolean }[] {
		const out: { file: string; text: string; wrapped: boolean }[] = [];
		for (const file of readdirSync(DIR).filter((f) => f.endsWith(".ts")).sort()) {
			const src = ts.createSourceFile(file, readFileSync(join(DIR, file), "utf8"), ts.ScriptTarget.Latest, true);
			const visit = (n: ts.Node): void => {
				if (ts.isCallExpression(n)) {
					const f = n.expression;
					const name = ts.isPropertyAccessExpression(f) ? f.name.text : ts.isIdentifier(f) ? f.text : "";
					/* `ask` and `confirmed` are the editor's own functions; a method called `ask` on a field is another thing. */
					if ((name === "ask" || name === "confirmed") && !ts.isIdentifier(f)) {
						ts.forEachChild(n, visit);
						return;
					}
					/* `ask(ed, message)` has the editor first; the others have the message first. */
					const arg = name === "ask" ? n.arguments[1] : n.arguments[0];
					if (CALLED.has(name) && arg) {
						const wrapped = ts.isCallExpression(arg) && ts.isPropertyAccessExpression(arg.expression) && arg.expression.name.text === "t";
						out.push({ file, text: arg.getText(src), wrapped });
					}
				}
				ts.forEachChild(n, visit);
			};
			visit(src);
		}
		return out;
	}

	it("I02 no message, question or notice is a Chinese literal handed to the shell without the translator", () => {
		const list = calls();
		expect(list.filter((c) => c.wrapped).length).toBeGreaterThan(35);
		expect(list.filter((c) => !c.wrapped && HAN.test(c.text)).map((c) => `${c.file}: ${c.text}`)).toEqual([]);
	});

	it("I02 the notices and questions that do not call the translator in place are variables the translator filled", () => {
		const plain = calls().filter((c) => !c.wrapped).map((c) => `${c.file}: ${c.text}`);
		/* Each of these is a name (message, question, told) built from a translated text; a new literal would show above.
		 * geom-convert.ts's question() joins lines that are all `ed.t(...)`, which was read when this test was written. */
		expect(plain.filter((p) => !/: [A-Za-z_][A-Za-z0-9_]*$/.test(p) && p !== "geom-convert.ts: question(ed, el, r.mixed)")).toEqual([]);
	});
});

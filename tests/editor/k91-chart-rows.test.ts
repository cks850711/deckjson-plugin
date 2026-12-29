// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanUp, click, field, keys, modal, open, openChart, optionOf, role, settle, type Harness } from "./chart-helpers";

/* K91: in the chart window what belongs together is one group, and a row only wraps between groups. happy-dom has no
 * layout, so these read the structure and the style sheet; the lines are measured in a browser by the private test repo. */
cleanUp();

const css = readFileSync("src/editor/editor.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rule = (selector: string): string => {
	const at = css.indexOf(`\n.deckjson-editor ${selector} {`);
	return at < 0 ? "" : css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
};
/** The group a field is in, and the keys of all the fields there. */
const groupOf = (h: Harness, key: string): HTMLElement => {
	const g = field(h, key)?.closest<HTMLElement>(".dje-chart-group");
	if (!g) throw new Error(`${key} is in no group`);
	return g;
};
const together = (h: Harness, key: string): string[] => Array.from(groupOf(h, key).querySelectorAll<HTMLElement>('[data-role="chart-field"]')).map((n) => n.dataset.key ?? "");

async function show(id: string, change: (o: Record<string, unknown>) => void = () => undefined, lang = "zh"): Promise<Harness> {
	const h = await open(lang);
	change(optionOf(h, id));
	await openChart(h, id);
	return h;
}

describe("K91 the rows of the chart window", () => {
	it("K91 a row holds groups only, on every kind of chart, and every field is in one", async () => {
		for (const id of ["c1", "c2", "c3", "n1", "n3", "n5", "n6"]) {
			const h = await show(id);
			for (const row of Array.from(modal(h)?.querySelectorAll(".dje-chart-row") ?? [])) {
				expect(row.children.length).toBeGreaterThan(0);
				for (const kid of Array.from(row.children)) expect(kid.classList.contains("dje-chart-group"), kid.outerHTML).toBe(true);
			}
			for (const k of keys(h)) expect(together(h, k)).toContain(k);
		}
	});

	it("K91 what has no label of its own is in the group of the field it is about", async () => {
		const h = await show("c2", (o) => {
			o.title = { text: "T" };
			o.xAxis = { type: "category", data: ["a"], name: "X" };
			for (const s of o.series as Record<string, unknown>[]) s.label = { show: true };
		});
		expect(together(h, "標題|text|圖表標題")).toEqual(["標題|text|圖表標題", "標題|select|"]);
		expect(together(h, "標題|number|字級")).toEqual(["標題|number|字級", "標題|color|標題顏色"]);
		expect(together(h, "標題|text|類別軸標題")).toEqual(["標題|text|類別軸標題", "標題|number|", "標題|color|軸標題顏色"]);
		expect(together(h, "座標軸|check|軸線")).toEqual(["座標軸|check|軸線", "座標軸|color|軸線顏色"]);
		expect(together(h, "格線|number|線寬")).toEqual(["格線|number|線寬", "格線|select|"]);
		expect(together(h, "圖例|check|顯示")).toEqual(["圖例|check|顯示", "圖例|select|"]);
		expect(together(h, "資料標籤|number|字級")).toEqual(["資料標籤|number|字級", "資料標籤|color|標籤顏色"]);
	});

	it("K91 each named field starts a group of its own", async () => {
		const h = await show("c1");
		for (const k of ["座標軸|check|刻度", "座標軸|number|最大", "座標軸|check|數值軸反轉", "版面|number|左"]) expect(together(h, k)).toEqual([k]);
	});

	it("K91 the colour of the grid lines says its name: the tick before it is about other lines", async () => {
		for (const [lang, name] of [["zh", "格線顏色"], ["en", "Gridline color"]] as const) {
			const h = await show("c1", undefined, lang);
			const g = groupOf(h, "格線|color|格線顏色");
			expect(together(h, "格線|color|格線顏色")).toEqual(["格線|color|格線顏色"]);
			const label = g.querySelector("label")?.textContent ?? "";
			expect(label).toBe(field(h, "格線|color|格線顏色")?.title.split("\n")[0]);
			if (lang === "zh") expect(label).toBe(name);
			else expect(label).not.toMatch(/[\u4e00-\u9fff]/);
		}
	});

	it("K91 the name of a series or a slice is with its colour, and can be read in full when it is cut", async () => {
		const h = await show("c3");
		const g = groupOf(h, "各項顏色|Pear|color|");
		const name = g.querySelector<HTMLElement>(".dje-chart-rowname");
		expect(name?.textContent).toBe("Pear");
		expect(name?.title).toBe("Pear");
		expect(rule(".dje-chart-rowname")).toContain("text-overflow: ellipsis");
	});

	it("K91 a unit and the PNG-only mark are with their field", async () => {
		const h = await show("c1");
		const g = groupOf(h, "系列外觀|S1|number|圓角");
		expect(g.querySelector(".dje-prop-unit")?.textContent).toBe("px");
		expect(g.querySelector(".dje-chart-png")).not.toBeNull();
	});

	it("K91 the palette opens under the row of its colour, not inside a group", async () => {
		const h = await show("c1");
		const swatch = field(h, "座標軸|color|軸線顏色") as HTMLElement;
		const row = swatch.closest(".dje-chart-row");
		click(swatch);
		await settle(h);
		const pal = role(h.root, "palette");
		expect(pal?.closest(".dje-chart-row")).toBeNull();
		expect(pal?.previousElementSibling?.contains(field(h, "座標軸|color|軸線顏色"))).toBe(true);
		expect(row).not.toBeNull();
	});

	it("K91 the groups stand in columns, a group never wraps, and boxes get shorter down to a width that can be read", () => {
		expect(rule(".dje-chart-row")).toMatch(/display: grid;[\s\S]*grid-template-columns: repeat\(auto-fill, minmax\(min\(100%, \d+px\), 1fr\)\)/);
		expect(rule(".dje-chart-group")).toContain("display: flex");
		expect(rule(".dje-chart-group")).not.toContain("wrap");
		expect(rule(".dje-chart-field > label")).toMatch(/flex: 0 0 \d+px/);
		expect(rule(".dje-chart-row .dje-prop-size")).toMatch(/min-width: [45]\dpx/);
		/* the sentence beside a list gives way, not the list */
		expect(rule(".dje-chart-wide > .dje-prop-unit")).toContain("flex: 1 1 0");
	});
});

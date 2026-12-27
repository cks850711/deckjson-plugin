// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cells, closeAll, openData, openDeck, optionOf, paste, series, settle, steps, type Rec } from "./chart-data-helpers";

/* C03: one paste into the data table takes a year of days, up to 2,000 rows. */
afterEach(closeAll);

const days = (n: number): string => `\tNorth\tSouth\n${Array.from({ length: n }, (_, i) => `Day ${String(i + 1)}\t${String(i)}\t${String(i * 2)}`).join("\n")}`;

describe("C03 a long range", () => {
	it.each([[365], [2000]])("C03 %i rows go in with one paste, as one undo step, and only those in view are drawn", async (n) => {
		const h = await openDeck();
		await openData(h, "c2");
		paste(h, 0, 0, days(n));
		await settle(h);
		expect(h.notices).toEqual([]);
		expect((optionOf(h, "c2").xAxis as Rec).data).toHaveLength(n);
		expect(series(h, "c2").map((s) => [s.name, (s.data as unknown[]).length, (s.data as unknown[]).at(-1)])).toEqual([["North", n, n - 1], ["South", n, (n - 1) * 2]]);
		expect(cells(h).length).toBeLessThan(200);
		expect(steps(h)).toBe(1);
	});

	it("C03 2,000 more rows than there are go in; one more is refused as a whole, with a notice", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		const before = JSON.stringify(optionOf(h, "c2"));
		const rows = (series(h, "c2")[0]?.data as unknown[]).length;
		paste(h, 0, 0, days(rows + 2001));
		await settle(h);
		expect(h.notices).toEqual(["貼上的表格太大，沒有貼上"]);
		expect(JSON.stringify(optionOf(h, "c2"))).toBe(before);
		paste(h, 0, 0, days(rows + 2000));
		await settle(h);
		expect(series(h, "c2")[0]?.data).toHaveLength(rows + 2000);
	});

	it("C03 the columns stay at 40 more", async () => {
		const h = await openDeck();
		await openData(h, "c2");
		paste(h, 1, 1, Array.from({ length: 43 }, () => "1").join("\t"));
		expect(h.notices).toEqual(["貼上的表格太大，沒有貼上"]);
	});
});

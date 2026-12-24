import { describe, expect, it } from "vitest";
import { restoreInto } from "../../src/core/model/restore-into";

describe("K05 putting a deck back in place", () => {
	it("K05 brings every value back and keeps the objects other code holds", () => {
		const live = { a: 9, gone: 1, list: [{ x: 9 }, { x: 2 }, { x: 3 }], deep: { y: 1 } } as Record<string, unknown>;
		const list = live.list as { x: number }[];
		const first = list[0];
		const from = { a: 1, list: [{ x: 1 }, { x: 2, w: 5 }], deep: { y: 1, z: [1] }, fresh: { q: null } };
		restoreInto(live, from);
		expect(live).toEqual(from);
		expect([live.list === list, list[0] === first]).toEqual([true, true]);
	});

	it("K05 shares nothing with what it was put back from", () => {
		const from = { added: { n: 1 }, kind: [1], list: [{ n: 1 }] };
		const live: Record<string, unknown> = { kind: { n: 1 }, list: [] };
		restoreInto(live, from);
		(live.added as { n: number }).n = 2;
		(live.kind as number[]).push(2);
		((live.list as { n: number }[])[0] as { n: number }).n = 2;
		expect(from).toEqual({ added: { n: 1 }, kind: [1], list: [{ n: 1 }] });
	});
});

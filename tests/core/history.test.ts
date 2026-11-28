import { describe, expect, it } from "vitest";
import { HISTORY_LIMIT, UndoHistory, restoredPage, takeSnapshot } from "../../src/core/model/history";
import type { Deck } from "../../src/core/model/types";

const deckOf = (n: number, pages = ["p1"]): Deck => ({ n, pages: pages.map((id) => ({ id, elements: [] })) }) as unknown as Deck;
const snap = (n: number, page = "p1", sel: string[] = []) => takeSnapshot(deckOf(n), page, sel);
const numOf = (s: { deck: Deck } | null) => (s?.deck as unknown as { n: number }).n;

describe("snapshots", () => {
	it("K10 a snapshot is a copy: changing the deck afterwards does not change it", () => {
		const deck = deckOf(1);
		const sel = ["a"];
		const s = takeSnapshot(deck, "p1", sel);
		(deck as unknown as { n: number }).n = 2;
		sel.push("b");
		expect(numOf(s)).toBe(1);
		expect(s.selIds).toEqual(["a"]);
		expect(s.page).toBe("p1");
	});

	it("K10 a snapshot whose page no longer exists restores to the first page", () => {
		expect(restoredPage(snap(1, "gone"))).toBe("p1");
		expect(restoredPage(takeSnapshot(deckOf(1, ["x", "y"]), "y", []))).toBe("y");
	});
});

describe("undo history", () => {
	it("K10 undo returns the last committed snapshot and keeps the current state for redo", () => {
		const h = new UndoHistory();
		h.commit(snap(1));
		h.commit(snap(2));
		const back = h.undo(snap(3));
		expect(numOf(back)).toBe(2);
		expect(h.canRedo()).toBe(true);
		expect(numOf(h.redo(snap(2)))).toBe(3);
	});

	it("K10 undo and redo return null when there is nothing to go back to", () => {
		const h = new UndoHistory();
		expect(h.canUndo()).toBe(false);
		expect(h.undo(snap(1))).toBeNull();
		expect(h.redo(snap(1))).toBeNull();
		expect(h.canRedo()).toBe(false);
	});

	it("K10 a null undo does not put the current state on the redo side", () => {
		const h = new UndoHistory();
		h.undo(snap(1));
		expect(h.canRedo()).toBe(false);
	});

	it("K10 undoing several steps then redoing walks the same states in order", () => {
		const h = new UndoHistory();
		for (let i = 0; i < 4; i++) h.commit(snap(i));
		let cur = snap(4);
		const seen: number[] = [];
		for (let i = 0; i < 4; i++) {
			const s = h.undo(cur);
			seen.push(numOf(s));
			cur = s ?? cur;
		}
		expect(seen).toEqual([3, 2, 1, 0]);
		const redone: number[] = [];
		for (let i = 0; i < 4; i++) {
			const s = h.redo(cur);
			redone.push(numOf(s));
			cur = s ?? cur;
		}
		expect(redone).toEqual([1, 2, 3, 4]);
	});

	it("K10 the history keeps at most 60 steps and drops the oldest", () => {
		expect(HISTORY_LIMIT).toBe(60);
		const h = new UndoHistory();
		for (let i = 0; i < 61; i++) h.commit(snap(i));
		let cur = snap(61);
		let steps = 0;
		let last = -1;
		for (let s = h.undo(cur); s; s = h.undo(cur)) {
			cur = s;
			last = numOf(s);
			steps++;
		}
		expect(steps).toBe(60);
		expect(last).toBe(1);
	});

	it("K10 exactly 60 commits are all kept", () => {
		const h = new UndoHistory();
		for (let i = 0; i < 60; i++) h.commit(snap(i));
		let cur = snap(60);
		let last = -1;
		for (let s = h.undo(cur); s; s = h.undo(cur)) {
			cur = s;
			last = numOf(s);
		}
		expect(last).toBe(0);
	});

	it("K10 a new commit empties the redo side", () => {
		const h = new UndoHistory();
		h.commit(snap(1));
		h.undo(snap(2));
		expect(h.canRedo()).toBe(true);
		h.commit(snap(5));
		expect(h.canRedo()).toBe(false);
		expect(h.redo(snap(6))).toBeNull();
	});

	it("K10 redo does not empty the redo side it is still walking, and keeps the 60 step limit", () => {
		const h = new UndoHistory();
		for (let i = 0; i < 60; i++) h.commit(snap(i));
		let cur = snap(60);
		for (let i = 0; i < 60; i++) cur = h.undo(cur) ?? cur;
		for (let i = 0; i < 60; i++) cur = h.redo(cur) ?? cur;
		expect(numOf(cur)).toBe(60);
		let steps = 0;
		for (let s = h.undo(cur); s; s = h.undo(cur)) {
			cur = s;
			steps++;
		}
		expect(steps).toBe(60);
	});
});

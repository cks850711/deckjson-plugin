import { describe, expect, it } from "vitest";
import { DrawState, type DrawEvent } from "../../src/shell/embed-state";

// When an embed draws. The acceptance items themselves are checked in Obsidian; these tests guard
// the decision logic the shell feeds with observer reports and file changes.

/** Feeds events in order and returns which of them started a draw. */
function run(state: DrawState, events: DrawEvent[]): DrawEvent[] {
	return events.filter((e) => state.next(e));
}

describe("E05 an idle embed stays idle", () => {
	it("E05 draws once when it comes on screen, then nothing while it stays there", () => {
		const s = new DrawState();
		expect(s.next("shown")).toBe(true);
		expect(s.next("drawn")).toBe(false);
		expect(run(s, ["shown", "shown", "drawn", "failed"])).toEqual([]);
	});

	it("E05 a second report of being on screen during a draw does not start another", () => {
		const s = new DrawState();
		expect(run(s, ["shown", "shown", "hidden", "shown"])).toEqual(["shown"]);
	});

	it("E05 a stopped embed never draws again", () => {
		const s = new DrawState();
		expect(run(s, ["stopped", "shown", "changed"])).toEqual([]);
		expect(s.isStopped).toBe(true);
		const t = new DrawState();
		expect(run(t, ["shown", "stopped", "drawn", "changed", "shown"])).toEqual(["shown"]);
	});
});

describe("E02 drawing waits for the screen", () => {
	it("E02 nothing is drawn before the embed is on screen", () => {
		const s = new DrawState();
		expect(run(s, ["hidden", "changed", "hidden"])).toEqual([]);
		expect(s.next("shown")).toBe(true);
	});
});

describe("E01 coming back on screen", () => {
	it("E01 scrolling a drawn slide away and back does not draw it again", () => {
		const s = new DrawState();
		expect(run(s, ["shown", "drawn", "hidden", "shown", "hidden", "shown"])).toEqual(["shown"]);
	});

	it("E01 a file change while off screen is drawn when the embed comes back", () => {
		const s = new DrawState();
		expect(run(s, ["shown", "drawn", "hidden", "changed"])).toEqual(["shown"]);
		expect(s.next("shown")).toBe(true);
	});

	it("E01 a file change while on screen is drawn at once", () => {
		const s = new DrawState();
		expect(run(s, ["shown", "drawn", "changed"])).toEqual(["shown", "changed"]);
	});

	it("E01 a file change during a draw is drawn once after it", () => {
		const s = new DrawState();
		expect(run(s, ["shown", "changed", "changed"])).toEqual(["shown"]);
		expect(s.next("drawn")).toBe(true);
		expect(s.next("drawn")).toBe(false);
	});

	it("E01 a failed draw is not retried on every scroll, only after the file changes", () => {
		const s = new DrawState();
		expect(run(s, ["shown", "failed", "hidden", "shown"])).toEqual(["shown"]);
		expect(s.next("changed")).toBe(true);
	});

	it("E01 a draw that ends while off screen leaves a later change for the next return", () => {
		const s = new DrawState();
		expect(run(s, ["shown", "hidden", "changed", "drawn"])).toEqual(["shown"]);
		expect(s.next("shown")).toBe(true);
	});
});

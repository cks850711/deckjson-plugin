import { describe, expect, it } from "vitest";
import { guardLeaf } from "../../src/shell/leave-guard";

// T03: closing a tab or showing another file in it ends in leaf.detach() or leaf.setViewState(); Obsidian has no way to
// veto either, so the leaf's two methods are wrapped while the tab shows a deck with unsaved edits.

function setup(over: { unsaved?: boolean; answer?: boolean | Promise<boolean> } = {}) {
	const owner = { unsaved: over.unsaved ?? true, answer: over.answer ?? true, asked: 0, path: "Notes/talk.deck" as string | null };
	const calls: string[] = [];
	const leaf = {
		view: owner as unknown,
		detach(): void { calls.push("detach"); },
		setViewState(state: { type?: string }): Promise<void> { calls.push(`set ${state.type ?? ""}`); return Promise.resolve(); },
	};
	const release = guardLeaf(leaf, {
		isCurrent: () => leaf.view === owner,
		hasUnsaved: () => owner.unsaved,
		path: () => owner.path,
		confirmLeave: () => (owner.asked++, Promise.resolve(owner.answer)),
	});
	return { owner, leaf, calls, release };
}
const later = (ms = 10) => new Promise((r) => setTimeout(r, ms));

describe("T03 the guard on the leaf", () => {
	it("T03 detach with nothing unsaved goes straight through, no question", async () => {
		const s = setup({ unsaved: false });
		s.leaf.detach();
		expect(s.calls).toEqual(["detach"]);
		expect(s.owner.asked).toBe(0);
	});

	it("T03 detach with unsaved edits waits for the answer; yes goes ahead, no does nothing", async () => {
		const yes = setup({ answer: true });
		yes.leaf.detach();
		expect(yes.calls).toEqual([]);
		await later();
		expect(yes.calls).toEqual(["detach"]);
		const no = setup({ answer: false });
		no.leaf.detach();
		await later();
		expect(no.calls).toEqual([]);
		expect(no.owner.asked).toBe(1);
	});

	it("T03 two detach calls while the question is open ask one question", async () => {
		let answer: (v: boolean) => void = () => undefined;
		const s = setup({ answer: new Promise<boolean>((r) => (answer = r)) });
		s.leaf.detach();
		s.leaf.detach();
		expect(s.owner.asked).toBe(1);
		answer(true);
		await later();
		expect(s.calls).toEqual(["detach"]);
	});

	it("T03 showing another file asks first; the same file, or a leaf that no longer shows the tab, does not", async () => {
		const s = setup({ answer: false });
		await s.leaf.setViewState({ type: "markdown", state: { file: "other.md" } } as never);
		expect(s.owner.asked).toBe(1);
		expect(s.calls).toEqual([]);
		await s.leaf.setViewState({ type: "deckjson-editor", state: { file: "Notes/talk.deck" } } as never);
		expect(s.owner.asked).toBe(1);
		expect(s.calls).toEqual(["set deckjson-editor"]);
		s.leaf.view = {};
		await s.leaf.setViewState({ type: "markdown", state: { file: "other.md" } } as never);
		expect(s.owner.asked).toBe(1);
	});

	it("T03 releasing puts the leaf's own methods back, unless something else wrapped them since", () => {
		const method = (l: object): unknown => Reflect.get(l, "detach");
		const s = setup();
		const wrapped = method(s.leaf);
		s.release();
		expect(method(s.leaf)).not.toBe(wrapped);
		s.leaf.detach();
		expect(s.calls).toEqual(["detach"]);
		const t = setup();
		const other = () => undefined;
		t.leaf.detach = other;
		t.release();
		expect(method(t.leaf)).toBe(other);
	});
});

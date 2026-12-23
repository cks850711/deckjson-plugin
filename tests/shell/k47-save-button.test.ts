// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { EditorTab, type TabDocs, type TabHost } from "../../src/shell/editor-tab";
import { bytesOf, deckWith, LOOK_MS, rig, until, type Rec } from "./doc-rig";

/* K47: the toolbar's save button is the tab's Mod+S, and it is grey exactly while the tab title has no
 * unsaved mark: both follow the same flag of the tab's DeckDoc. */

const open: EditorTab[] = [];
afterEach(() => {
	for (const t of open.splice(0)) t.close();
	document.body.replaceChildren();
});

async function tab(opened: Rec = deckWith("a"), before?: (r: Awaited<ReturnType<typeof rig>>) => Promise<void>) {
	const r = await rig(opened);
	await before?.(r);
	const root = document.body.appendChild(document.createElement("div"));
	const host: TabHost = { lang: "en", idPrefix: "t", isActive: () => true, readFile: () => Promise.resolve(r.file.bytes) };
	const docs: TabDocs = r.deps;
	const t = new EditorTab(root, host, undefined, docs);
	open.push(t);
	await t.open();
	await t.settled;
	const button = () => root.querySelector<HTMLButtonElement>('[data-role="tb-save"]') as HTMLButtonElement;
	/** The mark's and the button's look follows a change after a moment. */
	const look = () => r.timers.run(LOOK_MS);
	const change = () => {
		const ed = t.editor;
		if (!ed) throw new Error("no editor");
		ed.setSelection(["t0"]);
		ed.handleKey(new KeyboardEvent("keydown", { key: "ArrowRight", cancelable: true }));
		root.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowRight", bubbles: true }));
	};
	return { ...r, t, root, button, look, change };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("K47 the save button of a tab", () => {
	it("K47 turns on with the unsaved mark, writes the file when pressed and turns off again", async () => {
		const w = await tab();
		expect(w.button().disabled).toBe(true);
		w.change();
		await tick();
		w.look();
		expect(w.marks.at(-1)).toBe(true);
		expect(w.button().disabled).toBe(false);
		w.button().click();
		await until(() => w.button().disabled);
		expect(w.file.writes).toHaveLength(1);
		expect(w.marks.at(-1)).toBe(false);
		expect(w.button().disabled).toBe(true);
	});

	it("K47 stays on when the write fails", async () => {
		const w = await tab();
		w.change();
		await tick();
		w.look();
		w.file.failWrite = new Error("read only");
		w.button().click();
		await until(() => w.ui.failures.length > 0);
		expect(w.button().disabled).toBe(false);
	});

	it("K47 stays on when the question about a file changed outside is answered no", async () => {
		const w = await tab();
		w.change();
		await tick();
		w.look();
		w.file.bytes = await bytesOf(deckWith("changed outside"));
		w.button().click();
		await until(() => w.ui.overwriteAsked > 0);
		await tick();
		expect(w.file.writes).toHaveLength(0);
		expect(w.button().disabled).toBe(false);
	});

	it("K47 goes off when the file changed outside is loaded", async () => {
		const w = await tab();
		w.change();
		await tick();
		w.look();
		w.file.bytes = await bytesOf(deckWith("changed outside"));
		w.ui.externalAnswer = "load";
		await w.t.onDiskChanged();
		expect(w.root.textContent).toContain("changed outside");
		expect(w.button().disabled).toBe(true);
	});

	it("K47 is on for a restored working copy", async () => {
		const w = await tab(deckWith("a"), async (r) => {
			r.copies.copy = { path: "Notes/talk.deck", savedAt: 1, baseHash: "h", bytes: await bytesOf(deckWith("restored")) };
		});
		w.look();
		expect(w.root.textContent).toContain("restored");
		expect(w.button().disabled).toBe(false);
	});

	it("K47 is not there for a tab that only reads", async () => {
		const bytes = await bytesOf(deckWith("a"));
		const root = document.body.appendChild(document.createElement("div"));
		const t = new EditorTab(root, { lang: "en", idPrefix: "t", isActive: () => true, readFile: () => Promise.resolve(bytes) });
		open.push(t);
		await t.open();
		expect(root.querySelector('[data-role="tb-save"]')).toBeNull();
		expect(root.querySelector('[data-role="tb-undo"]')).not.toBeNull();
	});
});

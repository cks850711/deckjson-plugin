import { describe, expect, it } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { COPY_MS, LOOK_MS, bytesOf, deckWith, edit, rig, settle, until } from "./doc-rig";

// T03: what a deck tab does when the file changes under it, and when it is asked to go away with edits in it.
// Nothing the person typed may vanish without them saying "don't save" or "load the disk version".

const theirs = () => bytesOf(deckWith("theirs"));

describe("T03 the file changed outside the tab", () => {
	it("T03 a change the tab itself wrote is not an outside change and asks nothing", async () => {
		const r = await rig();
		edit(r, "mine");
		r.doc.changed();
		r.timers.run(LOOK_MS);
		expect(await r.doc.save()).toBe("saved");
		expect(await r.doc.externalChange()).toBe("ignore");
		expect(r.ui.externalAsked).toBe(0);
	});

	it("T03 the file is as the tab last read it: nothing to do", async () => {
		const r = await rig();
		expect(await r.doc.externalChange()).toBe("ignore");
		expect(r.ui.externalAsked).toBe(0);
	});

	it("T03 no unsaved edits: the new file is loaded without asking", async () => {
		const r = await rig();
		r.file.bytes = await theirs();
		expect(await r.doc.externalChange()).toBe("reload");
		expect(r.ui.externalAsked).toBe(0);
	});

	it("T03 unsaved edits: asks once; keeping mine leaves the edits, the file and the copy alone", async () => {
		const r = await rig();
		edit(r, "mine");
		r.doc.changed();
		r.timers.run(LOOK_MS);
		r.timers.run(COPY_MS);
		await r.doc.idle();
		const written = r.file.writes.length;
		r.file.bytes = await theirs();
		r.ui.externalAnswer = "keep";
		expect(await r.doc.externalChange()).toBe("keep");
		expect(r.ui.externalAsked).toBe(1);
		expect(r.file.writes).toHaveLength(written);
		expect(r.doc.isDirty).toBe(true);
		expect(r.copies.copy).not.toBeNull();
	});

	it("T03 after keeping mine, saving replaces the file without a second question, and the same outside change is not asked again", async () => {
		const r = await rig();
		edit(r, "mine");
		r.doc.changed();
		r.timers.run(LOOK_MS);
		r.file.bytes = await theirs();
		expect(await r.doc.externalChange()).toBe("keep");
		expect(await r.doc.externalChange()).toBe("ignore");
		expect(r.ui.externalAsked).toBe(1);
		expect(await r.doc.save()).toBe("saved");
		expect(r.ui.overwriteAsked).toBe(0);
		expect(await deckFromBytes(r.file.bytes)).toEqual(deckWith("mine"));
	});

	it("T03 loading the disk version drops the edits and their working copy", async () => {
		const r = await rig();
		edit(r, "mine");
		r.doc.changed();
		r.timers.run(LOOK_MS);
		r.timers.run(COPY_MS);
		await r.doc.idle();
		expect(r.copies.copy).not.toBeNull();
		r.file.bytes = await theirs();
		r.ui.externalAnswer = "load";
		expect(await r.doc.externalChange()).toBe("reload");
		expect(r.copies.copy).toBeNull();
	});

	it("T03 two notices while the question is open ask one question", async () => {
		const r = await rig();
		edit(r, "mine");
		r.doc.changed();
		r.timers.run(LOOK_MS);
		r.file.bytes = await theirs();
		let answer: (a: "keep" | "load") => void = () => undefined;
		r.ui.externalAnswer = new Promise((res) => (answer = res));
		const first = r.doc.externalChange();
		await until(() => r.ui.externalAsked === 1);
		expect(await r.doc.externalChange()).toBe("ignore");
		answer("keep");
		expect(await first).toBe("keep");
		expect(r.ui.externalAsked).toBe(1);
	});

	it("T03 the tab going away while the question is open: the answer counts for nothing and the edits stay in the copy", async () => {
		const r = await rig();
		edit(r, "mine");
		r.doc.changed();
		r.timers.run(LOOK_MS);
		r.file.bytes = await theirs();
		let answer: (a: "keep" | "load") => void = () => undefined;
		r.ui.externalAnswer = new Promise((res) => (answer = res));
		const asked = r.doc.externalChange();
		await until(() => r.ui.externalAsked === 1);
		await r.doc.shutdown();
		answer("load");
		expect(await asked).toBe("ignore");
		expect(r.copies.copy).not.toBeNull();
	});
});

describe("T03 closing a tab with unsaved edits", () => {
	it("T03 nothing unsaved: goes ahead without asking", async () => {
		const r = await rig();
		expect(await r.doc.confirmLeave()).toBe(true);
		expect(r.ui.leaveAsked).toBe(0);
	});

	it("T03 an edit not yet noticed by the timer still counts as unsaved", async () => {
		const r = await rig();
		edit(r, "mine");
		expect(r.doc.hasChanges()).toBe(true);
		expect(await r.doc.confirmLeave()).toBe(false);
		expect(r.ui.leaveAsked).toBe(1);
	});

	it("T03 cancel: stays, keeps the edits, writes nothing", async () => {
		const r = await rig();
		edit(r, "mine");
		r.ui.leaveAnswer = "cancel";
		expect(await r.doc.confirmLeave()).toBe(false);
		expect(r.file.writes).toHaveLength(0);
		expect(r.doc.hasChanges()).toBe(true);
	});

	it("T03 save: writes the file and goes ahead", async () => {
		const r = await rig();
		edit(r, "mine");
		r.ui.leaveAnswer = "save";
		expect(await r.doc.confirmLeave()).toBe(true);
		expect(await deckFromBytes(r.file.bytes)).toEqual(deckWith("mine"));
	});

	it("T03 save that fails: stays, the edits are still there", async () => {
		const r = await rig();
		edit(r, "mine");
		r.file.failWrite = new Error("disk full");
		r.ui.leaveAnswer = "save";
		expect(await r.doc.confirmLeave()).toBe(false);
		expect(r.doc.hasChanges()).toBe(true);
	});

	it("T03 save that the person then declines to make over a changed file: stays", async () => {
		const r = await rig();
		edit(r, "mine");
		r.file.bytes = await theirs();
		r.ui.leaveAnswer = "save";
		r.ui.overwriteAnswer = false;
		expect(await r.doc.confirmLeave()).toBe(false);
		expect(r.doc.hasChanges()).toBe(true);
	});

	it("T03 don't save: goes ahead, the file is untouched and no copy is left behind, even after the tab is shut down", async () => {
		const r = await rig();
		edit(r, "mine");
		r.doc.changed();
		r.timers.run(LOOK_MS);
		r.timers.run(COPY_MS);
		await r.doc.idle();
		expect(r.copies.copy).not.toBeNull();
		r.ui.leaveAnswer = "discard";
		expect(await r.doc.confirmLeave()).toBe(true);
		await r.doc.shutdown();
		await settle();
		expect(r.file.writes).toHaveLength(0);
		expect(r.copies.copy).toBeNull();
	});

	it("T03 closing the tab without answering (shutdown straight away) still keeps the edits in a copy", async () => {
		const r = await rig();
		edit(r, "mine");
		await r.doc.shutdown();
		expect(r.copies.copy).not.toBeNull();
	});
});

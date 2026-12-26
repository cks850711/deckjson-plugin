// @vitest-environment happy-dom
/* Reviewer repro (stage 3b): text typed into a table cell is lost when an insert that was started
 * before (toolbar picture: the file picker answers later) finishes while the cell is being edited.
 * Cell editing keeps typed text only in the block until it is left (cell-edit.ts); the insert's draw
 * reopens the block from the model (openCellEdit), so the typed characters go. */
import { describe, expect, it } from "vitest";
import { pic, useFakeCodec } from "./recode-helpers";
import { cellOf, cleanUp, dblCell, editRoot, input, open, select, typeAtCaret } from "./cell-edit-helpers";
import { click, key } from "./format-helpers";

useFakeCodec();
cleanUp();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fileOf = (url: string) => new File([atob(url.slice(url.indexOf(",") + 1))], "a.png", { type: "image/png" });

describe("3b-B2 REVIEW typed cell text and a late picture insert", () => {
	it("REVIEW control: without the insert, Escape keeps the typed text", async () => {
		const { ed, root } = await open();
		await dblCell(root, ed, "tr", 0, 0);
		const block = editRoot(root) as HTMLElement;
		select(ed, block, 11, 11);
		for (const ch of "ZZZ") { typeAtCaret(ch); input(block); }
		key(editRoot(root) as HTMLElement, "Escape");
		await wait(50);
		expect(cellOf(ed, "tr", 0, 0).text).toBe("Hello worldZZZ");
	});
	it("REVIEW the picture lands while the cell is edited: the typed text is kept", async () => {
		const { ed, root } = await open();
		let give: (f: File | null) => void = () => undefined;
		const svc = ed.services as Record<string, unknown>;
		svc.pickFile = () => new Promise<File | null>((r) => { give = r; });
		svc.notify = () => undefined;
		click(root.querySelector('[data-role="add-image"]'));
		await dblCell(root, ed, "tr", 0, 0);
		const block = editRoot(root) as HTMLElement;
		select(ed, block, 11, 11);
		for (const ch of "ZZZ") { typeAtCaret(ch); input(block); }
		give(fileOf(pic(400, 300)));
		await wait(100);
		for (let i = 0; i < 300 && !ed.elements().some((e) => e.type === "image"); i++) await wait(10);
		const now = editRoot(root);
		if (now) key(now, "Escape");
		await wait(50);
		expect(ed.elements().some((e) => e.type === "image")).toBe(true);
		const text = cellOf(ed, "tr", 0, 0).text;
		/* Not in the undo history either: every state undo can reach is looked at. */
		const seen: string[] = [];
		for (let i = 0; i < 3; i++) { ed.undo(); await wait(20); seen.push(String(cellOf(ed, "tr", 0, 0).text)); }
		expect({ text, anyUndoHasIt: seen.some((t) => t.includes("ZZZ")) }).toEqual({ text: "Hello worldZZZ", anyUndoHasIt: true });
	});
	it("REVIEW a local video whose frame the browser cannot grab lands 8 s later: the text typed meanwhile is kept", async () => {
		const { ed, root } = await open();
		const svc = ed.services as Record<string, unknown>;
		svc.pickFile = () => Promise.resolve(new File(["not a video"], "clip.mov", { type: "video/quicktime" }));
		svc.notify = () => undefined;
		click(root.querySelector('[data-role="add-video"]'));
		click(root.querySelector('[data-role="video-local"]'));
		await wait(20);
		await dblCell(root, ed, "tr", 0, 0);
		const block = editRoot(root) as HTMLElement;
		select(ed, block, 11, 11);
		for (const ch of "ZZZ") { typeAtCaret(ch); input(block); }
		await wait(8300);
		expect(ed.elements().some((e) => e.type === "video")).toBe(true);
		const now = editRoot(root);
		if (now) key(now, "Escape");
		await wait(50);
		expect(cellOf(ed, "tr", 0, 0).text).toBe("Hello worldZZZ");
	}, 15000);
});

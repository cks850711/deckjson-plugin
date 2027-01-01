// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { MediaStore } from "../../src/core/io/media-store";
import { EditorTab } from "../../src/shell/editor-tab";
import { asBuffer, deckOf, elementsOf, fileOf, text, V1, V2, video, videoBytes, videosByElement, videosIn, type Rec } from "../core/v01-helpers";
import { installFakeCanvas } from "../core/render-dom";
import { copyOut, pasteIn } from "../editor/clipboard-helpers";
import { click, role } from "../editor/format-helpers";
import { ManualTimers, MemCopies, MemFile, settle } from "./doc-rig";
import { Saying } from "./v01-rig";

// V01 with the real editor in the tab: what a person does to a deck that has videos, and what is in the file after
// saving. The tabs share one store of videos, as in the plugin.

installFakeCanvas();

const A = videoBytes(1);
const B = videoBytes(2, 7001);
const open: EditorTab[] = [];
let media = new MediaStore();
afterEach(() => {
	for (const tab of open.splice(0)) tab.close();
	document.body.replaceChildren();
	media = new MediaStore();
});

async function tabOn(bytes: Uint8Array) {
	const root = document.body.appendChild(document.createElement("div"));
	const file = new MemFile(asBuffer(bytes));
	const ui = new Saying();
	const notices: string[] = [];
	const picks: File[] = [];
	const services = { notify: (m: string) => void notices.push(m), pickFile: () => Promise.resolve(picks.shift() ?? null) };
	const tab = new EditorTab(
		root,
		{ lang: "zh-TW", idPrefix: `t${String(open.length)}`, isActive: () => true, readFile: file.read },
		{ settings: () => ({}), services },
		{ file, copies: new MemCopies(), media, path: () => "Notes/a.deck", timers: new ManualTimers(), ui, marker: () => undefined },
	);
	open.push(tab);
	await tab.open();
	await tab.settled;
	const ed = tab.editor;
	if (!ed) throw new Error("no editor");
	const press = async (r: string, within: Element = root) => {
		click(role(within, r));
		await settle(60);
	};
	const select = async (...ids: string[]) => {
		ed.setSelection(ids);
		await settle(0);
	};
	const remove = () => expect(ed.handleKey(new KeyboardEvent("keydown", { key: "Delete", cancelable: true }))).toBe(true);
	/** Saves, and gives what each video element of the file has. */
	const save = async () => {
		expect(await tab.save()).toBe("saved");
		return videosByElement(await deckFromBytes(file.bytes), file.bytes);
	};
	return { root, file, ui, notices, picks, tab, ed, press, select, remove, save };
}
type Tab = Awaited<ReturnType<typeof tabOn>>;
const deck = () => deckOf([video("v", V1), text("t")], [video("w", V2)]);
const two = () => fileOf(deck(), { [V1]: A, [V2]: B });
const move = (t: Tab) => void ((elementsOf(t.ed.deck).find((e) => e.id === "t") as Rec).x = 123);
const sizes = (found: Record<string, Uint8Array | null>) => Object.values(found).map((b) => b?.length ?? 0).sort();

describe("V01 in the editor", () => {
	it("V01 opened, changed, saved", async () => {
		const t = await tabOn(await two());
		move(t);
		expect(await t.save()).toEqual({ v: A, w: B });
		expect(t.ui.missing).toEqual([]);
	});

	it("V01 a video is deleted and brought back before saving", async () => {
		const t = await tabOn(await two());
		await t.select("v");
		t.remove();
		expect(elementsOf(t.ed.deck).map((e) => e.id)).not.toContain("v");
		t.ed.undo();
		move(t);
		expect(await t.save()).toEqual({ v: A, w: B });
	});

	it("V01 a video is deleted and saved: it is not in the file; brought back and saved, it is", async () => {
		const t = await tabOn(await two());
		await t.select("v");
		t.remove();
		expect(await t.save()).toEqual({ w: B });
		expect(videosIn(t.file.bytes)).toEqual({ [V2]: B });
		t.ed.undo();
		expect(await t.save()).toEqual({ v: A, w: B });
	});

	it("V01 a video is cut, the deck saved, and the video pasted", async () => {
		const t = await tabOn(await two());
		await t.select("v");
		const cut = copyOut(t.root, "cut").text;
		expect(cut.length).toBeLessThan(1000);
		expect(await t.save()).toEqual({ w: B });
		await pasteIn(t.root, cut);
		expect(sizes(await t.save())).toEqual([A.length, B.length]);
	});

	it("V01 a page with a video is duplicated and the first one deleted", async () => {
		const t = await tabOn(await two());
		await t.press("page-duplicate");
		await t.press("page-delete");
		expect(await t.save()).toEqual({ v: A, w: B });
	});

	it("V01 a video is pasted into another open deck, and the one it came from is closed", async () => {
		const t = await tabOn(await two());
		const other = await tabOn(await fileOf(deckOf([text("t")]), {}));
		await t.select("v");
		const copied = copyOut(t.root).text;
		t.tab.close();
		await pasteIn(other.root, copied);
		expect(Object.values(await other.save())).toEqual([A]);
		expect(other.ui.missing).toEqual([]);
	});

	it("V01 a video from a program that has another store is pasted: it is told, and the deck is saved and opens", async () => {
		const t = await tabOn(await fileOf(deckOf([text("t")]), {}));
		await pasteIn(t.root, JSON.stringify({ format: "deckjson-elements", elements: [video("x", V1)] }));
		expect(Object.values(await t.save())).toEqual([null]);
		move(t);
		await t.save();
		expect(t.ui.missing).toEqual([1]);
		expect((await tabOn(new Uint8Array(t.file.bytes))).ui.missing).toEqual([1]);
	});

	it("V01 a deck with a video is merged in, also one that has the same name for another video", async () => {
		const t = await tabOn(await two());
		t.picks.push(new File([(await fileOf(deckOf([video("m", V1)]), { [V1]: B })) as BlobPart], "other.deck"));
		await t.press("merge-deck");
		await settle(60);
		expect(t.notices).toHaveLength(1);
		expect(await t.save()).toEqual({ v: A, w: B, m: B });
	});

	it("V01 the JSON of a page and of the whole deck shows the name only, and applying it keeps the video", async () => {
		const t = await tabOn(await two());
		await t.press("page-json-open");
		const area = role<HTMLTextAreaElement>(t.root, "page-json-area") as HTMLTextAreaElement;
		expect(area.value).toContain(`"media": "${V1}"`);
		area.value = area.value.replace('"x": 40', '"x": 41');
		area.dispatchEvent(new Event("input", { bubbles: true }));
		await t.press("page-json-apply");
		expect(elementsOf(t.ed.deck)[0]?.x).toBe(41);
		expect(await t.save()).toEqual({ v: A, w: B });

		const { loadDeckText } = await import("../../src/editor/json-apply");
		const { maskedJson } = await import("../../src/core/model/json-assets");
		const whole = maskedJson(t.ed.deck);
		expect(whole.length).toBeLessThan(6000);
		expect(await loadDeckText(t.ed, whole.replace('"x": 41', '"x": 42'))).toBe(true);
		expect(await t.save()).toEqual({ v: A, w: B });
	});

	it("V01 a deck whose video is gone opens, says so once, and can be changed and saved again and again", async () => {
		const t = await tabOn(await fileOf(deck(), { [V2]: B }));
		expect(t.ui.missing).toEqual([1]);
		move(t);
		expect(await t.save()).toEqual({ v: null, w: B });
		await t.select("t");
		t.remove();
		expect(await t.save()).toEqual({ v: null, w: B });
		expect(t.ui.missing).toEqual([1]);
		expect(t.ui.failures).toEqual([]);
	});

	it("V01 a video as it has been inserted until now, without content, is nothing to tell about", async () => {
		const t = await tabOn(await fileOf(deckOf([video("old"), text("t")]), {}));
		move(t);
		await t.save();
		expect(t.ui.missing).toEqual([]);
	});

	it("V01 nothing of a video is read while typing and comparing", async () => {
		const t = await tabOn(await two());
		let reads = 0;
		for (const name of [V1, V2]) {
			const blob = media.get(name) as Blob;
			const real = blob.arrayBuffer.bind(blob);
			blob.arrayBuffer = () => (reads++, real());
		}
		for (let i = 0; i < 5; i++) {
			move(t);
			t.root.dispatchEvent(new Event("input", { bubbles: true }));
			expect(t.tab.hasUnsaved).toBe(true);
			t.tab.currentDeck();
		}
		expect(reads).toBe(0);
		await t.save();
		expect(reads).toBe(2);
	});
});

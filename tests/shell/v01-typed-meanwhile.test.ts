// @vitest-environment happy-dom
import { afterEach, expect, it } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { MediaStore } from "../../src/core/io/media-store";
import type { DocDeps } from "../../src/shell/deck-doc";
import { EditorTab } from "../../src/shell/editor-tab";
import { FolderCopyStore } from "../../src/shell/working-copy";
import { asBuffer, deckOf, elementsOf, fileOf, text, V1, video, videoBytes, type Rec } from "../core/v01-helpers";
import { installFakeCanvas } from "../core/render-dom";
import { CopyFolder } from "./copy-folder";
import { ManualTimers, MemFile, settle } from "./doc-rig";
import { Saying } from "./v01-rig";

installFakeCanvas();
const A = videoBytes(1);
const SAME = "aaaaaaaaaaaaaaaa.mp4"; // the same film in another deck, under the name another program gave it
const open: EditorTab[] = [];
afterEach(() => {
	for (const tab of open.splice(0)) tab.close();
	document.body.replaceChildren();
});

/** The deck file lacks its video, and the copy is only there for that (saved). The tab is open, and the video of the
 *  copy is still being looked for when the person moves the text. */
async function typedMeanwhile(otherDeckHasIt: boolean, savedToo = false) {
	const media = new MediaStore();
	if (otherDeckHasIt) await media.put(SAME, A);
	const copies = new FolderCopyStore(new CopyFolder(), "rec");
	const bytes = await fileOf(deckOf([video("v", V1), text("t")]), {});
	const keep = { videos: [{ name: V1, blob: new Blob([A as BlobPart]) }], failed: () => undefined };
	await copies.write({ path: "a.deck", savedAt: 1, baseHash: "h", bytes: asBuffer(bytes), saved: true }, undefined, keep);
	let go: () => void = () => undefined;
	const gate = new Promise<void>((r) => (go = r));
	const real = copies.video.bind(copies);
	copies.video = async (...a) => (await gate, real(...a)); // a long film takes a while
	const file = new MemFile(asBuffer(bytes));
	const ui = new Saying();
	const deps: Omit<DocDeps, "editor"> = { file, copies, media, path: () => "a.deck", timers: new ManualTimers(), ui, marker: () => undefined };
	const tab = new EditorTab(document.body.appendChild(document.createElement("div")), { lang: "zh-TW", idPrefix: `t${String(open.length)}`, isActive: () => true, readFile: file.read }, { settings: () => ({}), services: {} }, deps);
	open.push(tab);
	await tab.open();
	await settle(20);
	const x = () => elementsOf(tab.currentDeck()).find((e) => e.id === "t")?.x;
	(elementsOf(tab.editor?.deck).find((e) => e.id === "t") as Rec).x = 123;
	expect(ui.restoreAsked).toEqual([]);
	expect(x()).toBe(123);
	if (savedToo) expect(await tab.save()).toBe("saved");
	go();
	await tab.settled;
	await settle(20);
	const after = x();
	await tab.save();
	const inFile = elementsOf(await deckFromBytes(file.bytes)).find((e) => e.id === "t")?.x;
	return { after, inFile, asked: ui.overwriteAsked };
}

it("V01 RV-8 control: the film has the same name here", async () => {
	expect(await typedMeanwhile(false)).toEqual({ after: 123, inFile: 123, asked: 0 });
});
it("V01 RV-8a what was changed while the film was looked for is still in the tab", async () => {
	expect(await typedMeanwhile(true)).toEqual({ after: 123, inFile: 123, asked: 0 });
});
it("V01 RV-8b and when it was saved meanwhile, it is still in the file", async () => {
	expect(await typedMeanwhile(true, true)).toEqual({ after: 123, inFile: 123, asked: 0 });
});

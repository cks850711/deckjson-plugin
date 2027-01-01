import { afterEach, describe, expect, it, vi } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { deckOf, fileOf, text, V1, video, videoBytes, videosByElement, type Rec } from "../core/v01-helpers";
import { Say } from "./doc-rig";
import { Plugin, videoFilesIn } from "./v01-rig";

const A = videoBytes(1);
const B = videoBytes(2, 7001);
const whole = (got: Record<string, Uint8Array | null>, want: Uint8Array) => got.new?.length === want.length && got.new.every((x, i) => x === want[i]);
afterEach(() => void vi.restoreAllMocks());
type Tab = Awaited<ReturnType<Plugin["open"]>>;
const els = (tab: Tab) => (tab.editor.deck.pages as { elements: Rec[] }[])[0]?.elements as Rec[];
const inFile = async (tab: { file: { bytes: ArrayBuffer } }) => videosByElement(await deckFromBytes(tab.file.bytes), tab.file.bytes);

/** a.deck has unsaved video B, only in recovery/, and it cannot be read after the restart. b.deck has no video. */
async function setup() {
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	const p = new Plugin();
	p.file("a.deck", await fileOf(deckOf([text("t")]), {}));
	p.file("b.deck", await fileOf(deckOf([text("t")]), {}));
	const first = await p.open("a.deck");
	els(first).push(video("new", await p.media.add(B, "mp4")));
	await first.look();
	p.restart();
	p.folder.refuse = ".mp4";
	return p;
}
const move = (from: Tab, to: Tab) => {
	const v = els(from).find((e) => e.id === "new") as Rec;
	from.remove("new");
	els(to).push(structuredClone(v));
};

describe("V01 RV-6 a video that cannot be read is pasted into another deck, which is saved before its first copy is written", () => {
	for (const wait of [false, true]) {
		it(`V01 RV-6 moved from a to b, both saved${wait ? " (control: b's copy was written first)" : " at once"}`, async () => {
			const p = await setup();
			const a = await p.open("a.deck");
			const b = await p.open("b.deck");
			move(a, b);
			if (wait) await b.look();
			expect(await b.doc.save()).toBe("saved");
			await b.doc.idle();
			expect(b.ui.unread.at(-1)).toEqual([["new.mp4"], true]); // "nothing was deleted; save again later"
			await a.type("moved out");
			expect(await a.doc.save()).toBe("saved");
			await a.doc.idle();
			await a.doc.shutdown();
			await b.doc.shutdown();
			p.folder.refuse = null;
			p.restart();
			const a2 = await p.open("a.deck");
			await a2.doc.idle();
			const b2 = await p.open("b.deck");
			await b2.doc.save();
			expect({ inB: whole(await inFile(b2), B), inRecovery: videoFilesIn(p.folder).length }).toEqual({ inB: true, inRecovery: 0 });
		});
	}
	it("V01 RV-6c the same in a second tab of b, which never writes a copy", async () => {
		const p = await setup();
		const a = await p.open("a.deck");
		const b = await p.open("b.deck");
		const second = await p.open("b.deck");
		second.doc.begin(await second.file.read(), true);
		move(a, second);
		await second.look();
		expect(await second.doc.save()).toBe("saved");
		await second.doc.idle();
		expect(second.ui.unread.at(-1)).toEqual([["new.mp4"], true]);
		await a.type("moved out");
		await a.doc.save();
		for (const t of [second, b, a]) await t.doc.shutdown();
		p.folder.refuse = null;
		p.restart();
		await (await p.open("a.deck")).doc.idle();
		const b2 = await p.open("b.deck");
		await b2.doc.save();
		expect({ inB: whole(await inFile(b2), B), inRecovery: videoFilesIn(p.folder).length }).toEqual({ inB: true, inRecovery: 0 });
	});
	it("V01 RV-6b only copied: a is saved with it, b never gets it", async () => {
		const p = await setup();
		const a = await p.open("a.deck");
		const b = await p.open("b.deck");
		els(b).push(structuredClone(els(a).find((e) => e.id === "new") as Rec));
		expect(await b.doc.save()).toBe("saved");
		await b.doc.idle();
		await b.doc.shutdown();
		p.folder.refuse = null;
		expect(await a.doc.save()).toBe("saved");
		await a.doc.idle();
		p.restart();
		const b2 = await p.open("b.deck");
		await b2.type("x");
		await b2.doc.save();
		expect(whole(await inFile(b2), B), "b.deck has the video").toBe(true);
	});
});

it("V01 RV-7 stopped between the save and the copy for its video; numbered name; the person does not want the old copy back", async () => {
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	const p = new Plugin();
	p.file("a.deck", await fileOf(deckOf([video("v", V1), text("t")]), { [V1]: A }));
	p.file("b.deck", await fileOf(deckOf([text("t")]), {}));
	await p.open("a.deck");
	const b = await p.open("b.deck");
	els(b).push(video("new", await p.media.put(V1, B)));
	await b.look();
	p.restart();
	p.folder.refuse = ".mp4";
	const b1 = await p.open("b.deck");
	p.folder.stopAt(0, "before");
	expect(await b1.doc.save()).toBe("saved");
	await b1.doc.idle();
	p.folder.refuse = null;
	p.restart();
	const no = vi.spyOn(Say.prototype, "askRestore").mockResolvedValue(false);
	await (await p.open("b.deck")).doc.shutdown();
	no.mockRestore();
	p.restart();
	const b2 = await p.open("b.deck");
	await b2.doc.save();
	expect(whole(await inFile(b2), B), "b.deck has the video").toBe(true);
});

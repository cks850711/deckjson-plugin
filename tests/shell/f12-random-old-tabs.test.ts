import { expect, it } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { FolderCopyStore, listCopies } from "../../src/shell/working-copy";
import { CopyFolder } from "./copy-folder";
import { COPY_MS, LOOK_MS, deckWith, edit, rig, settle } from "./doc-rig";

// F12 with decks that are deleted while their tab stays open, and others renamed to their paths. F12_SEEDS=300 runs
// more of it than fits into every run of the tests.
const SEEDS = Number(process.env.F12_SEEDS ?? 25);

function rng(seed: number) {
	let s = seed >>> 0;
	return (n: number) => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0), Math.floor((s / 4294967296) * n));
}
const textIn = (deck: unknown) => (deck as { pages: { elements: { text: string }[] }[] }).pages[0]?.elements[0]?.text;

/** Every call takes a while now and then, as a disk does. */
class SlowFolder extends CopyFolder {
	constructor(private readonly r: (n: number) => number) {
		super();
	}
	override async exists(path: string): Promise<boolean> {
		if (this.r(30) === 0) await settle(0);
		return super.exists(path);
	}
	override async writeBinary(path: string, data: ArrayBuffer): Promise<void> {
		if (this.r(4) === 0) await settle(1);
		return super.writeBinary(path, data);
	}
}

interface Entry { path: string; file: boolean; saved: string; now: string; tab: Awaited<ReturnType<typeof rig>> | null }

async function world(seed: number) {
	const r = rng(seed);
	const folder = new SlowFolder(r);
	const all: Entry[] = [];
	const free = (path: string) => !all.some((d) => d.file && d.path === path);
	const store = new FolderCopyStore(folder, "rec", () => 7, { free });
	const names = ["p.deck", "q.deck", "p (1).deck", "q (1).deck", "p (1) (1).deck"];
	let count = 0;
	const note = (d: Entry) => `seed ${String(seed)}, ${d.path}, ${d.now}`;
	const open = async (d: Entry) => {
		const t = (d.tab = await rig(deckWith(d.saved)));
		t.deps.copies = store;
		t.deps.path = () => d.path;
		const got = await t.doc.offer();
		expect(got ? textIn(got.deck) : d.saved, note(d)).toBe(d.now);
		if (!got) return;
		t.editor.deck = got.deck as never;
		t.doc.restored({ ...got, baseHash: t.doc.knownDiskHash });
	};
	const create = async (path: string) => {
		const text = `s${String(count++)}`;
		const d: Entry = { path, file: true, saved: text, now: text, tab: null };
		all.push(d);
		await open(d);
	};
	const type = (d: Entry, text: string) => {
		if (!d.tab) return;
		d.now = text;
		edit(d.tab, text);
		d.tab.doc.changed();
		d.tab.timers.run(LOOK_MS);
		if (r(3)) d.tab.timers.run(COPY_MS);
	};
	const act = async () => {
		const files = all.filter((d) => d.file);
		const any = all[r(all.length)] as Entry;
		const d = files[r(files.length)] ?? any;
		const what = r(12);
		if (files.length < 2) await create(`new${String(count)}.deck`);
		else if (what < 4) type(any, `t${String(count++)}`);
		else if (what === 4) type(any, any.saved);
		else if (what === 5 && d.tab) {
			await d.tab.doc.save();
			d.saved = d.now;
		} else if (what < 9) {
			const to = names[r(names.length)] as string;
			if (!free(to)) return;
			const from = d.path;
			d.path = to;
			void store.move(from, to, free, () => false);
		} else if (what === 9) d.file = false;
		else if (d.tab) {
			const old = any.tab ? any : d;
			const giveUp = !old.file && r(2) === 0;
			if (giveUp) await old.tab?.doc.discard();
			if (giveUp) old.now = old.saved;
			await old.tab?.doc.shutdown();
			old.tab = null;
		} else await open(d);
		if (r(2)) await settle(0);
	};
	for (const name of names.slice(0, 3)) await create(name);
	return { folder, store, all, act, note };
}

it("F12 decks are deleted, renamed to each other's paths, closed and opened in any order: no edits are lost or offered to another deck", async () => {
	for (let seed = 1; seed <= SEEDS; seed++) {
		const w = await world(seed);
		for (let i = 0; i < 60; i++) await w.act();
		for (const d of w.all) await d.tab?.doc.shutdown();
		await w.store.read("x"); // the moves are over
		const kept = new Map<string, unknown>();
		for (const { path } of await listCopies(w.folder, "rec")) kept.set(path, textIn(await deckFromBytes((await w.store.read(path))?.bytes as ArrayBuffer)));
		const unsaved = w.all.filter((d) => d.now !== d.saved);
		for (const d of unsaved) if (d.file) expect(kept.get(d.path), w.note(d)).toBe(d.now);
		expect([...kept.values()].sort(), `seed ${String(seed)}`).toEqual(unsaved.map((d) => d.now).sort());
		expect(w.folder.files.size).toBe(kept.size * 2);
	}
}, 300000);

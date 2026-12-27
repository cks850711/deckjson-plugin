import { expect, it } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { FolderCopyStore, listCopies } from "../../src/shell/working-copy";
import { CopyFolder } from "./copy-folder";
import { textIn } from "./copy-world";
import { COPY_MS, LOOK_MS, deckWith, edit, rig, settle } from "./doc-rig";

// F14 at random: decks are deleted while their tabs stay open, other programs put files at their paths, and everything
// that has a file is renamed, opened and closed. F14_SEEDS=300 runs more of it than fits into every run of the tests.
const SEEDS = Number(process.env.F14_SEEDS ?? 25);

function rng(seed: number) {
	let s = seed >>> 0;
	return (n: number) => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0), Math.floor((s / 4294967296) * n));
}

/** Now and then a call takes a while, as on a disk. */
class SlowFolder extends CopyFolder {
	constructor(private readonly r: (n: number) => number) {
		super();
	}
	override async writeBinary(path: string, data: ArrayBuffer): Promise<void> {
		if (this.r(4) === 0) await settle(1);
		return super.writeBinary(path, data);
	}
}

interface Entry { path: string; file: boolean; renamed: boolean; saved: string; now: string; tab: Awaited<ReturnType<typeof rig>> | null }

function world(seed: number) {
	const r = rng(seed * 7919);
	const folder = new SlowFolder(r);
	const all: Entry[] = [];
	const free = (path: string) => !all.some((d) => d.file && d.path === path);
	const store = new FolderCopyStore(folder, "rec", () => 7, { free });
	const names = ["p.deck", "q.deck", "r.deck", "p (1).deck", "q (1).deck", "p (1) (1).deck"];
	const count = { texts: 0, replaced: 0 };
	const log: string[] = [];
	const text = (kind: string) => `${kind}${String(count.texts++)}`;
	/** The tab of a deleted deck that says this path; opening the path would go to that tab (F08). */
	const old = (path: string) => all.find((d) => !d.file && d.tab && d.path === path);
	const create = (path: string) => {
		const saved = text("s");
		if (old(path)) count.replaced++;
		log.push(`create ${path} ${saved}`);
		all.push({ path, file: true, renamed: false, saved, now: saved, tab: null });
	};
	const open = async (d: Entry) => {
		log.push(`open ${d.path} ${d.now}`);
		const t = (d.tab = await rig(deckWith(d.saved)));
		t.deps.copies = store;
		t.deps.path = () => d.path;
		const got = await t.doc.offer();
		expect(got ? textIn(got.deck) : d.saved, `seed ${String(seed)}\n${log.join("\n")}`).toBe(d.now);
		if (!got) return;
		t.editor.deck = got.deck as never;
		t.doc.restored({ ...got, baseHash: t.doc.knownDiskHash });
	};
	const type = (d: Entry) => {
		if (!d.tab) return;
		d.now = text("t");
		log.push(`type ${d.path} ${d.now}`);
		edit(d.tab, d.now);
		d.tab.doc.changed();
		d.tab.timers.run(LOOK_MS);
		if (r(3)) d.tab.timers.run(COPY_MS);
	};
	const close = async (d: Entry) => {
		log.push(`close ${d.path} ${d.now}`);
		/* The copy of a closed tab whose deck is gone would be offered to the next file at its path, and rightly so:
		   mostly that is the same deck again. Here it could not be told from a mistake. */
		if (!d.file) {
			await d.tab?.doc.discard();
			d.now = d.saved;
		}
		await d.tab?.doc.shutdown();
		d.tab = null;
	};
	const act = async () => {
		const files = all.filter((d) => d.file);
		const any = all[r(all.length)] as Entry;
		const d = files[r(files.length)] ?? any;
		const what = r(12);
		const to = names[r(names.length)] as string;
		if (files.length < 3 || what === 0) {
			const at = r(2) ? all.find((e) => !e.file && e.tab)?.path ?? to : to;
			if (free(at)) create(at);
		} else if (what < 5) type(any);
		else if (what < 8 && free(to)) {
			log.push(`rename ${d.path} ${to}`);
			const from = d.path;
			d.path = to;
			d.renamed = true;
			void store.move(from, to, free, () => false);
		} else if (what === 8 && d.tab) {
			log.push(`delete ${d.path}`);
			d.file = false;
		} else if (what === 9 && any.tab) await close(any);
		else if (what > 9 && !d.tab && !old(d.path)) await open(d);
		if (r(2)) await settle(0);
	};
	return { folder, store, all, act, create, names, count, log };
}

it("F14 files come to the paths of deleted decks and are renamed, in any order: every copy stays with its own deck", async () => {
	let replaced = 0;
	for (let seed = 1; seed <= SEEDS; seed++) {
		const w = world(seed);
		for (const name of w.names.slice(0, 3)) w.create(name);
		for (let i = 0; i < 80; i++) await w.act();
		for (const d of w.all) await d.tab?.doc.shutdown();
		await w.store.read("x"); // the moves are over
		const kept: [string, unknown][] = [];
		for (const { path } of await listCopies(w.folder, "rec")) kept.push([path, textIn(await deckFromBytes((await w.store.read(path))?.bytes as ArrayBuffer))]);
		const unsaved = w.all.filter((d) => d.now !== d.saved);
		const note = `seed ${String(seed)}\n${w.log.join("\n")}`;
		expect(kept.map(([, text]) => text).sort(), note).toEqual(unsaved.map((d) => d.now).sort());
		/* A file has its own edits under its name, and one that was renamed has no others there. (Where another program
		   puts a file, the copy of a deck that is gone can be lying already.) */
		for (const d of w.all) {
			const there = kept.find(([path]) => d.file && path === d.path)?.[1];
			if (d.file && (d.now !== d.saved || (d.renamed && there !== undefined))) expect(there, note).toBe(d.now);
		}
		expect(w.folder.files.size, note).toBe(kept.length * 2);
		replaced += w.count.replaced;
	}
	expect(replaced).toBeGreaterThan(SEEDS / 2);
}, 300000);

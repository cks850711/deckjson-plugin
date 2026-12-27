import { expect, it } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { followRenames } from "../../src/shell/follow-renames";
import { FolderCopyStore, listCopies } from "../../src/shell/working-copy";
import { CopyFolder, type Cut } from "./copy-folder";
import { COPY_MS, LOOK_MS, bytesOf, deckWith, edit, rig, settle } from "./doc-rig";

function rng(seed: number) {
	let s = seed >>> 0;
	return (n: number) => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0), Math.floor((s / 4294967296) * n));
}
/** Every call takes a random while, as a disk does. */
function slow(folder: CopyFolder, r: (n: number) => number): CopyFolder {
	return new Proxy(folder, {
		get(t, k) {
			const v = Reflect.get(t, k, t) as unknown;
			if (typeof v !== "function") return v;
			const fn = v.bind(t) as (...a: unknown[]) => unknown;
			if (["stopAt", "restart", "copy"].includes(String(k))) return fn;
			return async (...a: unknown[]) => {
				const w = r(4);
				if (w === 1) await settle(0);
				if (w === 2) await settle(1);
				return fn(...a);
			};
		},
	});
}
const textIn = (d: unknown) => (d as { pages: { elements: { text: string }[] }[] }).pages[0]?.elements[0]?.text;

async function world(seed: number, n: number) {
	const r = rng(seed);
	const folder = new CopyFolder();
	const store = new FolderCopyStore(slow(folder, r), "rec");
	interface F { path: string }
	const files: F[] = Array.from({ length: n }, (_, i) => ({ path: `D${String(i % 2)}/f${String(i)}.deck` }));
	const listeners: ((f: F, o: string) => void)[] = [];
	followRenames({ app: { vault: { on: (_: string, fn: never) => (listeners.push(fn), {}), getAbstractFileByPath: (p: string) => files.find((f) => f.path === p) ?? null } }, registerEvent: () => undefined } as never, store);
	const mv = (f: F, to: string) => {
		const old = f.path;
		f.path = to;
		for (const l of listeners) l(f, old);
	};
	const open = async (f: F, saved: string) => {
		const t = await rig(deckWith(saved));
		t.deps.copies = store;
		t.deps.path = () => f.path;
		t.ui.restoreAnswer = true;
		return t;
	};
	const decks = await Promise.all(files.map(async (f, i) => ({ f, saved: `s${String(i)}`, now: `s${String(i)}`, tab: await open(f, `s${String(i)}`) })));
	let count = 0;
	const act = async () => {
		const d = decks[r(n)]!;
		const what = r(9);
		if (what <= 2) {
			d.now = `t${String(count++)}`;
			edit(d.tab, d.now);
			d.tab.doc.changed();
			d.tab.timers.run(LOOK_MS);
			if (r(3)) d.tab.timers.run(COPY_MS);
		} else if (what === 3) {
			d.now = d.saved;
			edit(d.tab, d.now);
			d.tab.doc.changed();
			d.tab.timers.run(LOOK_MS);
		} else if (what === 4) {
			await d.tab.doc.save();
			d.saved = d.now;
		} else if (what === 5) {
			const e = decks[r(n)]!;
			if (e !== d) {
				const [a, b] = [d.f.path, e.f.path];
				mv(d.f, `tmp${String(count++)}.deck`);
				if (r(2)) await settle(0);
				mv(e.f, a);
				if (r(2)) await settle(0);
				mv(d.f, b);
			}
		} else if (what === 6) {
			const from = d.f.path.split("/")[0]!;
			const to = `N${String(count++)}`;
			for (const x of files) if (x.path.startsWith(`${from}/`)) mv(x, to + x.path.slice(from.length));
		} else if (what === 7) mv(d.f, `D${String(r(3))}/r${String(count++)}.deck`);
		else {
			await d.tab.doc.shutdown();
			const t = await open(d.f, d.saved);
			const got = await t.doc.offer();
			expect(textIn(got?.deck ?? deckWith(d.saved)), `seed ${String(seed)}`).toBe(d.now);
			if (got) {
				t.editor.deck = got.deck as never;
				t.doc.restored({ ...got, baseHash: t.doc.knownDiskHash });
			}
			d.tab = t;
		}
		if (r(2)) await settle(0);
	};
	return { r, folder, store, decks, act };
}

it("F12 renames, swaps, folders, saves and reopens in any order: every copy is the last edit, none is left over", async () => {
	for (let seed = 1; seed <= Number(process.env.F12_SEEDS ?? 8); seed++) {
		const w = await world(seed, 3);
		for (let i = 0; i < 40; i++) await w.act();
		for (const d of w.decks) await d.tab.doc.shutdown();
		await w.store.read("x");
		const dirty = w.decks.filter((d) => d.now !== d.saved);
		for (const d of dirty) {
			const c = await w.store.read(d.f.path);
			expect(c && textIn(await deckFromBytes(c.bytes)), `seed ${String(seed)}`).toBe(d.now);
		}
		expect((await listCopies(w.folder, "rec")).map((c) => c.path).sort(), `seed ${String(seed)}`).toEqual(dirty.map((d) => d.f.path).sort());
		expect(w.folder.files.size).toBe(dirty.length * 2);
	}
}, 300000);

it("F12 the app dies at any step of a swap or a chain of renames: every deck's edits are still whole somewhere", async () => {
	const three = await Promise.all(["one", "two", "three"].map((t) => bytesOf(deckWith(t))));
	const P = ["a.deck", "b.deck", "c.deck"];
	const plans: [string, string][][] = [
		[["a.deck", "t.deck"], ["b.deck", "a.deck"], ["t.deck", "b.deck"]],
		[["a.deck", "x.deck"], ["x.deck", "y.deck"], ["y.deck", "a.deck"]],
		[["a.deck", "b.deck"], ["b.deck", "c.deck"]], // onto copies of deleted decks
	];
	let tried = 0;
	for (const plan of plans) for (const how of ["before", "half", "after"] as Cut[]) for (let step = 0; ; step++) {
		const folder = new CopyFolder();
		const store = new FolderCopyStore(folder, "rec");
		for (let i = 0; i < 3; i++) await store.write({ path: P[i]!, savedAt: i, baseHash: "h", bytes: three[i]! });
		folder.stopAt(step, how);
		await Promise.all(plan.map(([a, b]) => store.move(a, b, () => true).catch(() => undefined)));
		if (!folder.stopped) break;
		folder.restart();
		tried++;
		const again = new FolderCopyStore(folder, "rec");
		const seen = new Set<unknown>();
		for (const { path } of await listCopies(folder, "rec")) { const c = await again.read(path); if (c) seen.add(textIn(await deckFromBytes(c.bytes))); }
		expect(seen, `${JSON.stringify(plan)} ${how} ${String(step)}`).toEqual(new Set(["one", "two", "three"]));
	}
	console.log("cuts tried", tried);
}, 120000);

it("F12 one write fails (the app goes on) anywhere in a swap: every deck's edits are still whole somewhere", async () => {
	const two = await Promise.all(["one", "two"].map((t) => bytesOf(deckWith(t))));
	const lost: string[] = [];
	for (const how of ["before", "half", "after"] as Cut[]) for (let step = 0; ; step++) {
		const folder = new CopyFolder();
		const store = new FolderCopyStore(folder, "rec");
		await store.write({ path: "a.deck", savedAt: 1, baseHash: "h", bytes: two[0]! });
		await store.write({ path: "b.deck", savedAt: 2, baseHash: "h", bytes: two[1]! });
		folder.stopAt(step, how, false);
		await Promise.all([["a.deck", "t.deck"], ["b.deck", "a.deck"], ["t.deck", "b.deck"]].map(([a, b]) => store.move(a!, b!, () => true).catch(() => undefined)));
		if (!folder.stopped) break;
		folder.restart();
		const seen = new Set<unknown>();
		for (const [k, v] of folder.files) if (k.endsWith(".deck")) seen.add(textIn(await deckFromBytes(v as ArrayBuffer).catch(() => ({ pages: [] }))));
		if (!seen.has("one") || !seen.has("two")) lost.push(`${how} ${String(step)}`);
	}
	expect(lost).toEqual([]);
}, 120000);

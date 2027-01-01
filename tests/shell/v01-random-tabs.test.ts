import { afterEach, expect, it, vi } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { deckOf, elementsOf, fileOf, text, V1, video, videoBytes, videosByElement, type Rec } from "../core/v01-helpers";
import { Say, settle } from "./doc-rig";
import { Plugin } from "./v01-rig";

// V01: what the other random test does not meet. Videos are cut and pasted between decks that are saved at once, a deck
// has a second tab, two open decks have one film under different names, and the person types and saves while a tab that
// was just opened still looks for its videos. Every video stays somewhere, none is taken for another, and what was typed
// is only ever replaced by an answer of the person.

afterEach(() => void vi.restoreAllMocks());
type Tab = Awaited<ReturnType<Plugin["open"]>>;
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
const PATHS = ["a.deck", "b.deck", "c.deck"];
/** The film of a.deck has this name in c.deck. */
const FOREIGN = "aaaaaaaaaaaaaaaa.mp4";
const list = (deck: unknown): Rec[] => (deck as { pages: { elements: Rec[] }[] }).pages[0]?.elements ?? [];
const words = (deck: unknown): { text: string } => (list(deck).find((e) => e.type === "text")?.paras as { runs: { text: string }[] }[])[0]?.runs[0] as { text: string };

class World {
	readonly p = new Plugin();
	readonly truth = new Map<string, Uint8Array>();
	readonly tabs = new Map<string, Tab>();
	readonly seen = { cut: 0, second: 0, typed: 0, lacking: 0 };
	private x: number;
	private n = 0;
	constructor(readonly seed: number) {
		this.x = Math.imul(seed, 2654435761) >>> 0;
	}
	rnd(n: number): number {
		this.x = (Math.imul(this.x, 1103515245) + 12345) >>> 0;
		return (this.x >>> 8) % n;
	}
	async start(): Promise<void> {
		const films = [videoBytes(this.seed * 10, 900), videoBytes(this.seed * 10 + 1, 900)];
		for (const [i, path] of PATHS.entries()) {
			const film = films[i % 2] as Uint8Array;
			const name = i === 2 ? FOREIGN : V1;
			this.truth.set(`v${String(i)}`, film);
			this.p.file(path, await fileOf(deckOf([video(`v${String(i)}`, name), text("t")]), { [name]: film }));
		}
	}
	/** Opens a tab; now and then its videos take a while, and there is typing, perhaps a save, before they are found. */
	async tab(path: string): Promise<Tab> {
		const there = this.tabs.get(path);
		if (there) return there;
		let typed = "";
		let go: () => void = () => undefined;
		const gate = new Promise<void>((done) => (go = done));
		const copies = this.p.copies;
		const real = copies.video.bind(copies);
		const t = await this.p.open(path, false, this.rnd(2) ? undefined : async ({ editor, doc }) => {
			copies.video = async (...a) => (await gate, real(...a));
			await settle(0);
			words(editor.deck).text = typed = `m${String(this.n++)}`;
			if (this.rnd(2)) await doc.save();
			go();
		});
		copies.video = real;
		t.ui.overwriteAnswer = true;
		if (typed && !t.restored) {
			this.seen.typed++;
			expect(t.textNow(), `${String(this.seed)} typed into ${path}`).toBe(typed);
		}
		this.tabs.set(path, t);
		return t;
	}
	private async saveNow(t: Tab): Promise<void> {
		await t.doc.save();
		await t.doc.idle();
	}
	private async insert(t: Tab): Promise<void> {
		const id = `n${String(this.n++)}`;
		const film = videoBytes(this.seed * 100 + this.n, 500 + this.n);
		this.truth.set(id, film);
		list(t.editor.deck).push(video(id, await this.p.media.add(film, "mp4")));
		await t.look();
	}
	/** Cut or copied from one deck into another one, which is saved before it has a working copy, or looked at. */
	private async paste(from: Tab, to: Tab): Promise<void> {
		const v = list(from.editor.deck).find((e) => e.type === "video");
		if (!v) return;
		const id = `n${String(this.n++)}`;
		this.truth.set(id, this.truth.get(String(v.id)) as Uint8Array);
		list(to.editor.deck).push({ ...structuredClone(v), id });
		const cut = this.rnd(2) === 0;
		if (cut) from.remove(String(v.id));
		this.seen.cut++;
		if (this.rnd(3)) await this.saveNow(to);
		else await to.look();
		if (cut) await (this.rnd(2) ? this.saveNow(from) : from.look());
	}
	/** A second tab of the deck gets a video and is saved and closed; the vault tells the first one. */
	private async second(path: string, from: Tab): Promise<void> {
		const first = this.tabs.get(path);
		const t = await this.p.open(path, true);
		this.seen.second++;
		await this.paste(from, t);
		await this.saveNow(t);
		if (this.rnd(2)) {
			words(t.editor.deck).text = `w${String(this.n++)}`;
			await this.saveNow(t);
		}
		await t.doc.shutdown();
		if (first && (await first.doc.externalChange()) === "reload") {
			await first.doc.shutdown();
			this.tabs.delete(path);
			await this.tab(path);
		}
	}
	async step(): Promise<void> {
		const path = PATHS[this.rnd(3)] ?? "";
		const other = PATHS[this.rnd(3)] ?? "";
		const t = await this.tab(path);
		const op = this.rnd(11);
		if (op === 0) await this.insert(t);
		else if (op < 4) await this.paste(await this.tab(other), t);
		else if (op === 4 && other !== path) await this.second(path, await this.tab(other));
		else if (op === 5 || op === 6) {
			this.p.restart();
			this.tabs.clear();
		} else if (op === 7) {
			if (this.rnd(3) === 0) await t.doc.discard();
			await t.doc.shutdown();
			this.tabs.delete(path);
		} else if (op === 8) await t.type(`s${String(this.rnd(99))}`);
		else if (op === 9) this.p.folder.refuse = this.rnd(3) ? ".mp4" : null;
		else await this.saveNow(t);
	}
	async everywhere(): Promise<Uint8Array[]> {
		const all: Uint8Array[] = [...this.p.folder.files.values()].filter((v): v is ArrayBuffer => typeof v !== "string").map((v) => new Uint8Array(v));
		for (const f of this.p.files.values()) for (const v of Object.values(videosByElement(await deckFromBytes(f.bytes), f.bytes))) if (v) all.push(v);
		return all;
	}
	async check(at: string): Promise<void> {
		const all = await this.everywhere();
		const here = (id: string, got: Uint8Array | null, where: string) => {
			const want = this.truth.get(id) as Uint8Array;
			if (got) return expect(same(got, want), `${where} ${id} is another video`).toBe(true);
			this.seen.lacking++;
			expect(all.some((v) => same(v, want)), `${where} ${id} is nowhere`).toBe(true);
		};
		for (const [path, t] of this.tabs) {
			for (const e of elementsOf(t.editor.deck)) {
				if (e.type !== "video") continue;
				const blob = this.p.media.get(String(e.media));
				here(String(e.id), blob ? new Uint8Array(await blob.arrayBuffer()) : null, `${at} tab ${path}`);
			}
		}
		for (const [path, f] of this.p.files) for (const [id, got] of Object.entries(videosByElement(await deckFromBytes(f.bytes), f.bytes))) here(id, got, `${at} file ${path}`);
	}
	/** Working copies kept apart from their deck: the next start asks about them. */
	apart(): boolean {
		return [...this.p.folder.files].some(([k, v]) => k.endsWith(".json") && /\(\d+\)\.deck"/.test(v as string));
	}
}

it("V01 cut and paste, second tabs, one film under two names and typing during the search lose no video and no words", async () => {
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	const seen: Record<string, number> = {};
	let apart = 0;
	for (let seed = 1; seed <= 150; seed++) {
		const w = new World(seed);
		await w.start();
		vi.spyOn(Say.prototype, "askRestore").mockImplementation(() => Promise.resolve(w.rnd(4) > 0));
		for (let step = 0; step < 24; step++) {
			await w.step();
			await w.check(`${String(seed)}/${String(step)}`);
		}
		w.p.folder.refuse = null;
		w.p.restart();
		w.tabs.clear();
		const kept = w.apart();
		if (kept) apart++;
		for (const path of PATHS) {
			const t = await w.tab(path);
			await t.doc.save();
			await t.doc.idle();
			const got = videosByElement(await deckFromBytes(t.file.bytes), t.file.bytes);
			for (const [id, bytes] of Object.entries(got)) expect(kept || (bytes && same(bytes, w.truth.get(id) as Uint8Array)), `${String(seed)} at the end ${path} ${id}`).toBe(true);
		}
		await w.check(`${String(seed)} at the end`);
		if (!kept) expect([...w.p.folder.files.keys()], `${String(seed)} at the end`).toEqual([]);
		for (const [k, v] of Object.entries(w.seen)) seen[k] = (seen[k] ?? 0) + v;
	}
	for (const k of ["cut", "second", "typed", "lacking"]) expect(seen[k], k).toBeGreaterThan(100);
	expect(apart).toBeLessThan(75); // it is the exception
}, 60_000);

import { afterEach, expect, it, vi } from "vitest";
import { deckFromBytes } from "../../src/core/io/container";
import { deckOf, elementsOf, fileOf, text, V1, video, videoBytes, videosByElement, type Rec } from "../core/v01-helpers";
import { Say } from "./doc-rig";
import { Plugin } from "./v01-rig";

// V01: many random edits, saves, closings and restarts over three decks that have one name for three videos, while the
// recovery folder now and then cannot be read. After every step each video of each deck is somewhere, and none is taken
// for another; at the end, with the folder readable, every saved deck gets all its videos back.

afterEach(() => void vi.restoreAllMocks());
type Tab = Awaited<ReturnType<Plugin["open"]>>;
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
const PATHS = ["a.deck", "b.deck", "c.deck"];

class World {
	readonly p = new Plugin();
	readonly truth = new Map<string, Uint8Array>();
	readonly tabs = new Map<string, Tab>();
	saves = 0;
	lacking = 0;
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
		for (const [i, path] of PATHS.entries()) {
			const b = videoBytes(this.seed * 10 + i, 900 + (i > 1 ? 1 : 0));
			this.truth.set(`v${String(i)}`, b);
			this.p.file(path, await fileOf(deckOf([video(`v${String(i)}`, V1), text("t")]), { [V1]: b }));
		}
	}
	async tab(path: string): Promise<Tab> {
		const t = this.tabs.get(path) ?? (await this.p.open(path));
		this.tabs.set(path, t);
		return t;
	}
	private async insert(t: Tab, els: Rec[]): Promise<void> {
		const id = `n${String(this.n++)}`;
		const from = this.tabs.get(PATHS[this.rnd(3)] ?? "");
		const copied = this.rnd(2) ? from && elementsOf(from.editor.deck).find((e) => e.type === "video") : undefined;
		if (copied) {
			this.truth.set(id, this.truth.get(String(copied.id)) as Uint8Array);
			els.push({ ...structuredClone(copied), id });
		} else {
			const b = videoBytes(this.seed * 100 + this.n, 500 + this.n);
			this.truth.set(id, b);
			els.push(video(id, await this.p.media.add(b, "mp4")));
		}
		await t.look();
	}
	private async leave(path: string, t: Tab): Promise<void> {
		if (this.rnd(3) === 0) await t.doc.discard();
		await t.doc.shutdown();
		this.tabs.delete(path);
	}
	async step(): Promise<void> {
		const path = PATHS[this.rnd(3)] ?? "";
		const t = await this.tab(path);
		const els = (t.editor.deck.pages as { elements: Rec[] }[])[0]?.elements ?? [];
		const op = this.rnd(10);
		if (op < 2) await this.insert(t, els);
		else if (op === 2) {
			const v = els.find((e) => e.type === "video");
			const undo = v && t.remove(String(v.id));
			await t.look();
			if (this.rnd(3)) undo?.();
			await t.look();
		} else if (op === 3) {
			this.p.restart();
			this.tabs.clear();
		} else if (op === 4) await this.leave(path, t);
		else if (op === 5) await t.type(`s${String(this.rnd(99))}`);
		else if (op < 8) this.p.folder.refuse = this.rnd(3) ? ".mp4" : null;
		else {
			if ((await t.doc.save()) === "saved") this.saves++;
			await t.doc.idle();
		}
	}
	/** Every content there is now, wherever it is. */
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
			this.lacking++;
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
}

it("V01 random edits, saves and restarts with a folder that cannot always be read lose no video and mix up none", async () => {
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	let saves = 0;
	let lacking = 0;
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
		for (const path of PATHS) {
			const t = await w.tab(path);
			await t.doc.save();
			await t.doc.idle();
			const got = videosByElement(await deckFromBytes(t.file.bytes), t.file.bytes);
			for (const [id, bytes] of Object.entries(got)) expect(bytes && same(bytes, w.truth.get(id) as Uint8Array), `${String(seed)} at the end ${path} ${id}`).toBe(true);
		}
		expect([...w.p.folder.files.keys()], `${String(seed)} at the end`).toEqual([]);
		saves += w.saves;
		lacking += w.lacking;
	}
	expect(saves).toBeGreaterThan(200);
	expect(lacking).toBeGreaterThan(200); // the folder did matter
}, 60_000);

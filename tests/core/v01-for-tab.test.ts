import { describe, expect, it } from "vitest";
import type { MediaSink } from "../../src/core/io/media";
import { MediaStore } from "../../src/core/io/media-store";
import { V1, videoBytes } from "./v01-helpers";

// V01: the name a deck in a tab has for a video its file lacks. It never changes; what it stands for turns out later.

const A = videoBytes(1);
const B = videoBytes(2, 7001);
const hold = (store: MediaStore, name = V1, damaged = false) => (store.forTab() as Required<Pick<MediaSink, "hold">>).hold(name, damaged);
const has = async (store: MediaStore, name: string) => {
	const blob = store.get(name);
	return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
};

describe("V01 a video a file names and does not have", () => {
	it("V01 comes later under its own name: every deck that waits for it has it", async () => {
		const store = new MediaStore();
		const names = [await hold(store), await hold(store)];
		expect(new Set(names).size).toBe(2);
		await store.put(V1, A);
		for (const name of names) expect(await has(store, name)).toEqual(A);
	});

	it("V01 is there already under its own name", async () => {
		const store = new MediaStore();
		await store.put(V1, A);
		expect(await has(store, await hold(store))).toEqual(A);
	});

	it.each([[V1, true], [V1.replace(".", "-1."), false]])("V01 is not whatever has the name when %s cannot mean one video only", async (name, damaged) => {
		const store = new MediaStore();
		const first = await hold(store, name, damaged);
		await store.put(name, A);
		const second = await hold(store, name, damaged);
		expect([store.get(first), store.get(second)]).toEqual([undefined, undefined]);
	});

	it("V01 is known by a copy: then another one under its name is not it, and only its content fills it", async () => {
		const store = new MediaStore();
		const names = [await hold(store), await hold(store)];
		store.expect(names[0] ?? "", "file-0");
		store.expect(names[1] ?? "", "file-1");
		await store.put(V1, A);
		for (const name of names) expect(store.get(name)).toBeUndefined();
		for (const name of names) store.give(name, B);
		for (const name of names) expect(await has(store, name)).toEqual(B);
	});

	it("V01 is known by a copy, and another film has its name here: that is not it either", async () => {
		const store = new MediaStore();
		await store.put(V1, A);
		const name = await hold(store);
		store.expect(name, "file");
		expect(store.get(name)).toBeUndefined();
	});

	it("V01 is known by no copy: the name is free again, and one that is known keeps its own", async () => {
		const store = new MediaStore();
		const names = [await hold(store), await hold(store, "aaaaaaaaaaaaaaaa.mp4")];
		store.expect(names[1] ?? "", "file");
		store.release({ names: new Map(), missing: new Map(names.map((n) => [n, n])), damaged: [] });
		expect(await store.put(V1, A)).toBe(V1);
		expect(await store.put("aaaaaaaaaaaaaaaa.mp4", A)).toBe("aaaaaaaaaaaaaaaa-1.mp4");
	});
});

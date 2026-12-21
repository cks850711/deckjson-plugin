/* Reading a zip entry with a ceiling on how much comes out of it (F04).
 *
 * A zip entry can be a few kilobytes on disk and gigabytes when unpacked (deflate reaches about
 * 1000 to 1), so a hostile or damaged .deck must not be unpacked first and measured afterwards.
 * The size the zip declares for an entry is no help either: it is written by whoever made the
 * file, and nothing checks it until the whole entry has been unpacked. So the bytes are counted as
 * they come out, and the unpacking is stopped at the first chunk that goes over. What can still
 * be produced after the ceiling is one input chunk of 16 KiB, which inflates to 16 MiB at the
 * very most, and it is dropped as it arrives, so it is never held. */
import type JSZip from "jszip";
import { DeckError } from "../model/errors";

export const MIB = 1024 * 1024;

/** What one open may unpack in all: every entry counts against it. */
export interface Budget {
	readonly total: number;
	left: number;
}

/** A size the way a message says it: `64 MiB`, `1 KiB`, or plain bytes for anything in between. */
export function sizeText(bytes: number): string {
	if (bytes >= MIB && bytes % MIB === 0) return `${String(bytes / MIB)} MiB`;
	if (bytes >= 1024 && bytes % 1024 === 0) return `${String(bytes / 1024)} KiB`;
	return `${String(bytes)} bytes`;
}

/* JSZip has this on every entry, but its type file leaves it out; the stream is what `async()` itself
   is built on, and `pause()` is what makes the unpacking stop. */
interface Chunks {
	on(event: "data", fn: (chunk: Uint8Array) => void): Chunks;
	on(event: "error", fn: (e: unknown) => void): Chunks;
	on(event: "end", fn: () => void): Chunks;
	pause(): Chunks;
	resume(): Chunks;
}
interface Streamable {
	internalStream(type: "uint8array"): Chunks;
}

/**
 * The unpacked bytes of `entry`. Throws DeckError("tooLarge") as soon as more than `max` bytes have
 * come out, or more than what is left of `budget` (which is then used up by what was read).
 */
export function readCapped(entry: JSZip.JSZipObject, max: number, budget?: Budget): Promise<Uint8Array> {
	const left = budget ? Math.min(max, budget.left) : max;
	const limit = budget && budget.left < max ? budget.total : max;
	const chunks = (entry as unknown as Streamable).internalStream("uint8array");
	return new Promise((resolve, reject) => {
		const parts: Uint8Array[] = [];
		let size = 0;
		let over = false;
		let done = false;
		chunks
			.on("data", (chunk) => {
				if (over || done) return;
				size += chunk.length;
				if (size <= left) {
					parts.push(chunk);
					return;
				}
				over = true;
				parts.length = 0;
				chunks.pause();
				reject(new DeckError("tooLarge", sizeText(limit)));
			})
			.on("error", (e) => {
				if (over || done) return;
				done = true;
				reject(e instanceof Error ? e : new Error(String(e)));
			})
			.on("end", () => {
				if (over || done) return;
				done = true;
				if (budget) budget.left -= size;
				const out = new Uint8Array(size);
				let at = 0;
				for (const p of parts) {
					out.set(p, at);
					at += p.length;
				}
				resolve(out);
			})
			.resume();
	});
}

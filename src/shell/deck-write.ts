/* Writing a deck into its file without ever leaving it worse than it was (W05, moved out of deck-doc.ts in T03):
 * the file is read first and compared with the fingerprint the tab knows; a different one is only replaced when the
 * person says so; the new bytes are checked to read back as a deck before anything is written; after the write the file
 * is read again and compared byte for byte; when any of that fails the old bytes are put back and the person is told. */
import { deckFromBytes, deckToBytes } from "../core/io/container";
import type { MediaSource } from "../core/io/media";
import { DeckError } from "../core/model/errors";
import type { DeckLimits } from "./copy-read";
import type { DocFile, DocUi } from "./doc-types";
import { hashBytes, sameBytes } from "./hash";
import type { Turns } from "./turns";

export const why = (e: unknown): string => (e instanceof Error ? e.message : String(e));
export const toBuffer = (u: Uint8Array): ArrayBuffer => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

/** What the write reaches: the file, the words, and the fingerprint of the file as the tab last read or wrote it. */
export interface WriteDeps {
	file: DocFile;
	ui: DocUi;
	/** The question is put through this, so that what cannot wait for the answer is not held up by it. */
	turns: Pick<Turns, "ask">;
	knownHash: string;
	/** A file is only written when it opens under these (the F04 ceilings unless a test says otherwise). */
	limits?: DeckLimits | undefined;
	/** Where the contents of the deck's videos are. */
	media?: MediaSource | undefined;
}

/** The fingerprint of what was written, or why it did not happen. */
export async function writeDeck(w: WriteDeps, deck: object): Promise<{ hash: string } | "cancelled" | "failed"> {
	let before: ArrayBuffer;
	try {
		before = await w.file.read();
	} catch (e) {
		w.ui.saveFailed(why(e));
		return "failed";
	}
	if (hashBytes(before) !== w.knownHash && !(await w.turns.ask(() => w.ui.askOverwrite()))) return "cancelled";
	let bytes: ArrayBuffer;
	try {
		bytes = toBuffer(await deckToBytes(deck, { media: w.media }));
		await deckFromBytes(bytes, w.limits?.open);
	} catch (e) {
		w.ui.saveFailed(why(e), false, e instanceof DeckError && e.code === "tooLarge" ? e.params[0] : undefined);
		return "failed";
	}
	try {
		await w.file.write(bytes);
		if (!sameBytes(await w.file.read(), bytes)) throw new Error("the file on disk is not what was written");
	} catch (e) {
		w.ui.saveFailed(why(e), !(await putBack(w.file, before)));
		return "failed";
	}
	return { hash: hashBytes(bytes) };
}

/** After a failed write: the file as it was. False when that fails too (the edits are still in the tab and the working copy). */
async function putBack(file: DocFile, before: ArrayBuffer): Promise<boolean> {
	try {
		await file.write(before);
		return true;
	} catch (e) {
		console.error("[deckjson] cannot put the file back after a failed save", e);
		return false;
	}
}

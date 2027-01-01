/* A change of the deck's file by another program while it is open in a tab (T03; apart from deck-doc.ts to keep that file
 * within its size limit): what the tab should do. */
import type { DiskChange, DocDeps } from "./doc-types";
import { hashBytes } from "./hash";
import type { Turns } from "./turns";

/** What is needed of the tab's DeckDoc. */
export interface OutsideHost {
	/** Another number than before: the tab shows another file, or is gone. */
	turn(): number;
	/** False while the tab has no deck, or waits for an answer about its working copy. */
	ready(): boolean;
	/** The fingerprint of the file as the tab last read or wrote it. */
	diskHash(): string;
	setHash(hash: string): void;
	hasChanges(): boolean;
	/** The deck in the tab is given up: what becomes of its working copy. */
	settle(): Promise<void>;
	/** Nothing is given up, but the file will be another one: a copy is there if the deck owes a video. */
	settleOwed(): Promise<void>;
}

export class OutsideChange {
	/** The question is open: further notices of the same change wait for its answer. */
	private asking = false;

	constructor(private readonly d: Pick<DocDeps, "file" | "ui" | "enterTyped">, private readonly turns: Turns, private readonly host: OutsideHost) {}

	/** Nothing when the file is what the tab last read or wrote (its own save also makes the vault say so); show the file
	 *  again when there is nothing unsaved; otherwise ask whether to load the file or keep the tab's version. Keeping
	 *  counts as having seen that version of the file: saving then replaces it without a second question, and the same
	 *  change is not asked about twice. */
	async look(): Promise<DiskChange> {
		const { host } = this;
		const mine = host.turn();
		if (this.asking) return "ignore";
		const seen = await this.turns.queue(async () => {
			if (!host.ready() || mine !== host.turn()) return null;
			let hash: string;
			try {
				hash = hashBytes(await this.d.file.read());
			} catch {
				return null;
			}
			if (hash === host.diskHash()) return null;
			/* Text in a field that was not left is unsaved too. */
			const clean = () => !(this.d.enterTyped?.() ?? false) && !host.hasChanges();
			if (!clean()) return { hash, clean: false };
			await host.settleOwed();
			return { hash, clean: clean() }; // again: the person can type while the copy is seen to
		});
		if (!seen || mine !== host.turn()) return "ignore";
		if (seen.clean) return "reload";
		/* Asked outside the queue: a question nobody answers must not hold up saving or closing the tab. */
		this.asking = true;
		let keep: boolean;
		try {
			keep = (await this.d.ui.askExternal()) === "keep";
		} finally {
			this.asking = false;
		}
		if (mine !== host.turn()) return "ignore";
		return this.turns.queue(async () => {
			if (mine !== host.turn()) return "ignore";
			if (keep) {
				host.setHash(seen.hash);
				return "keep";
			}
			await host.settle();
			return "reload";
		});
	}
}

/* The order of a deck tab's saves and working-copy writes (deck-doc.ts): one after the other, so a copy write cannot
 * land after a save that removed the copy. One of them can stop for a question to the person (saving over a file that
 * changed outside) and holds up all that come after it. Something that cannot wait for the answer (the app is
 * quitting) goes past it: nothing is being written while the question is open. */
import type { Timers } from "./doc-types";

/** One thing to be done after a quiet time: asking again puts it off. */
export class Later {
	private handle: unknown = null;

	constructor(private readonly timers: Timers, private readonly ms: number) {}

	run(fn: () => void): void {
		this.cancel();
		this.handle = this.timers.set(() => {
			this.handle = null;
			fn();
		}, this.ms);
	}

	cancel(): void {
		if (this.handle !== null) this.timers.clear(this.handle);
		this.handle = null;
	}
}

export class Turns {
	private chain: Promise<unknown> = Promise.resolve();
	private left = 0;
	private asking = false;
	/** Tells the one who is waiting in line that a question has come up in front of it. */
	private onAsk: (() => void) | null = null;

	/** Whether something is running or waiting for its turn. */
	get busy(): boolean {
		return this.left > 0;
	}

	/** Resolves when what was queued so far is over. */
	idle(): Promise<void> {
		return this.chain.then(() => undefined);
	}

	queue<T>(run: () => Promise<T>): Promise<T> {
		this.left++;
		const next = this.chain.then(run, run).finally(() => this.left--);
		this.chain = next.then(() => undefined, () => undefined);
		return next;
	}

	/** For what is running in a turn: `question` waits for the person. */
	async ask<T>(question: () => Promise<T>): Promise<T> {
		this.asking = true;
		this.onAsk?.();
		try {
			return await question();
		} finally {
			this.asking = false;
		}
	}

	/** Runs `run` in its turn, or at once when the turn in front is, or comes to be, waiting for the person. */
	unheld(run: () => Promise<void>): Promise<void> {
		if (this.asking) return run();
		return new Promise((done, fail) => {
			this.onAsk = () => void run().then(done, fail);
			void this.queue(run).then(done, fail).finally(() => (this.onAsk = null));
		});
	}
}

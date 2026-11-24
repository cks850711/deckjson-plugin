/* Draws of all embeds run one at a time, each after a turn of the event loop. Building a slide's DOM
 * holds the main thread for 13 to 47 ms (measured 2026-08 in an earlier read-only viewer: plain text
 * near the low end, a chart near the high end), so a note that brings several decks on screen at
 * once does not freeze for all of them together, and typing and scrolling get a turn in between. */

export type Task = () => Promise<void>;

export class DrawQueue {
	private tail: Promise<void> = Promise.resolve();
	private stopped = false;

	/** `yieldTurn` resolves after the event loop has had a turn (a zero-delay timer in the plugin).
	 *  `onError` hears a task that threw; the queue goes on with the next one. */
	constructor(
		private readonly yieldTurn: () => Promise<void>,
		private readonly onError: (e: unknown) => void,
	) {}

	add(task: Task): void {
		if (this.stopped) return;
		this.tail = this.tail
			.then(this.yieldTurn)
			.then(() => (this.stopped ? undefined : task()))
			.then(undefined, this.onError);
	}

	/** Drops every task that has not started. */
	stop(): void {
		this.stopped = true;
	}

	/** Resolves when every task added so far has ended (for tests and for unloading). */
	idle(): Promise<void> {
		return this.tail;
	}
}

/* When an embedded slide is drawn. Kept apart from Obsidian and the DOM so it can be tested alone.
 *
 * An embed is drawn when it is on screen and what it shows is out of date (never drawn, or its file
 * changed since). Nothing else starts a draw: once drawn, scrolling it away and back, folding and
 * unfolding, or the note re-laying out do not draw it again, so an embed sitting on screen costs
 * nothing. A file change while the embed is off screen waits until it comes back. */

export type DrawEvent =
	/** The embed came on screen. */
	| "shown"
	/** The embed left the screen (scrolled away, folded, taken out of the page). */
	| "hidden"
	/** The file changed. */
	| "changed"
	/** A draw finished. */
	| "drawn"
	/** A draw failed; it is not retried until the file changes. */
	| "failed"
	/** The embed is gone; nothing is drawn any more. */
	| "stopped";

export class DrawState {
	private visible = false;
	private stale = true;
	private drawing = false;
	private stopped = false;

	/** Feeds one event. Returns true when the caller should start a draw now; the caller then
	 *  reports "drawn" or "failed" when that draw ends. */
	next(event: DrawEvent): boolean {
		switch (event) {
			case "shown":
				this.visible = true;
				break;
			case "hidden":
				this.visible = false;
				break;
			case "changed":
				this.stale = true;
				break;
			case "drawn":
				this.drawing = false;
				break;
			case "failed":
				this.drawing = false;
				break;
			case "stopped":
				this.stopped = true;
				break;
		}
		return this.startIfDue();
	}

	get isStopped(): boolean {
		return this.stopped;
	}

	private startIfDue(): boolean {
		if (this.stopped || !this.visible || !this.stale || this.drawing) return false;
		this.drawing = true;
		this.stale = false;
		return true;
	}
}

/* The cursor of the slide show (P02): it goes away once the mouse has rested for a while and comes back when it moves.
 * The show's area is only marked; editor.css hides the cursor of a marked one, so it is the system's own again when the
 * area is gone.
 *
 * A move is a change of place. The program sends pointer events on its own too, at the place the mouse is, when what
 * lies under it changes (a page turns): those are none. A press starts the wait again without bringing the cursor back,
 * so that going on with the mouse button does not show it at every slide. */
import { drop, later, type Timer } from "./timers";

const REST_MS = 3000;

export class IdleCursor {
	private at: { x: number; y: number } | null = null;
	private timer: Timer | null = null;

	/** Starts counting at once. The listeners are on `area` and go with it. */
	constructor(private readonly win: Window, private readonly area: HTMLElement) {
		area.addEventListener("pointermove", (e) => {
			/* The first event has no place to compare with: only the way the mouse went tells, if it is given. */
			const moved = this.at ? e.clientX !== this.at.x || e.clientY !== this.at.y : !!(e.movementX || e.movementY);
			this.at = { x: e.clientX, y: e.clientY };
			if (!moved) return;
			area.removeAttribute("data-idle");
			this.wait();
		});
		area.addEventListener("pointerdown", (e) => {
			this.at = { x: e.clientX, y: e.clientY };
			this.wait();
		});
		this.wait();
	}

	/** Nothing is left waiting. */
	stop(): void {
		drop(this.timer);
		this.timer = null;
	}

	private wait(): void {
		this.stop();
		this.timer = later(this.win, () => this.area.setAttribute("data-idle", ""), REST_MS);
	}
}

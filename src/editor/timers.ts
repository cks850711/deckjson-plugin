/* A timer is cleared in the window that made it. A tab moved to another window changes ed.win, and a number
 * from the window left behind means some other timer in the new one: clearing it there could stop one of
 * Obsidian's own. So a timer that may be cleared later is kept together with its window. */

export interface Timer {
	readonly win: Window;
	readonly id: number;
}

export const later = (win: Window, run: () => void, ms: number): Timer => ({ win, id: win.setTimeout(run, ms) });

export function drop(timer: Timer | null | undefined): void {
	if (timer) timer.win.clearTimeout(timer.id);
}

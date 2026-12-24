/* Drawing again while a drag is in progress: one draw at a time, and the moves that arrive while it runs share the
 * next one. */
import type { EditorInstance } from "./instance";

/** The instances with such a draw running, and whether another has been asked for meanwhile. */
const running = new WeakMap<EditorInstance, { again: boolean }>();

export function renderLive(ed: EditorInstance): void {
	const now = running.get(ed);
	if (now) {
		now.again = true;
		return;
	}
	const run = { again: false };
	running.set(ed, run);
	void ed.render()
		.catch(() => undefined)
		.then(() => {
			running.delete(ed);
			if (run.again) renderLive(ed);
		});
}

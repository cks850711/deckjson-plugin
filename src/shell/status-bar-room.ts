/* Obsidian's status bar floats over the bottom right corner of the window, on top of the last rows of
 * the property panel and, when other plugins make it wide, of the zoom controls. How much of each lies
 * under it is measured and handed to the style sheet as two properties of the tab's element; a hidden
 * bar, a pop-out window (it has none) and a theme that gives the bar its own space all measure as 0.
 * Measured again when the tab's element or the bar changes size. */

const PANEL = '[data-role="props"]';
const BAR_UNDER_CANVAS = '[data-role="view-bar"]';

const lies = (area: DOMRect, bar: DOMRect): boolean => bar.width > 0 && bar.height > 0 && bar.left < area.right && bar.right > area.left && bar.top < area.bottom && bar.bottom > area.top;

function measure(root: HTMLElement): void {
	const bar = root.ownerDocument.querySelector<HTMLElement>(".status-bar")?.getBoundingClientRect();
	const under = (selector: string, side: (area: DOMRect, bar: DOMRect) => number): string => {
		const area = root.querySelector<HTMLElement>(selector)?.getBoundingClientRect();
		return `${String(area && bar && lies(area, bar) ? Math.ceil(side(area, bar)) : 0)}px`;
	};
	root.style.setProperty("--dje-under-bar-y", under(PANEL, (a, b) => a.bottom - b.top));
	root.style.setProperty("--dje-under-bar-x", under(BAR_UNDER_CANVAS, (a, b) => a.right - b.left));
}

export interface StatusBarRoom {
	/** After the editor was mounted again, or the tab moved. */
	measure(): void;
	stop(): void;
}

export function keepClearOfStatusBar(root: HTMLElement): StatusBarRoom {
	const Observer = root.ownerDocument.defaultView?.ResizeObserver;
	const watch = Observer ? new Observer(() => measure(root)) : null;
	const bar = root.ownerDocument.querySelector(".status-bar");
	watch?.observe(root);
	if (bar) watch?.observe(bar);
	return { measure: () => measure(root), stop: () => watch?.disconnect() };
}

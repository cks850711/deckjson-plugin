/* Whether an embed is on screen. One mechanism only: an IntersectionObserver, started on the element
 * only once the element is in a page.
 *
 * Why the order matters: in Live Preview the editor builds an embed's element before it puts it into
 * the page. An earlier read-only viewer observed the element at that point; the observer reported
 * "not intersecting" once and then stayed silent after the element was in the page and on screen
 * (measured 2026-08), so the embed was never drawn. That is why an earlier version of this plugin
 * gave up the observer and listed triggers instead (scroll, resize, size and layout changes, the
 * canvas transform), a list that kept growing. Here the observer is (re)started each time the
 * element is put into a page; how that is noticed is passed in (the shell uses Obsidian's
 * onNodeInserted). Re-observing after every insertion also covers an element that is taken out of
 * the page and put back (re-rendered sections, folds): the observer reports it afresh.
 * Not yet measured in Obsidian: whether one fresh observation per insertion is enough in Live
 * Preview, Reading view, transclusions and canvas cards (acceptance items E01 to E04). */

/** Calls `cb` each time `el` is put into a page; returns a function that stops it. */
export type OnInserted = (el: HTMLElement, cb: () => void) => () => void;

/* Starts the draw a little before the embed scrolls in. rootMargin only grows the viewport; the
   scrolling element of a note clips the target before that, so scrollMargin (newer browsers) is
   what grows the clip. Where scrollMargin is not supported the embed is drawn as it enters. */
const MARGIN = "300px 0px";
const INIT: IntersectionObserverInit & { scrollMargin?: string } = { rootMargin: MARGIN, scrollMargin: MARGIN, threshold: 0 };

export class VisibilityWatch {
	private observer: IntersectionObserver | null = null;
	private observerWin: Window | null = null;
	private stopInserted: (() => void) | null = null;
	private stopped = false;

	constructor(
		private readonly el: HTMLElement,
		private readonly onChange: (visible: boolean) => void,
		private readonly onInserted: OnInserted,
	) {}

	start(): void {
		if (this.stopped || this.stopInserted) return;
		this.stopInserted = this.onInserted(this.el, () => this.observe());
		if (this.el.isConnected) this.observe();
		/* One look on the next turn as well, in case insertions are not reported (onNodeInserted
		   rides on a CSS animation, which a theme can switch off). Live Preview puts a new embed
		   into the page within the same turn it builds it. Not repeated: no polling. */
		else this.el.ownerDocument.defaultView?.setTimeout(() => this.observe(), 0);
	}

	stop(): void {
		this.stopped = true;
		this.observer?.disconnect();
		this.observer = null;
		this.stopInserted?.();
		this.stopInserted = null;
	}

	/** True while an observer is watching the element (for tests). */
	get observing(): boolean {
		return this.observer !== null;
	}

	private observe(): void {
		if (this.stopped || !this.el.isConnected) return;
		const win = this.el.ownerDocument.defaultView;
		if (!win) return;
		/* An observer of one window does not see into another (a note moved to a pop-out window). */
		if (!this.observer || this.observerWin !== win) {
			this.observer?.disconnect();
			this.observer = new win.IntersectionObserver((entries) => this.report(entries), INIT);
			this.observerWin = win;
		} else {
			this.observer.unobserve(this.el);
		}
		this.observer.observe(this.el);
	}

	private report(entries: readonly IntersectionObserverEntry[]): void {
		let last: IntersectionObserverEntry | undefined;
		for (const entry of entries) if (entry.target === this.el) last = entry;
		if (last && !this.stopped) this.onChange(last.isIntersecting);
	}
}

/* What a slide show (P01) draws: a black area as large as the screen and in its middle a frame of the slide's shape, as
 * large as fits. A page is drawn into the frame by the core renderer, the one that draws the slide.
 *
 * The next page is drawn out of sight while the last one still shows, comes into sight when it is ready, and moves in
 * with its transition (editor.css). There are never more than two: asking for another page ends the transition that
 * runs, and shows the page that was still being drawn. Charts are pictures, as in the page list: sharp at the size of
 * the screen, ready at once, and with nothing left running.
 *
 * Over the pages lies the line that says why a link did not open (present-note.ts), and the area is marked while the
 * mouse rests (present-cursor.ts). */
import { clearPage, renderPage } from "../core/render";
import type { ShowTransition } from "../core/model/show";
import type { Deck, Link } from "../core/model/types";
import { h } from "./dom";
import { IdleCursor } from "./present-cursor";
import { PresentNote } from "./present-note";
import { drop, later, type Timer } from "./timers";

/** A page comes into sight after this time even when it is not ready: a very large picture takes a while. */
const READY_MS = 120;
/** The animation starts with the next frame, a little after the class that starts it is set. */
const LATE_MS = 50;

/** What pages are drawn with. */
interface DrawOptions {
	readonly idPrefix: string;
	readonly lang: string | undefined;
	readonly defaults: { eaFont: string };
}

export class PresentStage {
	/** The black area; what covers the window or the screen. */
	readonly area: HTMLElement;
	private readonly frame: HTMLElement;
	private readonly end: HTMLElement;
	/** The page in sight (the last one of a transition that runs), the one going out, and the one being drawn. */
	private page: HTMLElement | null = null;
	private leaving: HTMLElement | null = null;
	private coming: { page: HTMLElement; move: ShowTransition | null } | null = null;
	private timer: Timer | null = null;
	private readonly watch: ResizeObserver | null;
	private readonly links = new WeakMap<Element, Link>();
	/** The line over the bottom of the area; turning the page takes what it says away. */
	readonly note: PresentNote;
	private readonly cursor: IdleCursor;

	constructor(private readonly win: Window & typeof globalThis, private readonly deck: Deck, private readonly options: DrawOptions, words: { name: string; end: string }) {
		const doc = win.document;
		this.frame = h(doc, "div", { cls: "dje-present-frame", role: "present-frame" });
		this.end = h(doc, "div", { cls: "dje-present-end", role: "present-end", text: words.end, attrs: { hidden: "" } });
		this.area = h(doc, "div", { cls: "deckjson-present", role: "present", attrs: { tabindex: "-1", role: "dialog", "aria-modal": "true", "aria-label": words.name } }, [this.frame, this.end]);
		this.note = new PresentNote(win);
		this.area.appendChild(this.note.node);
		this.cursor = new IdleCursor(win, this.area);
		const Observer = win.ResizeObserver as typeof ResizeObserver | undefined;
		this.watch = typeof Observer === "function" ? new Observer(() => this.fit()) : null;
		this.watch?.observe(this.area);
	}

	/** Sizes the frame for the area as it is now. */
	fit(): void {
		const { w, h: height } = this.deck.stage;
		const { clientWidth, clientHeight } = this.area;
		const scale = Math.min(clientWidth / w, clientHeight / height) || 1;
		const st = this.frame.style;
		st.width = `${String(w * scale)}px`;
		st.height = `${String(height * scale)}px`;
		st.left = `${String((clientWidth - w * scale) / 2)}px`;
		st.top = `${String((clientHeight - height * scale) / 2)}px`;
		st.setProperty("--dje-present-scale", String(scale));
	}

	/** Pixels of the screen for one of the slide when it fills the screen. The first page is drawn before the full screen
	 *  is there, so the size of the area does not tell. */
	private pixels(): number {
		const { screen, devicePixelRatio } = this.win;
		const { w, h: height } = this.deck.stage;
		return Math.min(4, Math.max(1, Math.min(screen.width / w, screen.height / height) * (devicePixelRatio || 1) || 1));
	}

	/** Shows page `index`, with a transition when there is one. */
	show(index: number, move: ShowTransition | null): void {
		this.settle();
		this.note.clear();
		this.end.hidden = true;
		this.frame.hidden = false;
		const host = h(this.win.document, "div", { cls: "dje-present-host" });
		const page = h(this.win.document, "div", { cls: "dje-present-page", role: "present-page", attrs: { "data-waiting": "" } }, [host]);
		this.frame.appendChild(page);
		this.coming = { page, move };
		const reveal = (): void => {
			if (this.coming?.page === page) this.reveal();
		};
		this.timer = later(this.win, reveal, READY_MS);
		const onLink = (node: HTMLElement, link: Link): void => {
			this.links.set(node, link);
			node.classList.add("dje-present-link");
		};
		renderPage(this.deck, index, host, { ...this.options, onLink, chartPictures: this.pixels() }).then(reveal, reveal);
	}

	/** The black page after the last one. */
	showEnd(): void {
		this.settle();
		this.note.clear();
		this.frame.hidden = true;
		this.end.hidden = false;
	}

	/** The link under `target`, if there is one: the innermost. */
	linkAt(target: Node | null): Link | null {
		for (let n = target; n && n !== this.area; n = n.parentNode) {
			const link = this.links.get(n as Element);
			if (link) return link;
		}
		return null;
	}

	/** Takes everything off the screen; nothing is left waiting. */
	remove(): void {
		drop(this.timer);
		this.timer = null;
		this.note.clear();
		this.cursor.stop();
		this.watch?.disconnect();
		for (const page of [this.page, this.leaving, this.coming?.page]) this.discard(page);
		this.page = this.leaving = this.coming = null;
		this.area.remove();
	}

	/** The page that was being drawn comes into sight, and its transition begins. */
	private reveal(): void {
		const next = this.coming;
		if (!next) return;
		drop(this.timer);
		this.timer = null;
		this.coming = null;
		this.leaving = this.page;
		this.page = next.page;
		delete next.page.dataset.waiting;
		if (!next.move || !this.leaving) return this.settle();
		next.page.dataset.move = next.move.type;
		if (next.move.type === "push") this.leaving.dataset.move = "push-out";
		this.frame.style.setProperty("--dje-present-ms", `${String(next.move.ms)}ms`);
		this.timer = later(this.win, () => this.settle(), next.move.ms + LATE_MS);
	}

	/** One page in sight, standing still: what is under way is over now. */
	private settle(): void {
		if (this.coming) {
			this.coming.move = null;
			this.reveal();
			return;
		}
		drop(this.timer);
		this.timer = null;
		this.discard(this.leaving);
		this.leaving = null;
		if (this.page) delete this.page.dataset.move;
	}

	private discard(page: HTMLElement | null | undefined): void {
		if (!page) return;
		clearPage(page.firstElementChild as HTMLElement);
		page.remove();
	}
}

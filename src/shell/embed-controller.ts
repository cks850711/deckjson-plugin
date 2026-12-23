/* One embedded deck: wires the decision (embed-state.ts), the on-screen watch (visibility.ts) and
 * the drawing (embed-view.ts) together. Everything it needs from Obsidian is passed in, so it runs
 * in a test DOM; deck-embed.ts is the thin Obsidian component around it. */
import { parseSizeAlias, type SizeAlias } from "../core/embed-target";
import { deckFromBytes } from "../core/io/container";
import type { DrawQueue } from "./draw-queue";
import { DrawState, type DrawEvent } from "./embed-state";
import { EmbedView } from "./embed-view";
import { stringsFor } from "./i18n";
import { VisibilityWatch, type OnInserted } from "./visibility";

export interface EmbedHost {
	/** Obsidian's element for this embed. */
	readonly containerEl: HTMLElement;
	/** Obsidian's interface language. */
	readonly lang: string;
	/** Prefix for the ids the slide defines; unique per embed. */
	readonly idPrefix: string;
	readonly queue: DrawQueue;
	readonly onInserted: OnInserted;
	/** Calls `cb` each time the element is carried into another window; returns a function that stops
	 *  it. Left out where nothing moves (a test). */
	readonly onMigrated?: OnInserted;
	readFile(): Promise<ArrayBuffer>;
}

/* Obsidian writes the alias "|600" or "|600x400" as width and height attributes. */
function aliasOf(el: HTMLElement): SizeAlias {
	const w = el.getAttribute("width");
	const h = el.getAttribute("height");
	return parseSizeAlias(w && h ? `${w}x${h}` : w);
}

export class EmbedController {
	private readonly state = new DrawState();
	private view: EmbedView | null = null;
	private watch: VisibilityWatch | null = null;
	private widthWatch: ResizeObserver | null = null;
	private stopMigrated: (() => void) | null = null;

	/** `page` is the 1-based page the link asks for. */
	constructor(
		private readonly host: EmbedHost,
		private readonly page: number,
	) {}

	/** Builds the placeholder and starts watching. Later calls do nothing. */
	start(): void {
		if (this.view || this.state.isStopped) return;
		const el = this.host.containerEl;
		el.classList.add("deckjson-embed-host");
		const view = new EmbedView(el, {
			idPrefix: this.host.idPrefix,
			lang: this.host.lang,
			strings: stringsFor(this.host.lang),
			sizeAlias: () => aliasOf(el),
		});
		this.view = view;
		this.watch = new VisibilityWatch(view.host, (on) => this.send(on ? "shown" : "hidden"), this.host.onInserted);
		this.watch.start();
		this.stopMigrated = this.host.onMigrated?.(view.host, () => this.windowChanged()) ?? null;
	}

	/** The file changed on disk. */
	fileChanged(): void {
		this.send("changed");
	}

	/** Stops watching and drawing, disposes the slide's charts and removes the embed's element. */
	stop(): void {
		this.state.next("stopped");
		this.watch?.stop();
		this.watch = null;
		this.widthWatch?.disconnect();
		this.widthWatch = null;
		this.stopMigrated?.();
		this.stopMigrated = null;
		this.view?.clear();
		this.view = null;
	}

	/* The note is in another window (T10): the sheets and the width watch belonged to the old one. */
	private windowChanged(): void {
		const view = this.view;
		if (!view) return;
		view.restyle();
		view.fit();
		if (!this.widthWatch) return;
		this.widthWatch.disconnect();
		this.widthWatch = null;
		this.watchWidth(view);
	}

	private send(event: DrawEvent): void {
		if (this.state.next(event)) this.host.queue.add(() => this.draw());
	}

	private async draw(): Promise<void> {
		const view = this.view;
		if (!view || this.state.isStopped) return;
		try {
			const deck = await deckFromBytes(await this.host.readFile());
			if (this.state.isStopped) return;
			await view.show(deck, this.page);
			this.watchWidth(view);
		} catch (e) {
			if (this.state.isStopped) return;
			view.showError(e instanceof Error ? e.message : String(e));
			this.send("failed");
			return;
		}
		this.send("drawn");
	}

	/* The slide follows the width of the note (pane resized, canvas card resized). Only rescales; a
	   size change never draws the slide again. */
	private watchWidth(view: EmbedView): void {
		if (this.widthWatch) return;
		const win = view.host.ownerDocument.defaultView;
		if (!win) return;
		let lastWidth = view.host.clientWidth;
		this.widthWatch = new win.ResizeObserver(() => {
			const w = view.host.clientWidth;
			if (w === lastWidth) return;
			lastWidth = w;
			view.fit();
		});
		this.widthWatch.observe(view.host);
	}
}

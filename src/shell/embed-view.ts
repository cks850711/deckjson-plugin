/* What an embed shows: a placeholder until it is drawn, then one slide scaled to the embed's width,
 * or a short message when the deck cannot be shown. Everything lives in a shadow root on an element
 * of our own inside Obsidian's embed element, so the note's styles and the slide's styles stay apart
 * (see embed-styles.ts). No Obsidian API here, so it runs in a test DOM. */
import { embedPageIndex, fitSlide, type SizeAlias } from "../core/embed-target";
import { normalizeDeck } from "../core/model/normalize";
import { clearPage, renderPage, type MathLoader, type RenderResult } from "../core/render";
import { adoptSlideStyles } from "../core/render/styles";
import { adoptEmbedStyles } from "./embed-styles";
import type { EmbedStrings } from "./i18n";

export interface EmbedViewOptions {
	/** Prefix for the ids the slide defines; unique per embed. */
	readonly idPrefix: string;
	/** Obsidian's interface language. */
	readonly lang: string;
	readonly strings: EmbedStrings;
	/** The size alias of the link. Read at every fit: Obsidian sets it after the embed is built. */
	readonly sizeAlias: () => SizeAlias;
	/** Equation renderer; the core's default (KaTeX) when left out. */
	readonly math?: MathLoader;
}

export class EmbedView {
	/** The element in the note that holds the shadow root; the one watched for visibility. */
	readonly host: HTMLElement;
	private readonly placeholder: HTMLElement;
	private readonly frame: HTMLElement;
	private readonly slide: HTMLElement;
	private readonly note: HTMLElement;
	private readonly error: HTMLElement;
	private stage: { readonly w: number; readonly h: number } | null = null;

	constructor(
		parent: HTMLElement,
		private readonly options: EmbedViewOptions,
	) {
		const doc = parent.ownerDocument;
		const make = (into: Node, cls: string): HTMLElement => {
			const el = doc.createElement("div");
			el.className = cls;
			into.appendChild(el);
			return el;
		};
		this.host = make(parent, "deckjson-embed");
		const shadow = this.host.attachShadow({ mode: "open" });
		const win = doc.defaultView;
		if (win) adoptEmbedStyles(shadow, win);
		const root = make(shadow, "root");
		this.placeholder = make(root, "placeholder");
		this.frame = make(root, "frame");
		this.slide = make(make(this.frame, "scaler"), "slide");
		this.note = make(root, "note");
		this.error = make(root, "error");
		this.frame.hidden = this.note.hidden = this.error.hidden = true;
	}

	/** Draws page `page` (1-based, as the link asks) of a deck read from the file, or the first page
	 *  when the deck does not have it. Rejects when the deck cannot be opened. */
	async show(rawDeck: unknown, page: number): Promise<RenderResult> {
		const deck = normalizeDeck(rawDeck).deck;
		const count = deck.pages.length;
		const result = await renderPage(deck, embedPageIndex(page, count), this.slide, {
			idPrefix: this.options.idPrefix,
			lang: this.options.lang,
			...(this.options.math ? { math: this.options.math } : {}),
		});
		this.stage = { w: result.width, h: result.height };
		this.placeholder.hidden = this.error.hidden = true;
		this.frame.hidden = false;
		this.setNote(page > count ? this.options.strings.pageMissing(page, count) : "");
		this.fit();
		return result;
	}

	/** Replaces the slide with a message. */
	showError(reason: string): void {
		clearPage(this.slide);
		this.stage = null;
		this.placeholder.hidden = this.frame.hidden = true;
		this.setNote("");
		this.error.textContent = this.options.strings.failed(reason);
		this.error.hidden = false;
	}

	/** Adopts the stylesheets again after the note moved to another window (T10): Chromium empties a
	 *  shadow root's adopted sheets on the way, and the new document never had the slide's fonts.
	 *  What was drawn stays. */
	restyle(): void {
		const shadow = this.host.shadowRoot;
		const win = this.host.ownerDocument.defaultView;
		if (!shadow || !win) return;
		shadow.adoptedStyleSheets = [];
		adoptEmbedStyles(shadow, win);
		adoptSlideStyles(this.slide, win);
	}

	/** Scales the slide to the embed's current width. Cheap: sets three custom properties. */
	fit(): void {
		if (!this.stage) return;
		const f = fitSlide(this.stage.w, this.stage.h, this.host.clientWidth, this.options.sizeAlias());
		this.frame.style.setProperty("--deckjson-frame-w", `${f.width}px`);
		this.frame.style.setProperty("--deckjson-frame-h", `${f.height}px`);
		this.frame.style.setProperty("--deckjson-scale", String(f.scale));
	}

	/** Disposes the slide's charts and removes everything this view added to the note. */
	clear(): void {
		clearPage(this.slide);
		this.stage = null;
		this.host.remove();
	}

	private setNote(text: string): void {
		this.note.textContent = text;
		this.note.hidden = !text;
	}
}

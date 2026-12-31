/* One editor: everything one open deck needs, owned by one object. Each tab creates its own
 * instance; nothing here is shared between instances or kept at module level. Listeners go on the
 * instance's own root element (or nodes under it) and are removed by destroy(). Keys are not
 * listened for here: the shell receives them for the whole window and passes them to handleKey(),
 * so the editor never listens on the document. */
import { clearPage, normalizeForView, renderPage } from "../core/render";
import { cloneJson } from "../core/model/util";
import { UndoHistory, restoredPage, takeSnapshot, type Snapshot } from "../core/model/history";
import type { GridSettings } from "../core/model/grid";
import type { TextSel } from "../core/model/runs";
import { liveSelection, modelSize, type SelectableElement } from "../core/model/selection";
import type { CellSel } from "../core/model/table-cells";
import type { Deck, Page, PageElement } from "../core/model/types";
import { beforeStep } from "./before-step";
import { attachCanvas, type DragState } from "./canvas";
import { cropId, drawCrop } from "./crop";
import { attachCellEdit, cellEditState, cellSelectionChanged, flushCellEdit, openCellEdit } from "./cell-edit";
import { defaultEaFont } from "./env";
import { translator, uiLang, type Translate } from "./i18n";
import { attachBreakHint, destroyBreakHint, scheduleBreakHint } from "./break-hint";
import { attachClipboard } from "./clipboard";
import { attachImages } from "./images";
import { newJsonState, type JsonState } from "./json-state";
import { attachJsonView } from "./json-view";
import { attachPageJson, syncPageJson } from "./page-json";
import { attachSnapshot } from "./snapshot";
import { attachTemplates } from "./templates";
import { attachGrid, drawGrid, gridSnapshot, newGridState, type GridState } from "./grid";
import { attachLayers, destroyLayers, drawLayers, newLayersState, type LayersState } from "./layers";
import { geomDebug } from "./geom-state";
import { handleKey } from "./keys";
import { buildLayout, type Layout } from "./layout";
import { attachMaster, drawMaster, masterView } from "./master";
import { drawSelection } from "./overlay";
import { markOverflow } from "./overflow";
import { thumbsSettled } from "./page-thumbs";
import { attachPages, destroyPages, drawPages, newPagesState, selectedNow, type PagesState } from "./pages";
import { attachProps, drawProps, syncProps } from "./props";
import { endPresent, presentKey } from "./present";
import { newPropsState, type PropsState } from "./props-state";
import { composed, noteCarets, refreshBlocks } from "./edit-blocks";
import { EditorTarget } from "./target";
import { noteCellSel, restoreCellSel } from "./table-insert";
import { attachTextEdit, commitTextEdit, openTextEdit, textSelectionChanged } from "./text-edit";
import { attachLeaving, leaveTyped } from "./typed-field";
import { attachChange, currentDeck } from "./current-deck";
import { renderLive } from "./live-render";
import { placeBoxes } from "./place-boxes";
import { buildToolbar } from "./toolbar";
import { applyView, attachView, destroyView, newViewState, type ViewState } from "./view";
import type { EditorServices, EditorSettings, MountOptions } from "./types";

/** What debugState() returns: a JSON-safe snapshot, never the live objects. */
export interface EditorDebugState {
	deck: unknown;
	page: string;
	selection: string[];
	editing: string | null;
	textSel: TextSel | null;
	masterEdit: boolean;
	/** The highlighted cells of the selected table (K20), or null. */
	cellSel: CellSel | null;
	/** The table cell being edited in place (K21) and the characters selected in it, or null. */
	cellEdit: { id: string; r: number; c: number; sel: { o0: number; o1: number } | null } | null;
	/** The grid's settings (K30); the zoom is not here, it is measured from the screen. */
	grid: GridSettings;
	/** The shape editor (K32): `{ open: false }` when closed. */
	geom: ReturnType<typeof geomDebug>;
	/** Id of the picture in crop mode (K34), or null. */
	cropping: string | null;
}

export class EditorInstance extends EditorTarget {
	/** The document the editor's elements are made with and measured against: the one it was mounted
	 *  in, then the one of the window a moved tab is in (follow-window.ts). */
	doc: Document;
	/** The document the editor is shown in right now: the focused node and the text selection live
	 *  there. It is ahead of `doc` from the moment Obsidian moves the tab to another window (T01)
	 *  until the editor has followed it (T10). */
	get viewDoc(): Document {
		return this.root.ownerDocument;
	}
	/** The window of `doc`: its timers, observers and element classes are the ones used. */
	win: Window & typeof globalThis;
	/** Interface language: picks the language pack. */
	readonly lang: "zh" | "en";
	/** Environment language as the shell passed it (BCP 47); decks without a `lang` take it. */
	readonly envLang: string | undefined;
	readonly t: Translate;
	readonly layout: Layout;
	readonly idPrefix: string;
	readonly services: EditorServices;
	readonly settings: EditorSettings;
	/** Environment defaults for normalization; measured once per instance. */
	readonly defaults: { eaFont: string };
	zoom: number;
	/** Id of the element whose text is being edited in place (K13), or null. */
	editing: string | null = null;
	/** The last press on an element, for detecting a double-click by hand (canvas.ts). */
	lastPress: { id: string | null; t: number; x: number; y: number } = { id: null, t: 0, x: 0, y: 0 };
	/** While a field is written once more: the drawn heights tables had before it was written the first time. */
	heightsBefore: ReadonlyMap<string, number> | null = null;
	drag: DragState | null = null;
	/** Undo and redo (K10). */
	readonly history = new UndoHistory();
	/** What the property panel keeps between draws (K14). */
	readonly propsState: PropsState = newPropsState();
	/** The shape gallery panel while it is open (K11). */
	gallery: HTMLElement | null = null;
	/** What the page list keeps between draws (K24). */
	readonly pagesState: PagesState = newPagesState();
	/** What the layer panel keeps between draws (K27). */
	readonly layersState: LayersState = newLayersState();
	/** The page JSON panel and the whole-deck dialog (K38). */
	readonly jsonState: JsonState = newJsonState();
	/** The zoom and what the view follows (K30). */
	readonly viewState: ViewState;
	/** The grid's settings and its panel (K30). */
	readonly gridState: GridState;
	/** Drawn element boxes of the current page by element id, refreshed after every render. */
	private boxes = new Map<string, HTMLElement>();
	private readonly cleanup: (() => void)[] = [];
	/** Tells the shell something may have changed (MountOptions.onChange); nothing after destroy(). */
	readonly notifyChange: () => void;
	/** The deck as it is right now, as a copy, with text still being typed included and the editing going on (current-deck.ts). */
	readonly currentDeck = (): Deck => currentDeck(this);
	private renderChain: Promise<void> = Promise.resolve();
	private destroyed = false;

	constructor(readonly root: HTMLElement, options: MountOptions) {
		super();
		this.doc = root.ownerDocument;
		const win = this.doc.defaultView;
		if (!win) throw new Error("DeckJsonEditor.mount: the root must belong to a document with a window");
		this.win = win;
		this.lang = uiLang(options.lang);
		this.envLang = options.lang;
		this.t = translator(this.lang);
		this.idPrefix = options.idPrefix ?? "dje";
		this.services = options.services ?? {};
		this.settings = options.settings ?? {};
		this.zoom = options.zoom && options.zoom > 0 ? options.zoom : 1;
		this.viewState = newViewState(this.zoom);
		this.gridState = newGridState(this.settings.grid);
		this.defaults = { eaFont: defaultEaFont(this.doc) };
		const opened = normalizeForView(options.deck, win, { lang: this.envLang, defaults: this.defaults });
		this.deck = opened.deck;
		this.pageId = this.deck.pages[0]?.id ?? "";
		this.layout = buildLayout(root, this.t);
		attachLeaving(this);
		buildToolbar(this);
		attachView(this);
		attachGrid(this);
		attachPages(this);
		attachMaster(this);
		attachCanvas(this);
		attachTextEdit(this);
		attachCellEdit(this);
		attachProps(this);
		attachClipboard(this);
		attachImages(this);
		attachLayers(this);
		attachPageJson(this);
		attachJsonView(this);
		attachTemplates(this);
		attachSnapshot(this);
		attachBreakHint(this, opened.report);
		/* A paste goes to the focused node, so the editor has to be able to hold focus itself. */
		root.tabIndex = -1;
		this.notifyChange = attachChange(this, options.onChange);
	}

	/** Puts the keyboard focus on the editor's root. Pasting needs it: the browser sends a paste to the
	 *  focused node, and with nothing focused to the body, which the editor does not listen on. */
	focusEditor(): void {
		this.root.focus({ preventScroll: true });
	}

	/** Adds a listener to `target` (the root or a node inside it) that destroy() removes again. */
	listen<K extends keyof HTMLElementEventMap>(target: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void, options?: boolean | AddEventListenerOptions): void {
		target.addEventListener(type, fn, options);
		this.cleanup.push(() => target.removeEventListener(type, fn, options));
	}

	page(): Page {
		const p = this.deck.pages.find((x) => x.id === this.pageId) ?? this.deck.pages[0];
		if (!p) throw new Error("the deck has no pages");
		return p;
	}

	pageIndex(): number { return Math.max(0, this.deck.pages.indexOf(this.page())); }

	/** Elements the tools act on: the page's, or the master's while editing the master. */
	elements(): PageElement[] {
		if (this.masterEdit) return this.deck.master?.elements ?? [];
		return this.page().elements;
	}

	selected(): PageElement[] {
		const els = this.elements();
		return this.selIds.map((id) => els.find((e) => e.id === id)).filter((e): e is PageElement => !!e);
	}

	setSelection(ids: readonly string[]): void {
		this.selIds = selectedNow(this, liveSelection(ids, this.elements()));
		if (this.cellSel && !(this.selIds.length === 1 && this.selIds[0] === this.cellSel.id)) this.cellSel = null;
		drawSelection(this);
		drawProps(this);
		drawLayers(this);
		syncPageJson(this);
	}

	boxOf(id: string): HTMLElement | undefined { return this.boxes.get(id); }

	/** Size as drawn: a table's height is its drawn height, which grows when text wraps. */
	readonly sizeOf = (el: SelectableElement): { w: number; h: number } => {
		if (el.type !== "table") return modelSize(el);
		const table = this.boxOf(el.id)?.querySelector("table");
		const m = modelSize(el);
		return table ? { w: m.w, h: this.heightsBefore?.get(el.id) ?? table.offsetHeight } : m;
	};

	/** What is typed in a field and not in the deck yet is written before the target of the field changes (target.ts). */
	protected leaveTarget(): void { leaveTyped(this); }

	/** The state a change can be undone back to: the deck, the open page and the selection. */
	snapshot(): Snapshot {
		flushCellEdit(this); // text typed in a cell being edited is only in its block until now
		return noteCellSel(this, takeSnapshot(this.deck, this.pageId, this.selIds));
	}

	/** Records `before` (default: the state right now) as an undo step. Call it before the change. */
	commitUndo(before: Snapshot = this.snapshot()): void {
		this.history.commit(before);
	}

	undo(): void {
		beforeStep(this);
		this.restore(this.history.undo(this.snapshot()));
	}

	redo(): void {
		beforeStep(this);
		this.restore(this.history.redo(this.snapshot()));
	}

	private restore(s: Snapshot | null): void {
		if (!s) return;
		restoreCellSel(this, s);
		/* The snapshot's deck becomes the live one; the history no longer holds it. */
		this.editing = null;
		this.textEdit = null;
		this.cellEdit = null;
		this.drag = null;
		this.deck = s.deck;
		this.pageId = restoredPage(s);
		if (this.masterEdit && !this.deck.master?.on) this.masterEdit = false;
		this.selIds = liveSelection(s.selIds, this.elements());
		void this.render();
	}

	/** Switches master editing on or off: ends text editing first (the text belongs to the elements being
	 *  left), makes sure the deck has a master, and clears the selection, the cell highlight and the
	 *  palette. `draw` false when the caller draws anyway. */
	setMasterEdit(on: boolean, draw = true): void {
		commitTextEdit(this, false);
		this.masterEdit = on;
		if (on && !this.deck.master) this.deck.master = { on: false, flatten: false, elements: [] };
		this.drag = null;
		this.cellSel = null;
		this.propsState.palette = null;
		this.selIds = [];
		if (draw) void this.render();
	}

	/** Opens another page: ends editing the master, clears the selection and text editing. Opening the
	 *  page that is already open also ends master editing and shows that page. `draw`: how it is drawn. */
	openPage(id: string, draw: () => void = () => void this.render()): void {
		const leaving = this.masterEdit;
		if (leaving) this.setMasterEdit(false, false);
		if (id === this.pageId || !this.deck.pages.some((p) => p.id === id)) {
			if (leaving) draw();
			return;
		}
		/* Commit first: an equation paragraph must be folded back from its $$source$$ text. */
		commitTextEdit(this, false);
		this.pageId = id;
		this.propsState.palette = null;
		this.selIds = [];
		this.editing = null;
		draw();
	}

	/** Draws the current page and the editing aids above it. Draws never overlap: each waits for
	 *  the one before it. */
	render(): Promise<void> {
		refreshBlocks(this); // not only by the draw, which may have to wait
		const run = this.renderChain.then(() => this.draw());
		this.renderChain = run.catch(() => undefined);
		return run;
	}

	/** The draws asked for from now on wait until the event being handled is over. */
	drawAfterEvent(): void {
		this.renderChain = this.drawsDone().then(() => new Promise((done) => void this.win.setTimeout(done, 0)));
	}

	drawsDone(): Promise<void> { return this.renderChain; }

	/** Draws again while a drag is in progress (live-render.ts). */
	renderLive(): void { renderLive(this); }

	private async draw(): Promise<void> {
		if (this.textEdit?.composing) await composed(this);
		if (this.destroyed) return;
		applyView(this);
		noteCarets(this); // the blocks are rebuilt from the deck below
		const opts = { idPrefix: this.idPrefix, lang: this.envLang, defaults: this.defaults, ...(this.editing !== null ? { editingId: this.editing } : {}) };
		/* renderPage() builds the slide before its first await (it then waits for fonts, images and
		   charts), so the new text block is taken over here at once: keys typed while the page
		   finishes loading must reach the new block, not the replaced one. */
		drawGrid(this);
		const view = this.masterEdit ? masterView(this.deck, this.pageIndex()) : this.deck;
		const drawn = renderPage(view, this.pageIndex(), this.layout.host, opts);
		/* Master elements are drawn under the page's own, not selectable; the mark lets tests and the
		   layer panel tell them apart. */
		for (const n of Array.from(this.layout.host.querySelectorAll<HTMLElement>(".mel"))) n.dataset.master = "true";
		this.boxes = new Map();
		for (const n of Array.from(this.layout.host.querySelectorAll<HTMLElement>(".el[data-id]"))) {
			if (n.dataset.id !== undefined) this.boxes.set(n.dataset.id, n);
		}
		if (this.textEdit) openTextEdit(this);
		if (this.cellEdit) openCellEdit(this);
		drawCrop(this); // before the page is painted without them (K66)
		await drawn;
		markOverflow(this);
		this.setSelection(this.selIds);
		drawPages(this);
		drawMaster(this);
		scheduleBreakHint(this);
		this.notifyChange();
	}

	/** Moves and sizes the drawn boxes of `els` to their current x, y, w and h without redrawing the page (place-boxes.ts). */
	placeBoxes(els: readonly PageElement[]): void {
		placeBoxes(this, els);
	}

	/** Handles a key the shell received while this editor's tab is active. Returns whether the key
	 *  was used; a used key has had preventDefault() called. */
	handleKey(e: KeyboardEvent): boolean {
		return presentKey(this, e) ?? handleKey(this, e); // a slide show takes them all (P01)
	}

	/** Called by the shell on the document's selectionchange (it only fires on the document). The
	 *  in-place text editor (K13) reads the text selection here. */
	handleSelectionChange(): void {
		textSelectionChanged(this);
		cellSelectionChanged(this);
		syncProps(this);
	}

	debugState(): EditorDebugState {
		return {
			deck: cloneJson(this.deck),
			page: this.pageId,
			selection: [...this.selIds],
			editing: this.editing,
			textSel: this.textEdit?.sel ? { ...this.textEdit.sel } : null,
			masterEdit: this.masterEdit,
			cellSel: this.cellSel ? { ...this.cellSel } : null,
			cellEdit: cellEditState(this),
			grid: gridSnapshot(this),
			geom: geomDebug(this),
			cropping: cropId(this),
		};
	}

	isDestroyed(): boolean { return this.destroyed; }

	/** Resolves when every page thumbnail that was out of date has been drawn. */
	thumbsSettled(): Promise<void> { return thumbsSettled(this); }

	destroy(): void {
		this.destroyed = true;
		endPresent(this);
		destroyPages(this);
		destroyLayers(this);
		destroyView(this);
		destroyBreakHint(this);
		for (const off of this.cleanup.splice(0)) off();
		this.drag = null;
		this.textEdit = null;
		this.cellEdit = null;
		this.gallery = null;
		clearPage(this.layout.host);
		this.root.removeAttribute("tabindex");
		this.root.replaceChildren();
	}
}

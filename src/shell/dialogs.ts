/* Questions to the person, as Obsidian dialogs (W04). The editor's `confirm` and `prompt` services are
 * built on `ask`, and so are the dialogs of the later items (restoring an unsaved copy, a file changed
 * outside, closing with unsaved edits): one question, a few buttons, optionally one text field.
 *
 *  - Every way a dialog can end (a button, Escape, the close button, a press outside, the window
 *    closing, the tab or the plugin going away) ends the promise with a value: the button's key, or
 *    the `dismiss` key. No promise is left waiting.
 *  - A window that closes takes its question with it: the Modal is closed, which also gives back the
 *    keyboard. Obsidian does that only for the window the Modal was opened in; for one moved to another
 *    window (below) its key scope would stay on the first one, and no key would work there.
 *  - The dialog is drawn in the window the tab is in. Obsidian opens a Modal in the active window,
 *    which is not the tab's window when the tab was dragged into a pop-out window and the main window
 *    was the last one used; then the dialog is moved to the tab's document.
 *  - One dialog at a time, in the order they were asked: "close the other tabs" asks one question per
 *    tab, and they must not pile up. A question for a tab that is gone by its turn is not shown.
 *  - The page's own window.prompt, confirm and alert are never used.
 *
 * The Modal class comes in as `api`, not as an import of "obsidian" (which has no code to load outside
 * Obsidian), so this runs in tests with a stand-in. */
import type { App, Modal } from "obsidian";
import { dialogStringsFor } from "./dialog-i18n";

export interface DialogApi {
	readonly Modal: typeof Modal;
	readonly app: App;
	/** Obsidian's interface language as its full code; read each time a dialog is shown. */
	lang(): string;
}

/** Whose question it is: the document the tab is in now, and a signal that aborts when the tab is gone. */
export interface Where {
	readonly doc: Document;
	readonly signal?: AbortSignal | undefined;
}

export interface Choice<K extends string> {
	key: K;
	label: string;
	/** The suggested answer: drawn as the main button and given the focus, so Enter takes it. */
	cta?: boolean;
	warning?: boolean;
}

export interface AskSpec<K extends string> {
	title: string;
	/** One paragraph per entry. */
	body: readonly string[];
	choices: readonly Choice<K>[];
	/** The answer when the dialog is closed without choosing, or never shown. */
	dismiss: K;
	/** A one-line text field with this starting text. */
	field?: { value: string };
}

export interface Answer<K extends string> {
	key: K;
	/** What the field held when a button was pressed; "" without a field or when dismissed. */
	text: string;
}

const lines = (message: string): string[] => message.split("\n");

export class Dialogs {
	private tail: Promise<unknown> = Promise.resolve();
	private readonly open = new Set<() => void>();
	private stopped = false;

	constructor(private readonly api: DialogApi) {}

	ask<K extends string>(where: Where, spec: AskSpec<K>): Promise<Answer<K>> {
		const run = () => this.show(where, spec);
		const next = this.tail.then(run, run);
		this.tail = next.then(() => undefined, () => undefined);
		return next;
	}

	confirm(where: Where, message: string): Promise<boolean> {
		const s = dialogStringsFor(this.api.lang());
		return this.ask<"ok" | "cancel">(where, {
			title: s.title,
			body: lines(message),
			choices: [{ key: "ok", label: s.ok, cta: true }, { key: "cancel", label: s.cancel }],
			dismiss: "cancel",
		}).then((a) => a.key === "ok");
	}

	/** The text typed, or null when the person cancelled or closed the dialog. */
	prompt(where: Where, message: string, def: string): Promise<string | null> {
		const s = dialogStringsFor(this.api.lang());
		return this.ask<"ok" | "cancel">(where, {
			title: s.title,
			body: lines(message),
			choices: [{ key: "ok", label: s.ok, cta: true }, { key: "cancel", label: s.cancel }],
			dismiss: "cancel",
			field: { value: def },
		}).then((a) => (a.key === "ok" ? a.text : null));
	}

	/** The plugin is unloading: the open dialog is closed, the waiting ones are answered as dismissed, and no new one is shown. */
	closeAll(): void {
		this.stopped = true;
		for (const close of Array.from(this.open)) close();
	}

	private show<K extends string>(where: Where, spec: AskSpec<K>): Promise<Answer<K>> {
		return new Promise((resolve) => {
			const dismissed: Answer<K> = { key: spec.dismiss, text: "" };
			const win = where.doc.defaultView;
			if (this.stopped || where.signal?.aborted || !win || win.closed) {
				resolve(dismissed);
				return;
			}
			let picked: Answer<K> | null = null;
			let modal: Modal | null = null;
			let settled = false;
			const close = () => modal?.close();
			const finish = () => {
				if (settled) return;
				settled = true;
				this.open.delete(close);
				where.signal?.removeEventListener("abort", close);
				win.removeEventListener("pagehide", close);
				resolve(picked ?? dismissed);
			};
			try {
				modal = new this.api.Modal(this.api.app);
				modal.onClose = finish;
				this.open.add(close);
				where.signal?.addEventListener("abort", close, { once: true });
				win.addEventListener("pagehide", close, { once: true });
				const focus = fill(modal, spec, (a) => ((picked = a), modal?.close()));
				place(modal, where.doc);
				focus();
			} catch (e) {
				console.error("[deckjson] cannot show a dialog", e);
				try {
					modal?.close();
				} catch {
					/* it was never open */
				}
				finish();
			}
		});
	}
}

/* Opens the modal in the tab's window: Obsidian puts it in the active window, so when that is another one the
   modal is moved over. The focus Obsidian would give back to the window it was opened in on closing is not
   wanted then. */
function place(modal: Modal, doc: Document): void {
	const away = modal.containerEl.ownerDocument !== doc;
	if (away) modal.shouldRestoreSelection = false;
	modal.open();
	if (modal.containerEl.ownerDocument !== doc) doc.body.appendChild(modal.containerEl);
}

/* Builds the title, the paragraphs, the field and the buttons; returns what gives the right control the focus
   once the modal is in place. */
function fill<K extends string>(modal: Modal, spec: AskSpec<K>, pick: (a: Answer<K>) => void): () => void {
	const doc = modal.contentEl.ownerDocument;
	modal.setTitle(spec.title);
	for (const line of spec.body) modal.contentEl.appendChild(doc.createElement("p")).textContent = line;
	let input: HTMLInputElement | null = null;
	if (spec.field) {
		input = modal.contentEl.appendChild(doc.createElement("input"));
		input.type = "text";
		input.value = spec.field.value;
	}
	const field = input;
	const row = modal.contentEl.appendChild(doc.createElement("div"));
	row.className = "modal-button-container";
	let cta: HTMLButtonElement | null = null;
	for (const c of spec.choices) {
		const b = row.appendChild(doc.createElement("button"));
		b.textContent = c.label;
		if (c.cta) {
			b.classList.add("mod-cta");
			cta ??= b;
		}
		if (c.warning) b.classList.add("mod-warning");
		b.addEventListener("click", () => pick({ key: c.key, text: field?.value ?? "" }));
	}
	const submit = spec.choices.find((c) => c.cta);
	field?.addEventListener("keydown", (e) => {
		/* Enter that ends an input method's composition is not an answer. Some systems report the composing Enter
		   as the key "Process" instead (keyCode 229), which is not "Enter" either. */
		if (e.key !== "Enter" || e.isComposing || !submit) return;
		e.preventDefault();
		pick({ key: submit.key, text: field.value });
	});
	return () => {
		if (field) {
			field.focus();
			field.select();
		} else cta?.focus();
	};
}

/* Stand-ins for the Obsidian classes the dialogs and the notices use (W04). The real classes have no code
 * to load outside Obsidian. What matters is kept: a Modal builds its elements in the document that is
 * active when it is made and appends itself to the body of the document that is active when it opens
 * (Obsidian reads `activeDocument` and `activeWindow` at those two moments), and close() always
 * ends in onClose(), as often as it is called. */

export const world = { active: document };

export class FakeModal {
	static made: FakeModal[] = [];
	static openThrows = false;
	containerEl: HTMLElement;
	modalEl: HTMLElement;
	titleEl: HTMLElement;
	contentEl: HTMLElement;
	scope = {};
	shouldRestoreSelection = true;
	closes = 0;
	constructor(readonly app: unknown) {
		const d = world.active;
		this.containerEl = d.createElement("div");
		this.containerEl.className = "modal-container";
		this.modalEl = this.containerEl.appendChild(d.createElement("div"));
		this.modalEl.className = "modal";
		this.titleEl = this.modalEl.appendChild(d.createElement("div"));
		this.titleEl.className = "modal-title";
		this.contentEl = this.modalEl.appendChild(d.createElement("div"));
		this.contentEl.className = "modal-content";
		FakeModal.made.push(this);
	}
	setTitle(t: string): this {
		this.titleEl.textContent = t;
		return this;
	}
	open(): void {
		if (FakeModal.openThrows) throw new Error("cannot open");
		world.active.body.appendChild(this.containerEl);
	}
	close(): void {
		this.closes++;
		this.containerEl.remove();
		this.onClose();
	}
	onClose(): void {}
	/** What a person sees: the title, the lines, the buttons. */
	get shown(): { title: string; lines: string[]; buttons: string[] } {
		return {
			title: this.titleEl.textContent ?? "",
			lines: Array.from(this.contentEl.querySelectorAll("p")).map((p) => p.textContent ?? ""),
			buttons: Array.from(this.contentEl.querySelectorAll("button")).map((b) => b.textContent ?? ""),
		};
	}
	button(label: string): HTMLButtonElement {
		const b = Array.from(this.contentEl.querySelectorAll("button")).find((x) => x.textContent === label);
		if (!b) throw new Error(`no button ${label}`);
		return b;
	}
	get input(): HTMLInputElement | null {
		return this.contentEl.querySelector("input");
	}
}

export class FakeNotice {
	static made: { message: string; duration: number | undefined }[] = [];
	constructor(message: string | DocumentFragment, duration?: number) {
		FakeNotice.made.push({ message: typeof message === "string" ? message : (message.textContent ?? ""), duration });
	}
}

export function resetFakes(): void {
	FakeModal.made = [];
	FakeModal.openThrows = false;
	FakeNotice.made = [];
	world.active = document;
	document.body.replaceChildren();
}

export const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** Stands in for the system's file window: opening an input records it instead. `win` is the window whose inputs are watched. */
export function stubFileWindow(win: { HTMLInputElement: { prototype: object } }): { clicks: HTMLInputElement[]; restore: () => void } {
	const clicks: HTMLInputElement[] = [];
	const proto = win.HTMLInputElement.prototype;
	const before = Object.getOwnPropertyDescriptor(proto, "click");
	Object.defineProperty(proto, "click", { configurable: true, writable: true, value: function (this: HTMLInputElement) { clicks.push(this); } });
	return {
		clicks,
		restore: () => {
			if (before) Object.defineProperty(proto, "click", before);
			else Reflect.deleteProperty(proto, "click");
		},
	};
}

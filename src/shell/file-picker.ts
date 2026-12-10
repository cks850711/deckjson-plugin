/* Lets the person pick a file (W04): a hidden <input type=file> made in the document of the tab's window,
 * so the system's file window belongs to that window. Only a file of a kind the editor asked for is
 * handed back; the file window's own filter can be switched off by the person ("All files"), and a
 * file of another kind must not reach code that expects a picture. */

/** Whether `file` is of a kind the `accept` list (as written for <input accept>) allows. An empty list allows everything. */
export function acceptsFile(file: File, accept: string): boolean {
	const kinds = accept.split(",").map((k) => k.trim().toLowerCase()).filter((k) => k !== "");
	if (kinds.length === 0) return true;
	const name = file.name.toLowerCase();
	const type = file.type.toLowerCase();
	return kinds.some((k) => {
		if (k.startsWith(".")) return name.endsWith(k);
		if (k.endsWith("/*")) return type.startsWith(k.slice(0, -1));
		return type === k;
	});
}

/** Where the picker belongs: the tab's document now, and a signal that aborts when the tab is gone. */
export interface PickWhere {
	readonly doc: Document;
	readonly signal?: AbortSignal | undefined;
}

/** The chosen file, or null when the person cancelled, chose a file of another kind (`refused` is told which),
 *  or the tab went away. The promise always ends: the `cancel` event covers a closed file window, the
 *  signal covers a tab that is closed while the window is open. */
export function pickFile(where: PickWhere, accept: string, refused?: (file: File) => void): Promise<File | null> {
	return new Promise((resolve) => {
		if (where.signal?.aborted) {
			resolve(null);
			return;
		}
		const input = where.doc.createElement("input");
		input.type = "file";
		input.accept = accept;
		input.hidden = true;
		let done = false;
		const finish = (file: File | null): void => {
			if (done) return;
			done = true;
			where.signal?.removeEventListener("abort", onAbort);
			input.remove();
			resolve(file);
		};
		const onAbort = (): void => finish(null);
		input.addEventListener("change", () => {
			if (done) return;
			const file = input.files?.[0] ?? null;
			if (file && !acceptsFile(file, accept)) {
				refused?.(file);
				finish(null);
			} else finish(file);
		});
		input.addEventListener("cancel", () => finish(null));
		where.signal?.addEventListener("abort", onAbort, { once: true });
		where.doc.body.appendChild(input);
		try {
			input.click();
		} catch (e) {
			console.error("[deckjson] cannot open the file window", e);
			finish(null);
		}
	});
}

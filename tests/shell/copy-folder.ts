/* The plugin's folder in memory, with a disk that can stop at any step (F11, F12). It does what Obsidian 1.13.7 does:
 * a rename onto a file that exists is refused, a write empties the file first and then fills it (on mobile a large
 * file is written in pieces), and nothing is atomic but a rename or a removal. */
import type { FilePort, ListPort } from "../../src/shell/working-copy";

/** How the step the disk stops at ends: not begun, a write left half done, or done with nothing after it. */
export type Cut = "before" | "half" | "after";
type Data = ArrayBuffer | string;

const half = (data: Data): Data => data.slice(0, Math.floor((typeof data === "string" ? data.length : data.byteLength) / 2));

export class CopyFolder implements FilePort, ListPort {
	readonly files = new Map<string, Data>();
	/** The changing steps done so far, in order. */
	steps: string[] = [];
	private made = false;
	private cutAt: { step: number; how: Cut; dead: boolean } | null = null;
	private dead = false;
	/** Reads of a file whose name ends like this are refused. */
	refuse: string | null = null;

	/** Step `step` (from 0) of those to come ends as `how`. `dead`: the app is gone, so nothing after it happens
	 *  either; otherwise it was one failed write (a full disk) and the program goes on. */
	stopAt(step: number, how: Cut, dead = true): void {
		this.steps = [];
		this.cutAt = { step, how, dead };
	}

	/** Whether the step stopAt() named was reached. */
	get stopped(): boolean {
		return this.cutAt !== null && this.steps.length > this.cutAt.step;
	}

	/** The app is started again on what is on the disk now. */
	restart(): void {
		this.dead = false;
		this.cutAt = null;
		this.steps = [];
	}

	copy(): CopyFolder {
		const other = new CopyFolder();
		for (const [k, v] of this.files) other.files.set(k, v);
		other.made = this.made;
		return other;
	}

	private step(name: string, whole: () => void, partly: () => void = () => undefined): Promise<void> {
		if (this.dead) return Promise.reject(new Error("the app is gone"));
		const cut = this.cutAt?.step === this.steps.length ? this.cutAt : null;
		this.steps.push(name);
		if (!cut) {
			whole();
			return Promise.resolve();
		}
		if (cut.how === "half") partly();
		if (cut.how === "after") whole();
		this.dead = cut.dead;
		return Promise.reject(new Error(`stopped at ${name}`));
	}

	private look<T>(path: string, get: () => T): Promise<T> {
		if (this.dead) return Promise.reject(new Error("the app is gone"));
		if (this.refuse !== null && path.endsWith(this.refuse)) return Promise.reject(new Error("EBUSY"));
		return Promise.resolve(get());
	}

	private file(path: string): Data {
		const data = this.files.get(path);
		if (data === undefined) throw new Error(`ENOENT ${path}`);
		return data;
	}

	exists(path: string): Promise<boolean> {
		if (this.dead) return Promise.reject(new Error("the app is gone"));
		return Promise.resolve(this.files.has(path) || (this.made && !path.includes(".")));
	}
	mkdir(path: string): Promise<void> {
		return this.step(`mkdir ${path}`, () => (this.made = true));
	}
	readBinary(path: string): Promise<ArrayBuffer> {
		return this.look(path, () => this.file(path) as ArrayBuffer);
	}
	read(path: string): Promise<string> {
		return this.look(path, () => this.file(path) as string);
	}
	private put(path: string, data: Data): Promise<void> {
		return this.step(`write ${path}`, () => this.files.set(path, data), () => this.files.set(path, half(data)));
	}
	writeBinary(path: string, data: ArrayBuffer): Promise<void> {
		return this.put(path, data);
	}
	write(path: string, data: string): Promise<void> {
		return this.put(path, data);
	}
	remove(path: string): Promise<void> {
		return this.step(`remove ${path}`, () => {
			this.file(path);
			this.files.delete(path);
		});
	}
	rename(from: string, to: string): Promise<void> {
		if (this.files.has(to)) return Promise.reject(new Error("Destination file already exists!"));
		return this.step(`rename ${from} ${to}`, () => {
			this.files.set(to, this.file(from));
			this.files.delete(from);
		});
	}
	list(): Promise<{ files: string[] }> {
		return Promise.resolve({ files: [...this.files.keys()] });
	}
}

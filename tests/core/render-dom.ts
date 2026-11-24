/* Shared setup for the tests that call renderPage() in a DOM implementation (happy-dom; see the
 * environment comment at the top of each such test file). Not a test file itself. */
import { renderPage, type RenderOptions, type RenderResult } from "../../src/core/render";

export type Rec = Record<string, unknown>;

/** A deck with one page holding `elements`. */
export function deckOf(elements: Rec[], extra: Rec = {}): Rec {
	return { format: "deckjson", version: 1, ...extra, pages: [{ id: "p1", elements }] };
}

/** A new empty host attached to the test document. */
export function mount(): HTMLDivElement {
	const host = document.createElement("div");
	document.body.appendChild(host);
	return host;
}

/** Mounts a host and draws page 0 of `deck` into it. */
export async function draw(deck: unknown, options: RenderOptions): Promise<{ host: HTMLDivElement; result: RenderResult }> {
	const host = mount();
	const result = await renderPage(deck, 0, host, options);
	return { host, result };
}

/** The root node of the element with deck id `id` inside `host`. */
export function byId(host: ParentNode, id: string): HTMLElement | null {
	return Array.from(host.querySelectorAll<HTMLElement>("[data-id]")).find((n) => n.dataset.id === id) ?? null;
}

/** Context state ECharts reads back as plain values; everything else on the fake is a no-op method. */
const STATE: Readonly<Rec> = {
	font: "10px sans-serif",
	fillStyle: "#000000",
	strokeStyle: "#000000",
	lineWidth: 1,
	globalAlpha: 1,
	textAlign: "start",
	textBaseline: "alphabetic",
	lineDashOffset: 0,
};

function fakeContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
	const methods: Rec = {
		measureText: (s: unknown) => ({ width: String(s).length * 6, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }),
		getImageData: (_x: number, _y: number, w = 1, h = 1) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
		createLinearGradient: () => ({ addColorStop: noop }),
		createRadialGradient: () => ({ addColorStop: noop }),
		createPattern: () => ({}),
		getLineDash: () => [],
		isPointInPath: () => false,
	};
	const state: Rec = { ...STATE, canvas };
	return new Proxy(state, {
		get: (t, k) => (typeof k !== "string" ? undefined : k in t ? t[k] : (methods[k] ?? noop)),
		set: (t, k, v) => {
			if (typeof k === "string") t[k] = v;
			return true;
		},
	}) as unknown as CanvasRenderingContext2D;
}

function noop(): void {
	/* drawing commands draw nothing */
}

/* happy-dom has no canvas backend: getContext("2d") returns null, ECharts' init() succeeds and its
   first animation frame then throws outside renderPage (an unhandled error that fails the run).
   A context whose drawing commands do nothing lets ECharts run its whole pipeline, including the
   tooltip and the "finished" event renderPage waits for; nothing here checks pixels. */
export function installFakeCanvas(): void {
	const proto = HTMLCanvasElement.prototype as unknown as { getContext(this: HTMLCanvasElement, kind: string): unknown };
	proto.getContext = function (this: HTMLCanvasElement, kind: string) {
		return kind === "2d" ? fakeContext(this) : null;
	};
}

/* Styles of the embed's frame, inside its shadow root. styles.css cannot reach into a shadow root,
 * so these rules are a constructed stylesheet adopted by each embed's shadow root (no <style>
 * element is created). The slide's own rules come from the core the same way.
 *
 * Isolation, both ways: selectors in the note cannot match anything in the shadow root, and these
 * rules cannot match anything outside it. Inheritance still crosses the boundary, so the root resets
 * every inherited property (`all: initial`); custom properties are not reset by `all`, which is what
 * lets the message text below use the theme's variables. */

const CSS = `:host{display:block}
.root{all:initial;display:block}
[hidden]{display:none !important}
.placeholder{display:block;width:100%;aspect-ratio:16/9;border-radius:4px;background:var(--background-secondary,rgba(128,128,128,.12))}
.frame{display:block;position:relative;overflow:hidden;width:var(--deckjson-frame-w,1280px);height:var(--deckjson-frame-h,720px)}
.scaler{display:block;transform-origin:0 0;transform:scale(var(--deckjson-scale,1))}
.note,.error{display:block;font-family:var(--font-interface,sans-serif);line-height:1.5}
.note{margin-top:4px;font-size:var(--font-ui-smaller,12px);color:var(--text-muted,#888)}
.error{padding:8px 12px;border-left:3px solid var(--text-error,#d04040);background:var(--background-secondary,rgba(128,128,128,.12));font-size:var(--font-ui-small,13px);color:var(--text-normal,inherit);white-space:pre-wrap;overflow-wrap:anywhere}`;

/* A constructed stylesheet belongs to the document of the window that made it, so each window
   (Obsidian's pop-out windows) gets its own. */
const SHEETS = new WeakMap<Window, CSSStyleSheet>();

type SheetWindow = Window & { CSSStyleSheet: typeof CSSStyleSheet };

export function adoptEmbedStyles(shadow: ShadowRoot, win: Window): void {
	let sheet = SHEETS.get(win);
	if (!sheet) {
		sheet = new (win as SheetWindow).CSSStyleSheet();
		sheet.replaceSync(CSS);
		SHEETS.set(win, sheet);
	}
	if (!shadow.adoptedStyleSheets.includes(sheet)) shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets, sheet];
}
